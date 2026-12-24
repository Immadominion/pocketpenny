extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
};

const ONE: i128 = 10_000_000;
const NOW: u64 = 1_798_056_000;
type Hop = (Vec<Address>, BytesN<32>, Address);

#[contract]
struct FakeOracle;
#[contractimpl]
impl FakeOracle {
    pub fn set(e: Env, price: Option<PriceData>) {
        e.storage().instance().set(&symbol_short!("price"), &price);
    }
    pub fn base(_e: Env) -> Asset {
        Asset::Other(symbol_short!("USD"))
    }
    pub fn decimals(_e: Env) -> u32 {
        14
    }
    pub fn lastprice(e: Env, _asset: Asset) -> Option<PriceData> {
        e.storage().instance().get(&symbol_short!("price")).unwrap()
    }
}

/// Trades like Aquarius does, and can be told to cheat.
#[contract]
struct FakeVenue;
#[contractimpl]
impl FakeVenue {
    /// `gives` in thousandths of a euro per dollar, `says` what it claims to have given, `takes` the share of the dollars it uses.
    pub fn set(e: Env, euro: Address, gives: i128, says: u128, takes: i128, again: bool) {
        e.storage().instance().set(&symbol_short!("set"), &(euro, gives, says, takes, again));
    }
    pub fn swap_chained(
        e: Env,
        user: Address,
        _swaps_chain: Vec<Hop>,
        token_in: Address,
        in_amount: u128,
        _out_min: u128,
    ) -> u128 {
        user.require_auth();
        let (euro, gives, says, takes, again): (Address, i128, u128, i128, bool) =
            e.storage().instance().get(&symbol_short!("set")).unwrap();
        let (me, amount) = (e.current_contract_address(), in_amount as i128);
        let dollar = TokenClient::new(&e, &token_in);
        dollar.transfer(&user, &me, &(amount * takes / 100));
        if again {
            dollar.transfer(&user, &me, &(amount * takes / 100));
        }
        TokenClient::new(&e, &euro).transfer(&me, &user, &(amount * gives / 1_000));
        says
    }
}

struct World {
    e: Env,
    market: MarketClient<'static>,
    oracle: FakeOracleClient<'static>,
    venue: FakeVenueClient<'static>,
    dollar: TokenClient<'static>,
    euro: TokenClient<'static>,
    leo: Address,
    maya: Address,
    route: Vec<Hop>,
}

fn world() -> World {
    let e = Env::default();
    e.ledger().set_timestamp(NOW);
    e.mock_all_auths();
    let token = || e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    let (dollar, euro) = (token(), token());
    let oracle = FakeOracleClient::new(&e, &e.register(FakeOracle, ()));
    // a dollar is 0.93650 euros
    oracle.set(&Some(PriceData { price: 106_780_000_000_000, timestamp: NOW }));
    let venue = FakeVenueClient::new(&e, &e.register(FakeVenue, ()));
    venue.set(&euro, &937, &0, &100, &false);
    let config = Config {
        dollar: dollar.clone(),
        euro: euro.clone(),
        venue: venue.address.clone(),
        oracle: oracle.address.clone(),
        max_below_bps: 100,
        max_age: 3_600,
    };
    let market = MarketClient::new(&e, &e.register(Market, (config,)));
    let (leo, maya) = (Address::generate(&e), Address::generate(&e));
    StellarAssetClient::new(&e, &dollar).mint(&leo, &(200 * ONE));
    StellarAssetClient::new(&e, &euro).mint(&venue.address, &(1_000 * ONE));
    let route = vec![
        &e,
        (vec![&e, dollar.clone(), euro.clone()], BytesN::from_array(&e, &[7; 32]), euro.clone()),
    ];
    World {
        dollar: TokenClient::new(&e, &dollar),
        euro: TokenClient::new(&e, &euro),
        e,
        market,
        oracle,
        venue,
        leo,
        maya,
        route,
    }
}

impl World {
    fn pay(&self, dollars: i128, at_least: i128) -> Result<i128, Error> {
        match self.market.try_pay(&self.leo, &self.maya, &dollars, &at_least, &self.route) {
            Ok(euros) => Ok(euros.unwrap()),
            Err(e) => Err(e.unwrap()),
        }
    }
    fn nothing_moved(&self) {
        assert_eq!(self.dollar.balance(&self.leo), 200 * ONE);
        assert_eq!(self.euro.balance(&self.maya), 0);
        self.keeps_nothing();
    }
    fn keeps_nothing(&self) {
        assert_eq!(self.dollar.balance(&self.market.address), 0);
        assert_eq!(self.euro.balance(&self.market.address), 0);
    }
}

#[test]
fn every_euro_goes_to_the_friend() {
    let w = world();
    let euros = w.pay(20 * ONE, 187 * ONE / 10).unwrap();
    assert_eq!(euros, 1874 * ONE / 100);
    assert_eq!(w.euro.balance(&w.maya), euros);
    assert_eq!(w.dollar.balance(&w.leo), 180 * ONE);
    w.keeps_nothing();
}

#[test]
fn less_than_agreed_does_nothing() {
    let w = world();
    assert_eq!(w.pay(20 * ONE, 1874 * ONE / 100 + 1), Err(Error::BelowMinimum));
    w.nothing_moved();
}

