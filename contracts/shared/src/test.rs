//! These sign for real: ed25519 for our own key, P-256 WebAuthn for the owner.
extern crate std;
use ed25519_dalek::{Signer as _, SigningKey};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey as P256Key};
use soroban_sdk::{
    auth::{Context, ContractContext},
    map,
    testutils::{Address as _, Ledger},
    vec,
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, IntoVal, InvokeError, Map, String, Symbol, Val, Vec,
};
use stellar_accounts::{
    policies::spending_limit::{
        SpendingLimitAccountParams, SpendingLimitData, SpendingLimitError,
    },
    smart_account::{
        AuthDigestPreimage, AuthPayload, ContextRuleType, Signer, SmartAccountError,
    },
    verifiers::webauthn::WebAuthnSigData,
};
use std::string::ToString;

const ACCOUNT: &[u8] = include_bytes!("../wasm/account.wasm");
const LIMIT: &[u8] = include_bytes!("../wasm/spending_limit.wasm");
const PASSKEY: &[u8] = include_bytes!("../wasm/passkey_verifier.wasm");
const KEY: &[u8] = include_bytes!("../wasm/key_verifier.wasm");

const ONE: i128 = 10_000_000;
const DAY: u32 = 17_280;

struct World {
    e: Env,
    account: Address,
    dollar: Address,
    desk: Address,
    policy: Address,
    helper: Signer,
    helper_key: SigningKey,
    owner: Signer,
    owner_key: P256Key,
}

#[derive(Clone, Copy)]
enum Who {
    Helper,
    Owner,
    /// Holds a key the account has never heard of.
    Stranger,
}

fn world() -> World {
    let e = Env::default();
    e.ledger().set_sequence_number(1_000);
    e.ledger().set_max_entry_ttl(3_110_400);
    e.ledger().set_min_persistent_entry_ttl(3_110_400);

    let helper_key = SigningKey::from_bytes(&[7; 32]);
    let owner_key = P256Key::from_slice(&[9; 32]).unwrap();
    let helper = Signer::External(
        e.register(KEY, ()),
        Bytes::from_array(&e, &helper_key.verifying_key().to_bytes()),
    );
    let point = owner_key.verifying_key().to_encoded_point(false);
    let owner = Signer::External(
        e.register(PASSKEY, ()),
        Bytes::from_slice(&e, point.as_bytes()),
    );
    let (dollar, desk) = (Address::generate(&e), Address::generate(&e));
    let policy = e.register(LIMIT, ());
    let nothing: Map<Address, Val> = Map::new(&e);
    let account = e.register(ACCOUNT, (vec![&e, owner.clone()], nothing));
    let w = World { e, account, dollar, desk, policy, helper, helper_key, owner, owner_key };
    w.let_help(50 * ONE);
    w
}

impl World {
    /// What a new account's owner signs: our key, for the dollar only, up to this much a day.
    fn rule(&self, limit: i128) -> Vec<Val> {
        let e = &self.e;
        let params: Val =
            SpendingLimitAccountParams { spending_limit: limit, period_ledgers: DAY }.into_val(e);
        (
            ContextRuleType::CallContract(self.dollar.clone()),
            String::from_str(e, "pennywise"),
            None::<u32>,
            vec![e, self.helper.clone()],
            map![e, (self.policy.clone(), params)],
        )
            .into_val(e)
    }
    fn let_help(&self, limit: i128) {
        let e = &self.e;
        let args = self.rule(limit);
        let asked = self.call(&self.account, "add_context_rule", args.clone());
        assert_eq!(self.ask(Who::Helper, &[0], &[asked.clone()]), NO_RULE);
        assert_eq!(self.ask(Who::Owner, &[0], &[asked]), Ok(()));
        // the owner's yes is checked above, so here it is only acted on
        e.mock_all_auths();
        e.invoke_contract::<Val>(&self.account, &Symbol::new(e, "add_context_rule"), args);
        e.set_auths(&[]);
    }
    fn call(&self, contract: &Address, fn_name: &str, args: Vec<Val>) -> Context {
        Context::Contract(ContractContext {
            contract: contract.clone(),
            fn_name: Symbol::new(&self.e, fn_name),
            args,
        })
    }
    fn transfer(&self, amount: i128) -> Context {
        self.call(&self.dollar, "transfer", (&self.account, &self.desk, amount).into_val(&self.e))
    }
    fn pay(&self, amount: i128) -> [Context; 2] {
        let args = (&self.account, Address::generate(&self.e), amount, 0i128).into_val(&self.e);
        [self.call(&self.desk, "pay", args), self.transfer(amount)]
    }

