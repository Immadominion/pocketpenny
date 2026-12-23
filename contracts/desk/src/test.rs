extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    IntoVal,
};

const ONE: i128 = 10_000_000;
const NOW: u64 = 1_798_056_000;

/// Reflector's shape with a price the test sets.
#[contract]
struct FakeOracle;
#[contractimpl]
impl FakeOracle {
    pub fn set(e: Env, base: Symbol, price: Option<PriceData>) {
        e.storage().instance().set(&symbol_short!("base"), &base);
        e.storage().instance().set(&symbol_short!("price"), &price);
    }
    pub fn base(e: Env) -> Asset {
        Asset::Other(e.storage().instance().get(&symbol_short!("base")).unwrap())
    }
    pub fn decimals(_e: Env) -> u32 {
        14
    }
    pub fn lastprice(e: Env, asset: Asset) -> Option<PriceData> {
        assert_eq!(asset, Asset::Other(symbol_short!("EUR")));
        e.storage().instance().get(&symbol_short!("price")).unwrap()
    }
}

struct World {
    e: Env,
    desk: DeskClient<'static>,
    oracle: FakeOracleClient<'static>,
    dollar: TokenClient<'static>,
    euro: TokenClient<'static>,
    owner: Address,
    leo: Address,
    maya: Address,
}

fn world(spread_bps: u32) -> World {
    let e = Env::default();
    e.ledger().set_timestamp(NOW);
    e.mock_all_auths();
    let token = || e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    let (dollar, euro) = (token(), token());
    let oracle = FakeOracleClient::new(&e, &e.register(FakeOracle, ()));
    oracle.set(&symbol_short!("USD"), &Some(PriceData { price: 106_780_000_000_000, timestamp: NOW }));
    let (owner, leo, maya) = (Address::generate(&e), Address::generate(&e), Address::generate(&e));
    let config = Config {
        owner: owner.clone(),
        dollar: dollar.clone(),
        euro: euro.clone(),
        oracle: oracle.address.clone(),
        spread_bps,
        max_age: 900,
    };
    let desk = DeskClient::new(&e, &e.register(Desk, (config,)));
    StellarAssetClient::new(&e, &dollar).mint(&leo, &(200 * ONE));
    StellarAssetClient::new(&e, &euro).mint(&desk.address, &(100 * ONE));
    World { dollar: TokenClient::new(&e, &dollar), euro: TokenClient::new(&e, &euro), e, desk, oracle, owner, leo, maya }
}

#[test]
fn pays_in_one_step_at_the_oracle_rate() {
    let w = world(20);
    let quote = w.desk.quote(&(20 * ONE));
    // 20 / 1.0678 * 0.998, rounded down.
    assert_eq!(quote.euros_out, 186_926_390);
    assert_eq!(w.desk.pay(&w.leo, &w.maya, &(20 * ONE), &quote.euros_out), quote.euros_out);
    assert_eq!(w.dollar.balance(&w.leo), 180 * ONE);
    assert_eq!(w.dollar.balance(&w.desk.address), 20 * ONE);
    assert_eq!(w.euro.balance(&w.maya), quote.euros_out);
}

#[test]
fn a_worse_rate_than_agreed_moves_nothing() {
    let w = world(20);
    let agreed = w.desk.quote(&(20 * ONE)).euros_out;
    w.oracle.set(&symbol_short!("USD"), &Some(PriceData { price: 110_000_000_000_000, timestamp: NOW }));
    assert_eq!(w.desk.try_pay(&w.leo, &w.maya, &(20 * ONE), &agreed), Err(Ok(Error::BelowMinimum)));
    assert_eq!(w.dollar.balance(&w.leo), 200 * ONE);
    assert_eq!(w.euro.balance(&w.maya), 0);
}

#[test]
fn refuses_old_missing_and_nonsense_prices() {
    let w = world(0);
    let price = |price, timestamp| w.oracle.set(&symbol_short!("USD"), &Some(PriceData { price, timestamp }));
    price(106_780_000_000_000, NOW - 900);
    assert!(w.desk.try_quote(&ONE).is_ok());
    price(106_780_000_000_000, NOW - 901);
    assert_eq!(w.desk.try_quote(&ONE), Err(Ok(Error::StalePrice)));
    price(0, NOW);
    assert_eq!(w.desk.try_quote(&ONE), Err(Ok(Error::NoPrice)));
    price(-1, NOW);
    assert_eq!(w.desk.try_quote(&ONE), Err(Ok(Error::NoPrice)));
    w.oracle.set(&symbol_short!("USD"), &None);
    assert_eq!(w.desk.try_quote(&ONE), Err(Ok(Error::NoPrice)));
}

#[test]
fn refuses_bad_amounts() {
    let w = world(20);
    for bad in [0, -1, i128::MIN, 1] {
        assert_eq!(w.desk.try_quote(&bad), Err(Ok(Error::BadAmount)));
    }
    assert_eq!(w.desk.try_quote(&i128::MAX), Err(Ok(Error::Overflow)));
}

#[test]
fn says_so_when_the_euros_run_out() {
    let w = world(20);
    assert_eq!(w.desk.try_pay(&w.leo, &w.maya, &(150 * ONE), &0), Err(Ok(Error::OutOfEuros)));
    assert_eq!(w.dollar.balance(&w.leo), 200 * ONE);
}

/// Approval for one payment is not approval for another person or amount.
#[test]
fn the_payer_signs_who_and_how_much() {
    let w = world(20);
    let stranger = Address::generate(&w.e);
    let approve = |to: &Address, dollars: i128| {
        w.e.mock_auths(&[MockAuth {
            address: &w.leo,
            invoke: &MockAuthInvoke {
                contract: &w.desk.address,
                fn_name: "pay",
                args: (&w.leo, to, dollars, 0i128).into_val(&w.e),
                sub_invokes: &[MockAuthInvoke {
                    contract: &w.dollar.address,
                    fn_name: "transfer",
                    args: (&w.leo, &w.desk.address, dollars).into_val(&w.e),
                    sub_invokes: &[],
                }],
            },
        }]);
    };
    approve(&w.maya, 20 * ONE);
    assert!(w.desk.try_pay(&w.leo, &stranger, &(20 * ONE), &0).is_err());
    approve(&w.maya, 20 * ONE);
    assert!(w.desk.try_pay(&w.leo, &w.maya, &(21 * ONE), &0).is_err());
    approve(&w.maya, 20 * ONE);
    assert!(w.desk.try_pay(&w.leo, &w.maya, &(20 * ONE), &0).is_ok());
}

#[test]
fn only_the_owner_takes_stock_out() {
    let w = world(20);
    let withdraw = |who: &Address| {
        w.e.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &w.desk.address,
                fn_name: "withdraw",
                args: (&w.euro.address, who, ONE).into_val(&w.e),
                sub_invokes: &[],
            },
        }]);
        w.desk.try_withdraw(&w.euro.address, who, &ONE).is_ok()
    };
    assert!(!withdraw(&w.leo));
    assert!(withdraw(&w.owner));
    assert_eq!(w.euro.balance(&w.owner), ONE);
}

#[test]
#[should_panic]
fn will_not_open_on_an_oracle_that_does_not_count_in_dollars() {
    let w = world(20);
    let config = w.desk.config();
    w.oracle.set(&symbol_short!("EUR"), &None);
    w.e.register(Desk, (config,));
}
