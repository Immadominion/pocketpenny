# Spike notes, 23 Dec 2026

**Answer.** Leo's money sits in a smart account. One call to a small contract, the desk, takes his dollars and gives Maya euros. That call only goes through if the account's on-chain $50 rule allows it, so the payment in euros is the payment that counts.

Testnet only. `state.json` is the main record of IDs and hashes. `state.fresh.json` is the second run, from new keys. Secrets are in `.env.local` only.

## Run it

Needs Node 22.18+, Rust 1.95 and `stellar` 30.1.0 (`brew install stellar-cli`).

```
npm install && npm run build && npm test
npm run all                  # the whole proof; skips what already exists
KEYSET=fresh2 npm run setup  # new keys, kept apart; give that maker euros, then run `all` the same way
npm run check                # read-only: looks up every hash and contract again
```

`all` spends $40 of Leo's $50, so it stops with a refusal if he has already paid that day. I ran it whole once, on the second key set. Afterwards I moved `return` behind `guard` and made each refusal check its exact error; those steps were rerun one by one, not as one chain.

New keys need 19 EURC. The script tries to buy them, but the seller is nearly empty. Move ours with `npm run withdraw -- <new maker address> 21`, or send EURC from Circle's faucet to the maker.

| Script | What it proves |
|---|---|
| `setup` | Makes keys, uploads and deploys the contracts, gives Leo $200 |
| `euros` | Buys Circle EURC and stocks the desk |
| `pay` | $20 leaves Leo and lands as euros in one transaction, on Penny's key alone |
| `limit` | Penny's key is refused past $50; Leo's passkey is not |
| `guard` | What a stolen Penny key can do |
| `compare` | The routes we did not pick |
| `return`, `withdraw` | Housekeeping: Maya hands euros back; the owner takes stock out |

## Transactions, first run

| What | Hash |
|---|---|
| $20 to 18.6926 EURC, Penny's key | `4d86473a3724d13af8ad82f0aab5d43009c17ba54e214ffb473ca2bdc7da7bb4` |
| Past $50, **failed**, 3221 SpendingLimitExceeded | `e2bc22f5f0f9a3cd422ff924d550e38d3d35aba2ce4d7f0cde833d752a6837f0` |
| The same $20 with Leo's passkey | `b01bc93b534af5dceaacf0a37538646d8eacd2617ae79ada7fd73496333e3f91` |
| Penny's key raises the limit, **failed**, 3002 UnvalidatedContext | `22bdeefe9a252050cb9b225a813ea387e12f2aba27d16f38eb8faf695dfb64f1` |
| Penny's key adds a signer, **failed**, 3002 | `e8824fceb6a9eb0b9a4b10581cd4ca4fe063351cda714c5f0962dcc02538f345` |
| Passkey raises the limit (put back after) | `d650d2cb02334ea0216548ce19fbdd6a613c13d849d4dde0086627cf5b452303` |
| Passkey switches Penny off, then on | `6454f397b15835985c08c26e22084e0cd8d0f16411cdb52a875c1b9dd54ea585`, `e175fbfd7014394c9cab60c561bc88826309b329a150d8f4260da3af9970e76c` |

`pay_tx` in `state.json` is the latest payment, a $1 one, not the $20 above. Ignore `0ccea281…` and `c592b149…`: they failed because my script listed the wrong storage, not because a rule stopped them. The scripts now check for the exact error.

## Contracts

| | ID (first run) | Wasm hash |
|---|---|---|
| Leo | `CBTD4Q24P2BN6FUNVO36LLKQWDTZRZ2OQVTSVUQSCLFYEVH52PFBTYUW` | `3cfe31fb84cdd5b5d5f8cf91cade1e6c659bafbeb4089128810c1a8db2731889` |
| Maya | `CD5OH6TWBDD3WH5IPCRCBF2DTDKBUYHGCJQHOBEFP25747TUIDFKVIP5` | same |
| Desk | `CDRQ2BNIHFLEF43Q7ZGNTSTXJT3XNLBM4U7NBMTQ7PAT4NVZROYFOSF6` | `e0242f1de42d6a812f41c5298b4a24fa068fc8c79b85bf0981715e33bd572534` |
| Spending limit | `CBOZKZDD5NA3YLYPOZ4GPYYJ6DZFFCEIRHGVXHJN5JYHH4QU7XVAURVE` | `f2e32c2a33aec4cdf832da0ca302c2e949ad5ecea6cd842118ae45a132d42c09` |
| Passkey verifier | `CCVCSUJRJNID64422UGY6XXUCDERPURHUD3SR3M4TEYKWEWTC4Q6VZ3C` | `8ca42b4e23892eb0c3dcea6e883fdbb9819b4b3a415fec94f0f7d618dcef9e3d` |
| ed25519 verifier | `CDUD2ADSHHHJQKGETYZLEQBZAD3ZZ5XS4CZ7YRKLXSCEQKOPGQHAT7OA` | `82d6b72f8989d59229d740e89f316f62669fd783ff35cf527da5e259b94aab7f` |

`npm run check` compares each deployed hash with the local build. All matched.

After the signing check was added, `pay`, `limit`, `guard` and `return` were run again on the network with the same results. `compare` was not: the other exchange refuses the $2 swap today (error 8).

The rules, signature checks and limit are OpenZeppelin `stellar-accounts` 0.8.0 (MIT). OpenZeppelin audits its own library release by release; the v0.8.0 report (20 Oct 2026) reviewed changes only. Our account wrapper and desk are **unaudited**. They have 17 passing unit tests.

