<p align="center">
  <img src="docs/media/readme/hero.webp" alt="Pocketpenny. Got their @? Send them money." width="100%" />
</p>

<h1 align="center">Got their @? Send them money.</h1>

<p align="center">
  Pocketpenny pays people by their username.<br />
  They don't need an account first. They log in with that same name, and the money is theirs.
</p>

<p align="center">
  <a href="https://pennywiseapp.up.railway.app"><strong>Open Pocketpenny</strong></a>
  &nbsp;·&nbsp;
  <a href="#how-to-run"><strong>How to run</strong></a>
  &nbsp;·&nbsp;
  <a href="#see-it-on-the-ledger"><strong>See it on the ledger</strong></a>
  &nbsp;·&nbsp;
  <a href="#what-isnt-finished"><strong>What isn't finished</strong></a>
</p>

## You know their @, not their bank details

You split dinner with somebody from a group chat. You have their X, their Discord, their email. You don't have an account number, and asking for one is awkward.

<p align="center">
  <img src="docs/media/readme/send.webp" alt="The app: a username, an amount and what it is for, then the payment read back with a button to hold" width="100%" />
</p>

Type `@jamie` and 2,000 pennies, which is $20. Pocketpenny reads it back. Hold the button, and it's done.

## They've never used it? Fine

<p align="center">
  <img src="docs/media/readme/claim.webp" alt="What the other person sees: an envelope for @jamie, and the same envelope open with 2,000 pennies in it" width="100%" />
</p>

Jamie gets a link to an envelope. They log in with that same username, make a passkey with their face or finger, and the money lands.

Until then it never leaves **your own** account. Nobody holds it for you, us included. Changed your mind? Call it back. After 7 days it comes home by itself.

## And then it's their account too

<p align="center">
  <img src="docs/media/readme/keep.webp" alt="The app: savings with a goal, and the people you pay" width="100%" />
</p>

- **Ask and split.** Pick who was at dinner, and everybody is asked for their share.
- **A link of your own.** Anybody who opens it can pay you.
- **Every month.** The rent goes by itself, until you stop it.
- **Savings.** Goals, round-ups, a share of what comes in. It can earn interest, if you want that.
- **Say what it was for.** Hold a button and talk. It keeps the books.
- **From a chat, or a post.** "send maya $20 for dinner" on Telegram or iMessage. "@heypocketpenny tip @leo" on X.
- **One penny is enough.** Everything is counted in pennies, and 100 of them are a dollar.

## Who can move your money

| | What it takes |
|---|---|
| Look at it, and be paid | Your login: Google, X, Discord or GitHub |
| Send up to $50 a day | Your PIN |
| Send more, take it out, change a limit | Your passkey: your face or your finger |
| Us | Never more than your daily limit. The network keeps that limit, not our server |

## Try it