    /// Asks the account to approve `contexts`, and gives back the error number if it will not.
    fn ask(&self, who: Who, rules: &[u32], contexts: &[Context]) -> Result<(), u32> {
        let e = &self.e;
        let payload = BytesN::from_array(e, &[42; 32]);
        let rules = Vec::from_slice(e, rules);
        let digest = AuthDigestPreimage {
            account: self.account.clone(),
            signature_payload: payload.clone(),
            context_rule_ids: rules.clone(),
        }
        .digest(e)
        .to_array();
        let (signer, signature) = match who {
            Who::Helper => (
                self.helper.clone(),
                Bytes::from_array(e, &self.helper_key.sign(&digest).to_bytes()),
            ),
            Who::Owner => (self.owner.clone(), self.passkey(&digest)),
            Who::Stranger => (
                self.helper.clone(),
                Bytes::from_array(e, &SigningKey::from_bytes(&[8; 32]).sign(&digest).to_bytes()),
            ),
        };
        let proof = AuthPayload { signers: map![e, (signer, signature)], context_rule_ids: rules };
        e.try_invoke_contract_check_auth::<SmartAccountError>(
            &self.account,
            &payload,
            proof.into_val(e),
            &Vec::from_slice(e, contexts),
        )
        .map_err(|err| match err {
            Ok(ours) => ours as u32,
            Err(InvokeError::Contract(code)) => code,
            Err(InvokeError::Abort) => 0,
        })
    }

    fn passkey(&self, digest: &[u8; 32]) -> Bytes {
        let e = &self.e;
        let mut challenge = [0u8; 43];
        stellar_accounts::verifiers::utils::base64_url_encode(&mut challenge, digest);
        let client_data = std::format!(
            r#"{{"type":"webauthn.get","challenge":"{}","origin":"https://pennywise.test"}}"#,
            std::str::from_utf8(&challenge).unwrap()
        );
        let mut authenticator_data = [0u8; 37];
        authenticator_data[32] = 0x05; // present and verified
        let mut signed = Bytes::from_array(e, &authenticator_data);
        signed.append(&e.crypto().sha256(&Bytes::from_slice(e, client_data.as_bytes())).into());
        let hash = e.crypto().sha256(&signed).to_array();
        let signature: Signature = self.owner_key.sign_prehash(&hash).unwrap();
        let signature = signature.normalize_s().unwrap_or(signature);
        WebAuthnSigData {
            signature: BytesN::from_array(e, &signature.to_bytes().into()),
            authenticator_data: Bytes::from_array(e, &authenticator_data),
            client_data: Bytes::from_slice(e, client_data.to_string().as_bytes()),
        }
        .to_xdr(e)
    }
    fn spent(&self) -> i128 {
        let args = (1u32, &self.account).into_val(&self.e);
        let what = Symbol::new(&self.e, "get_spending_limit_data");
        self.e
            .invoke_contract::<SpendingLimitData>(&self.policy, &what, args)
            .cached_total_spent
    }
}

const OVER: Result<(), u32> = Err(SpendingLimitError::SpendingLimitExceeded as u32);
const NO_RULE: Result<(), u32> = Err(SmartAccountError::UnvalidatedContext as u32);

