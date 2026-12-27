extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    vec, IntoVal,
};

const DOLLAR: i128 = 10_000_000;
const NOW: u64 = 1_798_056_000;

struct World {
    e: Env,
    pool: PoolClient<'static>,
    dollar: TokenClient<'static>,
    leo: Address,
    maya: Address,
}

fn world() -> World {
    let e = Env::default();
    e.ledger().set_timestamp(NOW);
    let dollar = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    let pool = PoolClient::new(&e, &e.register(Pool, (dollar.clone(),)));
    let (leo, maya) = (Address::generate(&e), Address::generate(&e));
    let mint = StellarAssetClient::new(&e, &dollar);
    e.mock_all_auths();
    mint.mint(&leo, &(100 * DOLLAR));
    mint.mint(&maya, &(100 * DOLLAR));
    // what the interest is paid from
    mint.mint(&pool.address, &(50 * DOLLAR));
    World { dollar: TokenClient::new(&e, &dollar), e, pool, leo, maya }
}
impl World {
    fn ask(&self, request_type: u32, amount: i128) -> Vec<Request> {
        vec![&self.e, Request { request_type, address: self.dollar.address.clone(), amount }]
    }
    fn go(&self, who: &Address, request_type: u32, amount: i128) -> i128 {
        self.pool.submit(who, who, who, &self.ask(request_type, amount)).supply.get(DOLLARS).unwrap_or(0)
    }
    fn wait(&self, seconds: u64) {
        self.e.ledger().set_timestamp(self.e.ledger().timestamp() + seconds);
    }
}

#[test]
fn a_year_makes_five_and_a_half_percent() {
    let w = world();
    assert_eq!(w.go(&w.leo, PUT_IN, 100 * DOLLAR), 100 * DOLLAR);
    assert_eq!(w.dollar.balance(&w.leo), 0);
    w.wait(YEAR as u64);
    // asked for far more than there is, it is all of it
    assert_eq!(w.go(&w.leo, TAKE_OUT, 1_000 * DOLLAR), 0);
    assert_eq!(w.dollar.balance(&w.leo), 105 * DOLLAR + DOLLAR / 2);
}

#[test]
fn the_rate_it_tells_is_the_rate_it_pays() {
    let w = world();
    let (c, r) = (w.pool.get_config(), w.pool.get_reserve(&w.dollar.address));
    let lent = r.data.d_supply * r.data.d_rate * WHOLE / (r.data.b_supply * r.data.b_rate);
    let borrowers = i128::from(r.config.r_base) + i128::from(r.config.r_one) * lent / i128::from(r.config.util);
    let savers = borrowers * lent / WHOLE * (WHOLE - i128::from(c.bstop_rate)) / WHOLE;
    assert_eq!(savers, 550_000);
}

#[test]
fn part_of_it_comes_out_and_the_rest_goes_on() {
    let w = world();
    w.go(&w.leo, PUT_IN, 10 * DOLLAR);
    w.wait(YEAR as u64 / 2);
    let left = w.go(&w.leo, TAKE_OUT, 4 * DOLLAR);
    assert_eq!(w.dollar.balance(&w.leo), 94 * DOLLAR);
    let worth = left * w.pool.get_reserve(&w.dollar.address).data.b_rate / ONE;
    let should = 10 * DOLLAR + 2_750_000 - 4 * DOLLAR;
    assert!(worth <= should && should - worth <= 2, "{worth} {should}");
}

#[test]
fn nobody_gains_by_going_in_and_out() {
    let w = world();
    w.wait(12_345_678);
    for amount in [1i128, 2, 3, 99_999, 100_000, 1_234_567] {
        let had = w.dollar.balance(&w.maya);
        if w.pool.try_submit(&w.maya, &w.maya, &w.maya, &w.ask(PUT_IN, amount)).is_err() {
            continue;
        }
        w.go(&w.maya, TAKE_OUT, amount * 2);
        assert!(w.dollar.balance(&w.maya) <= had);
    }
}

#[test]
fn one_persons_is_not_anothers() {
    let w = world();
    w.go(&w.leo, PUT_IN, 10 * DOLLAR);
    assert!(w.pool.try_submit(&w.maya, &w.maya, &w.maya, &w.ask(TAKE_OUT, 1)).is_err());
    // maya signs, and it is leo's
    let ask = w.ask(TAKE_OUT, DOLLAR);
    let args = (&w.leo, &w.maya, &w.maya, ask.clone()).into_val(&w.e);
    let invoke = MockAuthInvoke { contract: &w.pool.address, fn_name: "submit", args, sub_invokes: &[] };
    let only_maya = [MockAuth { address: &w.maya, invoke: &invoke }];
    assert!(w.pool.mock_auths(&only_maya).try_submit(&w.leo, &w.maya, &w.maya, &ask).is_err());
}

#[test]
fn nonsense_is_turned_away() {
    let w = world();
    for (kind, amount) in [(PUT_IN, 0), (PUT_IN, -1), (TAKE_OUT, -5), (2, DOLLAR), (4, DOLLAR)] {
        assert!(w.pool.try_submit(&w.leo, &w.leo, &w.leo, &w.ask(kind, amount)).is_err());
    }
    let other = vec![&w.e, Request { request_type: PUT_IN, address: w.maya.clone(), amount: DOLLAR }];
    assert!(w.pool.try_submit(&w.leo, &w.leo, &w.leo, &other).is_err());
    assert!(w.pool.try_get_reserve(&w.maya).is_err());
}
