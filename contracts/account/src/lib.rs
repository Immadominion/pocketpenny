#![no_std]
//! The account that holds Leo's money.
//!
//! All the checking is OpenZeppelin's `stellar-accounts` v0.8.0. This contract
//! only fixes the three rules an account is born with:
//!
//! | id | applies to              | who can approve | limit             |
//! |----|-------------------------|-----------------|-------------------|
//! | 0  | anything                | owner (passkey) | none              |
//! | 1  | calls to the dollar     | helper (ours)   | `daily_limit`     |
//! | 2  | calls to the euro desk  | helper (ours)   | dollars, by rule 1|
//!
//! A payment in euros calls the desk, and the desk calls the dollar. Both calls
//! are checked, so the payment that lands in euros is the one that counts.
//!
//! The helper has no rule for this contract itself or for the limit contract, so
//! it cannot add a signer, change a rule or raise its own limit. There is no
//! admin and no upgrade function.
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl, contracttype,
    crypto::Hash,
    map, vec, Address, BytesN, Env, IntoVal, Map, String, Val, Vec,
};
use stellar_accounts::{
    policies::spending_limit::SpendingLimitAccountParams,
    smart_account::{
        self, AuthDigestPreimage, AuthPayload, ContextRule, ContextRuleType, Signer, SmartAccount,
        SmartAccountError,
    },
};

/// What the helper may do without the owner.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Allowance {
    /// The dollar token.
    pub dollar: Address,
    /// The contract that turns dollars into euros.
    pub desk: Address,
    /// The contract that counts what was spent.
    pub limit_policy: Address,
    /// Most the helper can move per period, in the token's smallest unit.
    pub daily_limit: i128,
    /// Length of the rolling period. 17,280 ledgers of 5 seconds is a day.
    pub period_ledgers: u32,
    /// Last ledger at which the helper works at all, if any.
    pub valid_until: Option<u32>,
}

#[contract]
pub struct PennywiseAccount;

#[contractimpl]
impl PennywiseAccount {
    pub fn __constructor(e: &Env, owner: Signer, helper: Signer, allowance: Allowance) {
        let none: Map<Address, Val> = Map::new(e);
        let limit: Val = SpendingLimitAccountParams {
            spending_limit: allowance.daily_limit,
            period_ledgers: allowance.period_ledgers,
        }
        .into_val(e);

        smart_account::add_context_rule(
            e,
            &ContextRuleType::Default,
            &String::from_str(e, "owner"),
            None,
            &vec![e, owner],
            &none,
        );
        smart_account::add_context_rule(
            e,
            &ContextRuleType::CallContract(allowance.dollar),
            &String::from_str(e, "helper-dollars"),
            allowance.valid_until,
            &vec![e, helper.clone()],
            &map![e, (allowance.limit_policy, limit)],
        );
        smart_account::add_context_rule(
            e,
            &ContextRuleType::CallContract(allowance.desk),
            &String::from_str(e, "helper-desk"),
            allowance.valid_until,
            &vec![e, helper],
            &none,
        );
    }
}

#[contractimpl]
impl CustomAccountInterface for PennywiseAccount {
    type Error = SmartAccountError;
    type Signature = AuthPayload;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signatures: AuthPayload,
        auth_contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        smart_account::do_check_auth(&e, &signature_payload, &signatures, &auth_contexts)
    }
}

#[contractimpl(contracttrait)]
impl SmartAccount for PennywiseAccount {}

#[cfg(test)]
mod test;