**With real money:** [open Pocketpenny](https://pennywiseapp.up.railway.app). Anybody can sign up, no invitation needed. You put money in as dollars (USDC) or XLM on Stellar. It is an early app that nobody outside has checked, so start with a dollar.

**With play money:** run it yourself, with one command.

## How to run

This is the app with play money, for looking around. You need Node 22.18 or newer. No keys, no settings, no account anywhere.

```bash
npm install && npm run demo
```

Open http://localhost:5210 in Chrome or Safari, on something with Touch ID, Face ID or a passkey. Then:

1. Log in with **any** email address. The six-number code is printed in the terminal.
2. Make a card, pick a PIN, and take the 2,000 practice pennies.
3. Send some to another email address, and open the link it gives you in another browser. That is the other person.

These are real accounts and real transactions, on Stellar's test network. The first start takes about a minute.

No passkey at hand, or nobody to pay? Made-up people do all of it, with somebody trying to break in:

```bash
npm run people    # about six minutes, and it prints what held
npm test          # 554 tests
```

## How it works

```mermaid
flowchart LR
  You["The web app, a chat<br/>or a post on X"] --> Brain["Reads the words<br/>lib/brain"]
  Brain --> Accounts["People, PINs, money that waits<br/>lib/accounts"]
  Accounts --> Pay["The only part that knows Stellar<br/>lib/pay"]
  Pay --> Yours["Your smart account<br/>owned by your passkey"]
  Yours --> Limit{"Under the daily limit?"}
  Limit -- yes --> Theirs["Their smart account"]
  Limit -- no --> Face["Your face or finger"] --> Theirs
```

Everybody gets a smart account on Stellar with their own passkey as its only owner. Our server's key may send from it up to a daily limit that the network itself enforces. That one rule is what lets a claim at 3 in the morning go through while the sender sleeps, and it is also the most a break-in at our end could take from an account in a day. Nobody needs XLM: Pocketpenny pays the fees.

More: [how each part works](docs/HOW-IT-WORKS.md) · [every screen](docs/FLOW.md) · [why it is built this way](docs/DECISIONS.md) · [how it looks](docs/ART.md)

## See it on the ledger

On the real network:

| What | Where |
|---|---|
| The first $2 came in, 26 December | [`77596431…313d`](https://stellar.expert/explorer/public/tx/77596431c252bafc72fd8cd42595ec8fae1507fe297ad3c34b6d06201bd9313d) |
| $1 of it put into savings with a passkey, 27 December | [`bfd01066…eaee`](https://stellar.expert/explorer/public/tx/bfd010665862522f9ae4c5cde7db7ef6499f9a1973bd349d5acc3da54ea6eaee) |
| The daily limit every account has, by OpenZeppelin | [`CDB2CVES…CY3UG`](https://stellar.expert/explorer/public/contract/CDB2CVES2QMAL73US4EEAM43B4V3MBEP4K6I2UM7XZ25O4GGQE5CY3UG) |
| The passkey checker, by OpenZeppelin | [`CB7HENHJ…Q5YR`](https://stellar.expert/explorer/public/contract/CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR) |

On the test network, between made-up people, from `npm run people`:

| What | Where |
|---|---|
| $5 waited for a username on X, and went to whoever showed it was theirs, on a pretend X | [`b6361900…798a`](https://stellar.expert/explorer/testnet/tx/b636190008e64786b4a85a2f68c5262f7e60cd17ddf20c662722be62952b798a) |
| "send ben 10 for dinner", then "yes". $10 leaves Ada, €9.33 reaches Ben | [`e3877346…dc95`](https://stellar.expert/explorer/testnet/tx/e3877346f8ae309e8be2c1d651d0cba1720ac67da20265ac94694b43a743dc95) |
| $8 more, over Ada's limit for the day, approved with her passkey | [`5b840364…07a4`](https://stellar.expert/explorer/testnet/tx/5b840364839b58e165dd5cdf8bd1294337abe24873daa05e72b5ba2f1b2007a4) |
| $3, with the server stopped in the middle. The next one finished it, once | [`9f2b0c2d…2d47`](https://stellar.expert/explorer/testnet/tx/9f2b0c2d6400464a78995f51b0df9b83a48ed742a3bf5ce5441ef2d16baa2d47) |
| A yes that would pass $50 in a day, refused by the network | [`e2bc22f5…37f0`](https://stellar.expert/explorer/testnet/tx/e2bc22f5f0f9a3cd422ff924d550e38d3d35aba2ce4d7f0cde833d752a6837f0) |
| Our own key tries to raise a limit. Refused | [`22bdeefe…64f1`](https://stellar.expert/explorer/testnet/tx/22bdeefe9a252050cb9b225a813ea387e12f2aba27d16f38eb8faf695dfb64f1) |
| The contract that trades dollars for euros in those payments | [`CC57G2OF…SS2F`](https://stellar.expert/explorer/testnet/contract/CC57G2OFVLG7QDIIREMR24YI54HEAEZ6AJEYMHI2MTCGJQTWW3Z3SS2F) |

## What isn't finished

- **Nobody has received real money from somebody else with it yet.** The first 10 pennies, sent by [a post on X](https://x.com/heypocketpenny/status/2137040374422278570), are waiting for somebody to come in.
- Real logins with Google and X work. Claiming with a username was only tested against pretend sign-in pages.
- WhatsApp, Instagram, TikTok, Snapchat, iMessage and Messenger names are shown, and cannot be paid yet.
- Bank transfer, card, Apple Pay and Google Pay say "Coming soon". Money comes in from a crypto wallet, and goes out to one.
- Passkeys were tried with Touch ID on a Mac, not yet with a face on a phone.
- Paying in Telegram and iMessage was only tested against pretend ones.
- Paying somebody in euros works on the test network, and is off with real money.
- Nobody outside has checked the contracts, and no lawyer has read the terms.

The whole list: [docs/STATUS.md](docs/STATUS.md).

## Licence

The code is under the [GNU AGPL, version 3](LICENSE). The name Pocketpenny, Penny herself, the drawings and the photos are not part of that. The people in the photos do not exist: they are AI-generated. [Who made what else](docs/CREDITS.md), and what existed before the hackathon: nothing you see.

Built for Stellar Hacks: Full Orbit, from 23 December 2026.

---

## For agents

Everything below is for a coding agent, or for somebody checking this with one.

**Facts**

| Key | Value |
|---|---|
| What | Web app that sends USDC on Stellar to a social username. The recipient claims by proving the username through OAuth or an emailed code |
| Live | https://pennywiseapp.up.railway.app (Stellar mainnet, open sign-up) |
| Stack | Next.js 15, React 19, TypeScript, Tailwind 3, SQLite through `node:sqlite`, Rust and Soroban contracts. One Node process, no queue, no other service |
| Needs | Node >= 22.18. Rust only for `contracts/` |
| Default mode | Testnet, no environment variables, port 5210, anybody may sign up |
| Mainnet mode | `NEXT_PUBLIC_MONEY=real` at build time |
| State | `pennywise.db` and `.pennywise-seed` in the repository folder, or in `PENNYWISE_DATA`. Delete both for a clean start |
| Every variable | [`.env.example`](.env.example). All are optional on testnet |

**Verify, in this order**

| Command | Takes | Expect |
|---|---|---|
| `npm install` | under a minute | no errors, 0 known vulnerabilities |
| `npm run typecheck` | seconds | no output |
| `npm test` | about a minute | 554 pass, 0 fail. No network needed |
| `npm run build` | 1 to 4 minutes | ends with the route table |
| `npm run people` | about 6 minutes | needs the build and a connection. Starts its own server on 5214, opens accounts on testnet, pays, claims, attacks. Ends with `All of it held` |
| `npm start`, then `npm run check -- http://localhost:5210` | seconds | ends with `All good` |
| `cd contracts && cargo test` | minutes, the first time | all pass |

**Where things are**

| Path | What is in it | Start reading at |
|---|---|---|
| `lib/brain` | Turns a text into a payment or a question. Pure, no I/O, no model | `brain.ts` |
| `lib/accounts` | Members, usernames, held money, PINs, savings, repeats, what a login may do | `members.ts`, `accounts.ts`, `gate.ts` |
| `lib/pay` | The only code that knows Stellar: opening accounts, signing, sending, never twice | `house.ts`, `send.ts`, `once.ts` |
| `lib/apps` | OAuth logins and email codes, which also prove a username | `signin.ts` |
| `lib/telegram`, `lib/imessage`, `lib/x` | The chat apps, and posts that pay. What chats share is in `lib/chat` | `bot.ts` in each |
| `app/api/account/route.ts` | The one endpoint the app talks to. Its messages are typed in `lib/app/types.ts` | |
| `app`, `components` | Pages and interface | `components/app/Home.tsx` |
| `contracts/market` | Ours: USDC to EURC inside a payment, with a price floor | `src/lib.rs` |
| `contracts/shared` | OpenZeppelin's smart account, spending limit and verifiers, unchanged, and our tests that attack them | |
| `contracts/desk`, `contracts/pool` | Testnet stand-ins for a euro market and for Blend | |

**What always holds**

1. A payment carries a number derived from its id, and the network accepts that number once. Restarting in the middle never pays twice: `lib/pay/once.ts`, `once.test.ts`.
2. The server's key can move at most the account's daily limit, enforced on the ledger by OpenZeppelin's spending limit policy. It cannot raise it.
3. Money set aside for a username stays in the sender's account until the claim. There is no pooled balance and no escrow.
4. A link proves nothing. A claim needs a proven username: `lib/accounts/usernames.ts`.
5. In the app and in chats, a payment is only sent after a yes to the exact text that was read back. A post on X is the order and the yes in one, and has a daily limit of its own.
6. `lib/pay/network.main.json`, the files in `contracts/wasm`, the salts in `lib/pay/network.ts` and the key labels passed to `keypair()` never change. Live accounts were opened with them, and the server refuses to start if they differ.

**Easy to trip over**

- Amounts are whole cents everywhere in the code, and one cent is one penny. In a chat or a post, "5" means 5 pennies and "$5" means 500.
- In practice, euros come from `contracts/desk`, and savings earn in `contracts/pool`. On mainnet they are Aquarius and Blend.
- "The house" is the account that pays every fee. "A door" is the address somebody's money comes in at. "Practice" is testnet.
- Run one server for each `pennywise.db`. A second one on the same file stops.

**If you change it**

- Run `npm run typecheck && npm test`, then `npm run build && npm run people`. The last one is the one that counts.
- Only `lib/pay` imports the Stellar SDK, and only `lib/keep.ts` opens the database. `lib/brain` stays pure: no model decides about money.
- What a login, a PIN or a passkey may do is one list, in `lib/accounts/gate.ts`. An action that is not on it takes the passkey.
- A new saved field is optional, so that what is already in somebody's file still opens.
- Tests sit beside what they test, and use made-up people from `lib/accounts/pretend.ts`.
- Words people read are short, the way you would say them to a friend. How it looks: [docs/ART.md](docs/ART.md).
