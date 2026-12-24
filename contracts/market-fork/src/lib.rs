//! Runs our market contract against the real thing: Aquarius' router and pools,
//! Reflector, and both coins, with their own code and the state they had when
//! `scripts/fork-market.mjs` copied them. Only our contract and the dollars in
//! Leo's account are made up. It uses the very file that would be put on the
//! network, so build that first:
//!
//!     stellar contract build --package penny-market
//!     cd market-fork && cargo test
#![cfg(test)]
use soroban_sdk::{
    testutils::{
        Address as _, HostError, LedgerInfo, MockAuth, MockAuthInvoke, SnapshotSource,
        SnapshotSourceInput,
    },
    token::{StellarAssetClient, TokenClient},
    xdr::{LedgerEntry, LedgerKey, Limits, ReadXdr, ScVal},
    Address, BytesN, Env, IntoVal, TryFromVal, Vec,
};
use std::{collections::BTreeMap, rc::Rc, vec::Vec as List};

mod ours {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/penny_market.wasm");
}
use ours::{Client as MarketClient, Config, Error};

type Hop = (Vec<Address>, BytesN<32>, Address);
const ONE: i128 = 10_000_000;

struct Copied(BTreeMap<LedgerKey, (Rc<LedgerEntry>, Option<u32>)>);
impl SnapshotSource for Copied {
    fn get(&self, key: &Rc<LedgerKey>) -> Result<Option<(Rc<LedgerEntry>, Option<u32>)>, HostError> {
        Ok(self.0.get(key).cloned())
    }
}

struct Fork {
    e: Env,
    market: MarketClient<'static>,
    dollar: TokenClient<'static>,
    euro: TokenClient<'static>,
    leo: Address,
    maya: Address,
    /// dollars in, the way there, and what Aquarius said would come out
    routes: List<(i128, Vec<Hop>, i128)>,
}

fn fork() -> Fork {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/copy/mainnet.json")).unwrap();
    let copy: serde_json::Value = serde_json::from_str(&text).unwrap();
    let s = |v: &serde_json::Value| v.as_str().unwrap().to_string();
    let entries = copy["entries"].as_array().unwrap().iter().map(|entry| {
        (
            LedgerKey::from_xdr_base64(s(&entry[0]), Limits::none()).unwrap(),
            (
                Rc::new(LedgerEntry::from_xdr_base64(s(&entry[1]), Limits::none()).unwrap()),
                entry[2].as_u64().map(|n| n as u32),
            ),
        )
    });
    let e = Env::from_ledger_snapshot(SnapshotSourceInput {
        source: Rc::new(Copied(entries.collect())),
        ledger_info: Some(LedgerInfo {
            protocol_version: copy["protocol"].as_u64().unwrap() as u32,
            sequence_number: copy["ledger"].as_u64().unwrap() as u32,
            timestamp: copy["timestamp"].as_u64().unwrap(),
            network_id: e_hash("Public Global Stellar Network ; September 2015"),
            base_reserve: 5_000_000,
            min_persistent_entry_ttl: 2_073_600,
            min_temp_entry_ttl: 17_280,
            max_entry_ttl: 3_110_400,
        }),
        snapshot: None,
    });
    e.mock_all_auths();
    let at = |name: &str| Address::from_str(&e, copy[name].as_str().unwrap());
    let (dollar, euro) = (at("dollar"), at("euro"));
    let config = Config {
        dollar: dollar.clone(),
        euro: euro.clone(),
        venue: at("venue"),
        oracle: at("oracle"),
        max_below_bps: 100,
        max_age: 3_600,
    };
    let market = MarketClient::new(&e, &e.register(ours::WASM, (config,)));
    let (leo, maya) = (Address::generate(&e), Address::generate(&e));
    StellarAssetClient::new(&e, &dollar).mint(&leo, &(2_000 * ONE));
    // here every contract's code is read again for each call, which the network does not charge for
    e.cost_estimate().budget().reset_unlimited();
    // from here on, nobody approves anything that is not said out loud
    e.set_auths(&[]);
    let routes = copy["routes"].as_array().unwrap().iter().map(|r| {
        let way = ScVal::from_xdr_base64(s(&r["route"]), Limits::none()).unwrap();
        let way: soroban_sdk::Val = soroban_sdk::Val::try_from_val(&e, &way).unwrap();
        (
            s(&r["dollars"]).parse().unwrap(),
            Vec::<Hop>::try_from_val(&e, &way).unwrap(),
            s(&r["says"]).parse().unwrap(),
        )
    }).collect();
    Fork { dollar: TokenClient::new(&e, &dollar), euro: TokenClient::new(&e, &euro), market, leo, maya, routes, e }
}

