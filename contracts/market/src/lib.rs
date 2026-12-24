#![no_std]
//! Dollars in, euros out, on the open market, in one call.
//!
//! The money is here only while the call runs. It takes dollars from `from`,
//! trades them along the route it is given, and passes every euro it got to
//! `to`. It keeps nothing, has no owner, and cannot be changed.
//!
//! Nobody has to trust the route. Whatever it says, the call undoes itself when
//! `to` would get less than `from` agreed to, or less than Reflector's public
//! EUR/USD price allows, or when a single dollar would stay behind.
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    symbol_short,
    token::TokenClient,
    vec, Address, BytesN, Env, IntoVal, Symbol, Vec,
};

const BPS: i128 = 10_000;
const DAY: u32 = 17_280;

/// The one function of Aquarius' router we use. It takes the coins from `user` and gives them what came out.
/// Each step of the way names a pool's coins, which of their pools it is, and the coin that comes out.
#[contractclient(name = "VenueClient")]
pub trait Venue {
    fn swap_chained(
        e: Env,
        user: Address,
        swaps_chain: Vec<(Vec<Address>, BytesN<32>, Address)>,
        token_in: Address,
        in_amount: u128,
        out_min: u128,
    ) -> u128;
}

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
    pub dollar: Address,
    pub euro: Address,
    /// Where the trade happens.
    pub venue: Address,
    pub oracle: Address,
    /// How far under the public price a payment may land, in hundredths of a percent.
    pub max_below_bps: u32,
    /// Oldest public price that counts, in seconds.
    pub max_age: u64,
}

#[contracttype]
enum Key {
    Config,
    Decimals,
}

/// The numbers the desk on the test network shares with this one mean the same thing.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadConfig = 1,
    BadAmount = 2,
    NoPrice = 3,
    StalePrice = 4,
    /// Fewer euros than was agreed.
    BelowMinimum = 5,
    Overflow = 7,
    /// Enough euros for what was agreed, and still a bad deal next to the public price.
    BelowPublicPrice = 8,
    /// The route did not use up the dollars.
    DollarsLeft = 9,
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
}

#[contract]
pub struct Market;

#[contractimpl]
impl Market {
    pub fn __constructor(e: Env, config: Config) -> Result<(), Error> {
        let oracle = OracleClient::new(&e, &config.oracle);
        let decimals = oracle.decimals();
        let same_units = TokenClient::new(&e, &config.dollar).decimals()
            == TokenClient::new(&e, &config.euro).decimals();
        if !same_units
            || oracle.base() != Asset::Other(symbol_short!("USD"))
            || decimals > 18
            || i128::from(config.max_below_bps) >= BPS
            || config.max_age == 0
        {
            return Err(Error::BadConfig);
        }
        e.storage().instance().set(&Key::Config, &config);
        e.storage().instance().set(&Key::Decimals, &decimals);
        Ok(())
    }

    /// The fewest euros `dollars_in` may land as right now, whatever was agreed.
    pub fn floor(e: Env, dollars_in: i128) -> Result<i128, Error> {
        let decimals: u32 = e.storage().instance().get(&Key::Decimals).unwrap();
        floor(&e, &Self::config(e.clone()), decimals, dollars_in)
    }

    /// Takes dollars from `from` and gives the euros they buy to `to`, or does nothing.
    /// `from` signs all five arguments, so nobody can change them on the way.
    pub fn pay(
        e: Env,
        from: Address,
        to: Address,
        dollars_in: i128,
        min_euros_out: i128,
        route: Vec<(Vec<Address>, BytesN<32>, Address)>,
    ) -> Result<i128, Error> {
        from.require_auth();
        e.storage().instance().extend_ttl(29 * DAY, 30 * DAY);

        let config = Self::config(e.clone());
        let decimals: u32 = e.storage().instance().get(&Key::Decimals).unwrap();
        let public = floor(&e, &config, decimals, dollars_in)?;

        let me = e.current_contract_address();
        let (dollar, euro) =
            (TokenClient::new(&e, &config.dollar), TokenClient::new(&e, &config.euro));
        let (dollars_before, euros_before) = (dollar.balance(&me), euro.balance(&me));

        dollar.transfer(&from, &me, &dollars_in);
        // the venue may take these dollars from here, once, and nothing else
        e.authorize_as_current_contract(vec![
            &e,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: config.dollar.clone(),
                    fn_name: symbol_short!("transfer"),
                    args: (me.clone(), config.venue.clone(), dollars_in).into_val(&e),
                },
                sub_invocations: vec![&e],
            }),
        ]);
        VenueClient::new(&e, &config.venue).swap_chained(
            &me,
            &route,
            &config.dollar,
            &(dollars_in as u128),
            &1,
        );

        // counted here, not taken from what the venue says
        let euros_out = euro.balance(&me) - euros_before;
        if euros_out < min_euros_out {
            return Err(Error::BelowMinimum);
        }
        if euros_out < public {
            return Err(Error::BelowPublicPrice);
        }
        if dollar.balance(&me) > dollars_before {
            return Err(Error::DollarsLeft);
        }
        euro.transfer(&me, &to, &euros_out);

        Paid { from, to, dollars_in, euros_out }.publish(&e);
        Ok(euros_out)
    }

    pub fn config(e: Env) -> Config {
        e.storage().instance().get(&Key::Config).unwrap()
    }
}

fn floor(e: &Env, config: &Config, decimals: u32, dollars_in: i128) -> Result<i128, Error> {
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
    // dollars * 10^decimals * (1 - allowance) / price, rounded down.
    let scaled = dollars_in
        .checked_mul(10i128.pow(decimals))
        .and_then(|x| x.checked_mul(BPS - i128::from(config.max_below_bps)))
        .ok_or(Error::Overflow)?;
    let euros = scaled / price.checked_mul(BPS).ok_or(Error::Overflow)?;
    if euros == 0 {
        return Err(Error::BadAmount);
    }
    Ok(euros)
}

#[cfg(test)]
mod test;
