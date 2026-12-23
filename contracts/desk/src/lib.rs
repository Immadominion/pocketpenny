#![no_std]
//! Dollars in, euros out, in one call.
//!
//! The rate is Reflector's public EUR/USD price less a fixed spread. The euros
//! are the desk owner's own stock. The owner can take that stock back, and can
//! do nothing else: the spread, the oracle and the code cannot change.
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    symbol_short, token::TokenClient, Address, Env, Symbol,
};

const BPS: i128 = 10_000;
const DAY: u32 = 17_280;

/// The part of the SEP-40 oracle interface that Reflector serves and we use.
#[contractclient(name = "OracleClient")]
pub trait Oracle {
    fn base(e: Env) -> Asset;
    fn decimals(e: Env) -> u32;
    fn lastprice(e: Env, asset: Asset) -> Option<PriceData>;
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    pub owner: Address,
    pub dollar: Address,
    pub euro: Address,
    pub oracle: Address,
    /// What the desk keeps, in hundredths of a percent.
    pub spread_bps: u32,
    /// Oldest price the desk accepts, in seconds.
    pub max_age: u64,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Quote {
    pub euros_out: i128,
    /// Dollars per euro from the oracle, scaled by `10^decimals`.
    pub price: i128,
    pub decimals: u32,
    pub timestamp: u64,
}

#[contracttype]
enum Key {
    Config,
    /// `10^decimals` of the oracle is derived from this, read once at birth.
    Decimals,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadConfig = 1,
    BadAmount = 2,
    NoPrice = 3,
    StalePrice = 4,
    /// The rate moved past what was agreed.
    BelowMinimum = 5,
    /// The desk is out of euros.
    OutOfEuros = 6,
    Overflow = 7,
}

#[contractevent(topics = ["paid"])]
#[derive(Clone, Debug, PartialEq)]
pub struct Paid {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub dollars_in: i128,
    pub euros_out: i128,
    pub price: i128,
}

#[contract]
pub struct Desk;

#[contractimpl]
impl Desk {
    pub fn __constructor(e: Env, config: Config) -> Result<(), Error> {
        let oracle = OracleClient::new(&e, &config.oracle);
        let decimals = oracle.decimals();
        let same_units = TokenClient::new(&e, &config.dollar).decimals()
            == TokenClient::new(&e, &config.euro).decimals();
        if !same_units
            || oracle.base() != Asset::Other(symbol_short!("USD"))
            || decimals > 18
            || i128::from(config.spread_bps) >= BPS
            || config.max_age == 0
        {
            return Err(Error::BadConfig);
        }
        e.storage().instance().set(&Key::Config, &config);
        e.storage().instance().set(&Key::Decimals, &decimals);
        Ok(())
    }

    /// What `dollars_in` buys right now.
    pub fn quote(e: Env, dollars_in: i128) -> Result<Quote, Error> {
        let config = Self::config(e.clone());
        let decimals: u32 = e.storage().instance().get(&Key::Decimals).unwrap();
        quote(&e, &config, decimals, dollars_in)
    }

    /// Takes dollars from `from` and gives euros to `to`, or does nothing.
    /// `from` signs all four arguments, so nobody can change them on the way.
    pub fn pay(
        e: Env,
        from: Address,
        to: Address,
        dollars_in: i128,
        min_euros_out: i128,
    ) -> Result<i128, Error> {
        from.require_auth();
        e.storage().instance().extend_ttl(29 * DAY, 30 * DAY);

        let config = Self::config(e.clone());
        let decimals: u32 = e.storage().instance().get(&Key::Decimals).unwrap();
        let Quote { euros_out, price, .. } = quote(&e, &config, decimals, dollars_in)?;
        if euros_out < min_euros_out {
            return Err(Error::BelowMinimum);
        }

        let desk = e.current_contract_address();
        let euro = TokenClient::new(&e, &config.euro);
        if euro.balance(&desk) < euros_out {
            return Err(Error::OutOfEuros);
        }
        TokenClient::new(&e, &config.dollar).transfer(&from, &desk, &dollars_in);
        euro.transfer(&desk, &to, &euros_out);

        Paid { from, to, dollars_in, euros_out, price }.publish(&e);
        Ok(euros_out)
    }

    /// The owner takes back their own stock.
    pub fn withdraw(e: Env, token: Address, to: Address, amount: i128) {
        Self::config(e.clone()).owner.require_auth();
        TokenClient::new(&e, &token).transfer(&e.current_contract_address(), &to, &amount);
    }

    pub fn config(e: Env) -> Config {
        e.storage().instance().get(&Key::Config).unwrap()
    }
}

fn quote(e: &Env, config: &Config, decimals: u32, dollars_in: i128) -> Result<Quote, Error> {
    if dollars_in <= 0 {
        return Err(Error::BadAmount);
    }
    let PriceData { price, timestamp } = OracleClient::new(e, &config.oracle)
        .lastprice(&Asset::Other(symbol_short!("EUR")))
        .ok_or(Error::NoPrice)?;
    if price <= 0 {
        return Err(Error::NoPrice);
    }
    if e.ledger().timestamp().saturating_sub(timestamp) > config.max_age {
        return Err(Error::StalePrice);
    }

    // dollars * 10^decimals * (1 - spread) / price, rounded down.
    let scaled = dollars_in
        .checked_mul(10i128.pow(decimals))
        .and_then(|x| x.checked_mul(BPS - i128::from(config.spread_bps)))
        .ok_or(Error::Overflow)?;
    let euros_out = scaled / price.checked_mul(BPS).ok_or(Error::Overflow)?;
    if euros_out == 0 {
        return Err(Error::BadAmount);
    }
    Ok(Quote { euros_out, price, decimals, timestamp })
}

#[cfg(test)]
mod test;