#[test]
fn a_bad_deal_does_nothing_even_when_it_was_agreed_to() {
    let w = world();
    // 1% under 0.93650 is 0.92714
    w.venue.set(&w.euro.address, &927, &0, &100, &false);
    assert_eq!(w.pay(20 * ONE, 1), Err(Error::BelowPublicPrice));
    w.nothing_moved();
    w.venue.set(&w.euro.address, &928, &0, &100, &false);
    assert_eq!(w.pay(20 * ONE, 1), Ok(1856 * ONE / 100));
}

#[test]
fn what_the_venue_says_does_not_count() {
    let w = world();
    w.venue.set(&w.euro.address, &0, &1_000_000_000, &100, &false);
    assert_eq!(w.pay(20 * ONE, 1), Err(Error::BelowMinimum));
    w.nothing_moved();
}

#[test]
fn no_dollar_stays_behind() {
    let w = world();
    // this venue asks for less than it was allowed to take, which its approval does not cover
    w.venue.set(&w.euro.address, &937, &0, &99, &false);
    assert!(w.market.try_pay(&w.leo, &w.maya, &(20 * ONE), &1, &w.route).is_err());
    w.nothing_moved();
}

#[test]
fn the_venue_can_take_the_dollars_once() {
    let w = world();
    // somebody left dollars here by mistake, and the venue wants them too
    StellarAssetClient::new(&w.e, &w.dollar.address).mint(&w.market.address, &(50 * ONE));
    w.venue.set(&w.euro.address, &937, &0, &100, &true);
    w.e.set_auths(&[]);
    let args = (&w.leo, &w.maya, 20 * ONE, 1i128, &w.route).into_val(&w.e);
    let moves = (&w.leo, &w.market.address, 20 * ONE).into_val(&w.e);
    let tried = w
        .market
        .mock_auths(&[MockAuth {
            address: &w.leo,
            invoke: &MockAuthInvoke {
                contract: &w.market.address,
                fn_name: "pay",
                args,
                sub_invokes: &[MockAuthInvoke {
                    contract: &w.dollar.address,
                    fn_name: "transfer",
                    args: moves,
                    sub_invokes: &[],
                }],
            },
        }])
        .try_pay(&w.leo, &w.maya, &(20 * ONE), &1, &w.route);
    assert!(tried.is_err());
    assert_eq!(w.dollar.balance(&w.market.address), 50 * ONE);
    assert_eq!(w.dollar.balance(&w.leo), 200 * ONE);
}

#[test]
fn only_the_sender_can_send_and_only_exactly_this() {
    let w = world();
    let allowed = (&w.leo, &w.maya, 20 * ONE, 18 * ONE, &w.route).into_val(&w.e);
    let moves = (&w.leo, &w.market.address, 20 * ONE).into_val(&w.e);
    let auth = [MockAuth {
        address: &w.leo,
        invoke: &MockAuthInvoke {
            contract: &w.market.address,
            fn_name: "pay",
            args: allowed,
            sub_invokes: &[MockAuthInvoke {
                contract: &w.dollar.address,
                fn_name: "transfer",
                args: moves,
                sub_invokes: &[],
            }],
        },
    }];
    let thief = Address::generate(&w.e);
    let try_with = |to: &Address, dollars: i128, least: i128| {
        w.market.mock_auths(&auth).try_pay(&w.leo, to, &dollars, &least, &w.route).is_ok()
    };
    assert!(!try_with(&thief, 20 * ONE, 18 * ONE));
    assert!(!try_with(&w.maya, 21 * ONE, 18 * ONE));
    assert!(!try_with(&w.maya, 20 * ONE, 1));
    assert!(try_with(&w.maya, 20 * ONE, 18 * ONE));
}

#[test]
fn no_public_price_no_payment() {
    let w = world();
    w.oracle.set(&None);
    assert_eq!(w.pay(20 * ONE, 1), Err(Error::NoPrice));
    w.oracle.set(&Some(PriceData { price: 106_780_000_000_000, timestamp: NOW - 3_601 }));
    assert_eq!(w.pay(20 * ONE, 1), Err(Error::StalePrice));
    w.oracle.set(&Some(PriceData { price: 0, timestamp: NOW }));
    assert_eq!(w.pay(20 * ONE, 1), Err(Error::NoPrice));
    w.nothing_moved();
}

#[test]
fn silly_amounts_are_refused() {
    let w = world();
    for dollars in [0, -1, -20 * ONE, 1] {
        assert_eq!(w.pay(dollars, 0), Err(Error::BadAmount), "{dollars}");
    }
    assert_eq!(w.pay(i128::MAX, 0), Err(Error::Overflow));
    w.nothing_moved();
}

#[test]
fn money_already_here_is_not_given_away() {
    let w = world();
    StellarAssetClient::new(&w.e, &w.euro.address).mint(&w.market.address, &(5 * ONE));
    assert_eq!(w.pay(20 * ONE, 1), Ok(1874 * ONE / 100));
    assert_eq!(w.euro.balance(&w.market.address), 5 * ONE);
}
