//! The contracts that hold and guard people's money, which are not ours: OpenZeppelin's
//! `stellar-accounts`, put up on both networks by the Stellar Development Foundation.
//!
//! `wasm` has them byte for byte as they are on the network, so what is tested here is
//! what people's money is in. They can be built again from the source:
//!
//! | file             | from OpenZeppelin/stellar-contracts          | Rust   | Stellar CLI |
//! |------------------|----------------------------------------------|--------|-------------|
//! | account          | v0.8.0, multisig-account-example             | 1.91.1 | 28.1.0      |
//! | spending_limit   | v0.8.0, multisig-spending-limit-policy-example | 1.91.1 | 28.1.0    |
//! | passkey_verifier | v0.7.3, multisig-webauthn-verifier-example   | 1.91.1 | 27.0.0      |
//! | key_verifier     | v0.7.3, multisig-ed25519-verifier-example    | 1.91.1 | 27.0.0      |
//!
//!     stellar contract build --locked --optimize=true --package <name>
//!
//! An account starts with one rule: its passkey can do anything. Then its owner signs a
//! second one, and that is all we ever get:
//!
//! | id | applies to          | who can approve | limit          |
//! |----|---------------------|-----------------|----------------|
//! | 0  | anything            | owner (passkey) | none           |
//! | 1  | calls to the dollar | helper (ours)   | so much a day  |
//!
//! The account can take new code, and only its owner's passkey can give it that.
#[cfg(test)]
mod test;