## A stolen Penny key

**Can:** send whatever is left of the $50 to anyone, in dollars or euros, every rolling day until Leo switches it off. It can also use up the allowance and block Penny's own payments.

**Cannot:** pass $50, raise the limit, add a signer or rule, remove the limit, hand out an allowance, or move Leo's euros.

The window is rolling, 17,280 ledgers. That was 24 hours on 23 Dec. If ledgers get faster, the window gets shorter.

| Guard check | How it was run |
|---|---|
| Raise the limit; add a signer to the owner rule | **Dry run** under rules 0, 1 and 2. **Sent** under rule 0 only, both failed on the ledger |
| Add a rule; remove the limit; approve a spender; skip the limit by naming another rule (two ways); move Maya's euros; send more than is left | **Dry run only**, all refused |
| Send exactly what is left | **Dry run only**, allowed |
| Passkey sets $75, sets $50, switches Penny off, switches Penny on | **Sent**, all succeeded |
| Penny's $1 while off, and again once on | **Dry run only**: refused, then allowed |

A dry run is the network's own simulation with real signatures checked, but nothing is recorded. In `limit`, the refusal was both dry-run and sent. To record a refusal the script has to force a transaction that the dry run would stop.

## Rate, euros, cost

- **Rate:** Reflector's on-chain EUR/USD price less 0.2%, refused if older than 15 minutes. It read 1.0678, the same as Reflector on mainnet and the ECB that day. It treats 1 USDC as $1 and 1 EURC as €1. Leo's approval includes the least Maya may receive.
- **Euros:** ours. Circle EURC, bought with test dollars. The desk holds 23.03, one $20 payment at a time.
- **Fees:** paid by a sponsor account; Leo holds no XLM. A normal payment costs about 0.0054 XLM. The very first cost 2.87 and the first in the second run 0.086, probably from extending contract storage. A new account costs 0.035.
- **Time:** 1.6 to 6.8 seconds from sending to confirmed.

## Routes compared

| Route | Result |
|---|---|
| Classic account, path payment | Works: `cfab5f6bbe4409b4e6b0dd8896e74af83dbeb4448496a69a8db0bbabf0f6cd6d`, 0.00002 XLM. No daily limit: Penny's key then sent $60 more, `fc833f60f4573d7fdb8281ec492c0bd1cad8a197c77422d31c57cd35e7ba6c29`. Contracts cannot reach the order book |
| Soroswap | Pool too thin: $20 buys €0.04. Its swap also takes from and pays the same person |
| Another team's exchange, `CA657TOFFYC7TLZ5C3G6SBEGYJNQMX6MA6VCN2YTSMKN4UIQWZYKGTR5` | Works, $2 with Leo's passkey: `596c2e565eeba136926d583240932d37531fd2f5797102f6ce0b80499876fcaa`. Unknown source, can be paused, nearly empty |
| Classic account plus an allowance contract; Smart Account Kit 0.11.1 | Read about, not tried |

A mistake that cost stock: I offered 19 EURC at the fair price while someone was bidding 1.0957, and they bought it at once. A fair-price offer cannot sit on that order book today.

## Known gaps

- **Old prices.** The desk accepts a price up to 900 seconds old and the feed updates every 300. A jump bigger than the 0.2% spread inside that window lets someone buy at the old rate. The largest step in the 20 updates I read on the evening of 23 Dec was 0.0083%, but that is under two hours of prices. Nothing caps what one buyer takes, so the whole stock is exposed. Fixing it means a new desk with a shorter `max_age` and a cap.
- **Euros are scarce.** Anyone can buy the desk's stock at the fair rate, and each demo payment uses some up. The demo must recycle Maya's euros or a person must top it up from Circle's faucet.
- **No real phone yet.** The passkey is a P-256 key in Node making a full WebAuthn signature. Face ID in a browser is untested.
- **No recovery.** If Leo loses his passkey, nobody can change his account.
- **A new desk needs Leo's passkey,** because his account names the desk it trusts.
- **Testnet resets delete everything here.** None is left in 2026; the 2027 dates are not announced. Run `setup` again after one.
- **Not checked:** whether another machine builds the same wasm hashes.

## Worth carrying into the app

- `contracts/` as it is for test money, and from `lib.ts`: `checkBeforeSigning`, `prepare`, `send`, `helperSigner`.
- Say what a signature may cover, every time: the call, plus `within` for each call it makes in Leo's name. The dry run's answer comes from someone else's server, so `prepare` refuses to sign if it differs in any way. `signing.test.ts` tampers with a real approval to prove it. The passkey path needs the same check in the browser.
- The same distrust covers two more numbers from that server. An approval's end date needs two servers to agree on the current ledger (`approvalEnds`), and a fee above 5 XLM is not signed (`checkFee`).
- **A payment that seems lost may still land** until its approval ends, 12 ledgers or about a minute later. The app must not sign the same payment again before then. The scripts never retry, so this is not built.
- Rules to name when signing: `[2, 1]` for Penny's key, `[0, 0]` for the passkey.
- Quote first, show the euros, then pay with a minimum 0.5% below the quote.
- Show 3221 as "that's over today's $50, use Face ID", and read what is left from `get_spending_limit_data`.
- In the browser, ask for user verification and convert the signature to raw low-s form, as `passkeySigner` does.
- Leave behind `passkeySigner`'s stored key, `runRefused`, `compare` and `euros`.