impl Fork {
    /// Leo approves this payment and the move of his dollars, and nothing else is approved for anybody.
    fn pay(&self, dollars: i128, at_least: i128, route: &Vec<Hop>) -> Result<i128, Option<Error>> {
        let (args, moves) = (
            (&self.leo, &self.maya, dollars, at_least, route).into_val(&self.e),
            (&self.leo, &self.market.address, dollars).into_val(&self.e),
        );
        let tried = self
            .market
            .mock_auths(&[MockAuth {
                address: &self.leo,
                invoke: &MockAuthInvoke {
                    contract: &self.market.address,
                    fn_name: "pay",
                    args,
                    sub_invokes: &[MockAuthInvoke {
                        contract: &self.dollar.address,
                        fn_name: "transfer",
                        args: moves,
                        sub_invokes: &[],
                    }],
                },
            }])
            .try_pay(&self.leo, &self.maya, &dollars, &at_least, route);
        match tried {
            Ok(euros) => Ok(euros.unwrap()),
            Err(e) => Err(e.ok()),
        }
    }
    fn nothing_moved(&self) {
        assert_eq!(self.dollar.balance(&self.leo), 2_000 * ONE);
        assert_eq!(self.euro.balance(&self.maya), 0);
        assert_eq!(self.dollar.balance(&self.market.address), 0);
        assert_eq!(self.euro.balance(&self.market.address), 0);
    }
}

fn e_hash(passphrase: &str) -> [u8; 32] {
    let e = Env::default();
    e.crypto().sha256(&soroban_sdk::Bytes::from_slice(&e, passphrase.as_bytes())).to_array()
}

#[test]
fn a_friend_gets_euros_on_the_real_market() {
    for i in 0..4 {
        let w = fork();
        let (dollars, route, says) = w.routes[i].clone();
        let euros = w.pay(dollars, says * 998 / 1_000, &route).unwrap();
        println!("${} landed as {} euros, by {} pools", dollars / ONE, euros as f64 / 1e7, route.len());
        assert_eq!(w.euro.balance(&w.maya), euros);
        assert_eq!(w.dollar.balance(&w.leo), 2_000 * ONE - dollars);
        assert_eq!(w.dollar.balance(&w.market.address), 0);
        assert_eq!(w.euro.balance(&w.market.address), 0);
        // the route was asked for a moment before the copy was made
        assert!((euros - says).abs() * 1_000 < says, "{euros} is not near {says}");
        assert!(euros >= w.market.floor(&dollars));
    }
}

#[test]
fn asking_for_more_than_the_market_gives_does_nothing() {
    let w = fork();
    let (dollars, route, says) = w.routes[1].clone();
    assert_eq!(w.pay(dollars, says * 102 / 100, &route), Err(Some(Error::BelowMinimum)));
    w.nothing_moved();
}

#[test]
fn a_route_that_ends_in_another_coin_does_nothing() {
    let w = fork();
    let (dollars, route, _) = w.routes.iter().find(|(_, r, _)| r.len() > 1).unwrap().clone();
    assert!(w.pay(dollars, 1, &route.slice(0..route.len() - 1)).is_err());
    w.nothing_moved();
}

#[test]
fn a_route_with_no_steps_does_nothing() {
    let w = fork();
    assert!(w.pay(20 * ONE, 1, &Vec::new(&w.e)).is_err());
    w.nothing_moved();
}