#[test]
fn the_helper_pays_up_to_the_limit_and_not_a_unit_more() {
    let w = world();
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(20 * ONE)]), Ok(()));
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(30 * ONE + 1)]), OVER);
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(30 * ONE)]), Ok(()));
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(1)]), OVER);
    assert_eq!(w.spent(), 50 * ONE);
}

#[test]
fn euros_take_the_owner() {
    let w = world();
    for rules in [[0, 0], [0, 1], [1, 1]] {
        assert_eq!(w.ask(Who::Helper, &rules, &w.pay(ONE)), NO_RULE);
    }
    assert_eq!(w.ask(Who::Owner, &[0, 0], &w.pay(ONE)), Ok(()));
}

#[test]
fn two_payments_in_one_transaction_are_added_up() {
    let w = world();
    assert_eq!(w.ask(Who::Helper, &[1, 1], &[w.transfer(30 * ONE), w.transfer(30 * ONE)]), OVER);
    assert_eq!(w.spent(), 0);
}

#[test]
fn the_window_rolls() {
    let w = world();
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(50 * ONE)]), Ok(()));
    w.e.ledger().set_sequence_number(1_000 + DAY - 1);
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(1)]), OVER);
    w.e.ledger().set_sequence_number(1_000 + DAY);
    assert_eq!(w.ask(Who::Helper, &[1], &[w.transfer(50 * ONE)]), Ok(()));
}

#[test]
fn the_passkey_has_no_limit_and_does_not_use_up_the_helpers() {
    let w = world();
    assert_eq!(w.ask(Who::Owner, &[0, 0], &w.pay(5_000 * ONE)), Ok(()));
    assert_eq!(w.spent(), 0);
}

#[test]
fn the_helper_cannot_reach_anything_else() {
    let w = world();
    let none = || Vec::new(&w.e);
    let other = Address::generate(&w.e);
    for (what, context) in [
        ("the account's own rules", w.call(&w.account, "add_signer", none())),
        ("the account's code", w.call(&w.account, "upgrade", none())),
        ("the limit", w.call(&w.policy, "set_spending_limit", none())),
        ("another token", w.call(&other, "transfer", none())),
        ("a payment under the owner's rule", w.transfer(ONE)),
    ] {
        assert_eq!(w.ask(Who::Helper, &[0], &[context]), NO_RULE, "{what}");
    }
    for (what, context) in [
        ("the account's own rules", w.call(&w.account, "add_signer", none())),
        ("a rule of its own", w.call(&w.account, "add_context_rule", w.rule(ONE))),
        ("the account's code", w.call(&w.account, "upgrade", none())),
        ("the limit", w.call(&w.policy, "set_spending_limit", none())),
        ("the desk under the dollar rule", w.call(&w.desk, "pay", none())),
    ] {
        assert_eq!(w.ask(Who::Helper, &[1], &[context]), NO_RULE, "{what}");
    }
}

#[test]
fn the_helper_cannot_hand_out_an_allowance() {
    let w = world();
    let args = (&w.account, Address::generate(&w.e), ONE, 2_000u32).into_val(&w.e);
    let approve = w.call(&w.dollar, "approve", args);
    assert_eq!(w.ask(Who::Helper, &[1], &[approve]), Err(SpendingLimitError::NotAllowed as u32));
}

#[test]
fn a_wrong_key_is_refused() {
    let w = world();
    assert!(w.ask(Who::Stranger, &[1], &[w.transfer(ONE)]).is_err());
    assert_eq!(w.spent(), 0);
}

#[test]
fn before_the_owner_says_so_the_helper_can_do_nothing() {
    let mut w = world();
    let nothing: Map<Address, Val> = Map::new(&w.e);
    w.account = w.e.register(ACCOUNT, (vec![&w.e, w.owner.clone()], nothing));
    assert!(w.ask(Who::Helper, &[0], &[w.transfer(1)]).is_err());
    assert!(w.ask(Who::Helper, &[1], &[w.transfer(1)]).is_err());
    assert_eq!(w.ask(Who::Owner, &[0], &[w.transfer(5_000 * ONE)]), Ok(()));
}
