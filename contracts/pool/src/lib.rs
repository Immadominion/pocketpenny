#![no_std]
//! Where practice savings earn practice interest. Only for the test network.
//!
//! With real money that is Blend's lending pool, which has no twin here that takes
//! the dollars we practise with. This one answers the same four calls in the same
//! shapes, so everything on our side is the same code. Nobody borrows from it: the
//! interest comes out of what we put in ourselves, and grows by the clock.
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, map, token::TokenClient, Address, Env,
    Map, Vec,
};

const DAY: u32 = 17_280;
const YEAR: i128 = 31_557_600;
/// Blend counts what a share is worth in millionths of a millionth.
const ONE: i128 = 1_000_000_000_000;
/// And rates and parts of things in ten-millionths.
const WHOLE: i128 = 10_000_000;
/// Our dollars are the only thing in it, under the number they have over there.
const DOLLARS: u32 = 1;
const PUT_IN: u32 = 0;
const TAKE_OUT: u32 = 1;

/// What borrowers would pay here, how much is lent out, and what the pool keeps of
/// the interest. Together: 5.5% a year for whoever saves.
const BASE: i128 = 100_000;
const SLOPE: i128 = 759_375;
const LENT_OUT: i128 = 8_000_000;
const KEPT: i128 = 2_000_000;

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Request {
    pub request_type: u32,
    pub address: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Positions {
    pub liabilities: Map<u32, i128>,
    pub collateral: Map<u32, i128>,
    pub supply: Map<u32, i128>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PoolConfig {
    pub bstop_rate: u32,
    pub status: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct ReserveConfig {
    pub index: u32,
    pub enabled: bool,
    pub supply_cap: i128,
    pub util: u32,
    pub r_base: u32,
    pub r_one: u32,
    pub r_two: u32,
    pub r_three: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct ReserveData {
    pub b_rate: i128,
    pub d_rate: i128,
    pub b_supply: i128,
    pub d_supply: i128,
    pub ir_mod: i128,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Reserve {
    pub asset: Address,
    pub config: ReserveConfig,
    pub data: ReserveData,
}

#[contracttype]
enum Key {
    Dollar,
    Born,
    Of(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadRequest = 1,
    NothingThere = 2,
}

#[contract]
pub struct Pool;

#[contractimpl]
impl Pool {
    pub fn __constructor(e: Env, dollar: Address) {
        e.storage().instance().set(&Key::Dollar, &dollar);
        e.storage().instance().set(&Key::Born, &e.ledger().timestamp());
    }

    /// Puts dollars in, or takes them out again with what they earned. Asked for more
    /// than somebody has here, it hands over all of it.
    pub fn submit(
        e: Env,
        from: Address,
        spender: Address,
        to: Address,
        requests: Vec<Request>,
    ) -> Result<Positions, Error> {
        spender.require_auth();
        if from != spender {
            from.require_auth();
        }
        e.storage().instance().extend_ttl(29 * DAY, 30 * DAY);

        let dollar = Self::dollar(&e);
        let token = TokenClient::new(&e, &dollar);
        let rate = Self::rate(&e);
        let mut shares = Self::shares(&e, &from);
        for Request { request_type, address, amount } in requests.iter() {
            if address != dollar || amount <= 0 {
                return Err(Error::BadRequest);
            }
            match request_type {
                PUT_IN => {
                    let more = amount * ONE / rate;
                    if more == 0 {
                        return Err(Error::BadRequest);
                    }
                    token.transfer(&spender, &e.current_contract_address(), &amount);
                    shares += more;
                }
                TAKE_OUT => {
                    if shares == 0 {
                        return Err(Error::NothingThere);
                    }
                    // rounded up, so nobody takes more than their shares are worth
                    let gone = (amount * ONE + rate - 1) / rate;
                    let (gone, out) =
                        if gone > shares { (shares, shares * rate / ONE) } else { (gone, amount) };
                    shares -= gone;
                    token.transfer(&e.current_contract_address(), &to, &out);
                }
                _ => return Err(Error::BadRequest),
            }
        }
        let key = Key::Of(from.clone());
        if shares == 0 {
            e.storage().persistent().remove(&key);
        } else {
            e.storage().persistent().set(&key, &shares);
            e.storage().persistent().extend_ttl(&key, 29 * DAY, 30 * DAY);
        }
        Ok(Self::get_positions(e, from))
    }

    pub fn get_positions(e: Env, address: Address) -> Positions {
        let shares = Self::shares(&e, &address);
        let mut supply = Map::new(&e);
        if shares > 0 {
            supply.set(DOLLARS, shares);
        }
        Positions { liabilities: map![&e], collateral: map![&e], supply }
    }

    /// As if this much of a big pool were lent out.
    pub fn get_reserve(e: Env, asset: Address) -> Result<Reserve, Error> {
        if asset != Self::dollar(&e) {
            return Err(Error::BadRequest);
        }
        let rate = Self::rate(&e);
        let b_supply = WHOLE * WHOLE;
        Ok(Reserve {
            asset,
            config: ReserveConfig {
                index: DOLLARS,
                enabled: true,
                supply_cap: WHOLE * WHOLE * WHOLE,
                util: LENT_OUT as u32,
                r_base: BASE as u32,
                r_one: SLOPE as u32,
                r_two: 0,
                r_three: 0,
            },
            data: ReserveData {
                b_rate: rate,
                d_rate: rate,
                b_supply,
                d_supply: b_supply * LENT_OUT / WHOLE,
                ir_mod: WHOLE,
            },
        })
    }

    pub fn get_config(_e: Env) -> PoolConfig {
        PoolConfig { bstop_rate: KEPT as u32, status: 0 }
    }
}

impl Pool {
    fn dollar(e: &Env) -> Address {
        e.storage().instance().get(&Key::Dollar).unwrap()
    }
    fn shares(e: &Env, who: &Address) -> i128 {
        e.storage().persistent().get(&Key::Of(who.clone())).unwrap_or(0)
    }
    /// What a share is worth now: a little more every second.
    fn rate(e: &Env) -> i128 {
        let born: u64 = e.storage().instance().get(&Key::Born).unwrap();
        let on = i128::from(e.ledger().timestamp() - born);
        let a_year = (BASE + SLOPE) * LENT_OUT / WHOLE * (WHOLE - KEPT) / WHOLE;
        ONE + ONE / WHOLE * a_year * on / YEAR
    }
}

#[cfg(test)]
mod test;
