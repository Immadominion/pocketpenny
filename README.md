# Pennywise

Save one contact. Pay anyone from the chat you're already in.

You text Pennywise "send maya 20 for dinner". It says it back, you say yes, and Maya gets euros in her own chat, even if she uses a different app from yours.

It is for people who send money to friends and family in other countries, and already talk to them in a chat.

Built for Stellar Hacks: Full Orbit.

## How to run

You need Node 22.18 or newer.

```bash
npm install
npm run build
npm start
```

That is practice: real accounts and real transactions, on Stellar's test network, where money is free. No keys and no settings are needed. The first start takes about a minute, because it puts up its own contracts. Then the log prints a link that opens the first account:

```
pennywise: open, with 9982.4 XLM in the house
pennywise: the first account is opened at http://localhost:5210/app#from=...
```

Open it in Chrome or Safari, on a computer or phone that has Touch ID, Face ID or a passkey. Then invite a second person from the app.

To see all of it without a second person, two made-up phones do it, with somebody trying to break in:

```bash
npm run people    # about two minutes. Needs the build, and prints what held and what did not
npm test          # 316 tests: what it understands, limits, repeats, bad networks, restarts
```

The contracts have tests of their own (`cd contracts && cargo test`). The market contract also has some that run it against a copy of the real network (`cd contracts/market-fork && cargo test`).

Every setting is in `.env.example`. The first run fetches five font files from Fontshare, because their licence does not let us keep them here. Without a connection it still works, in your system's letters.

## How it works

- **Your passkey is the only owner of your account.** It is a smart account on Stellar. The key is made on your phone and never leaves it. If you lose it, nobody can open the account again.
- **A plain yes covers up to $50 a day.** Our server's key can move that much and no more. The network enforces it, not our server. You can lower it, down to nothing, with your face. Above it, you approve each payment with your face.
- **It says it back first.** Nothing moves until you say yes to exactly what it read back. A yes buried in a longer text approves nothing, and neither does a forward, an edit or a picture.
- **Dollars become euros inside the payment**, in one transaction or not at all. On the real network `contracts/market` trades them on an open market and refuses a rate more than 1% under the public one.
- **Never twice.** Each approval carries a number made from the payment, and the network accepts it once. Stop the server in the middle of a payment, and the next one finishes it, once.
- **You only pay people you know.** Friends come in with an invitation from you, which works once.
- **Money comes in** through an address of your own that any wallet can pay, and **goes out** to a wallet of yours, only with your face.
- **One account, in the app and in a chat.** A code from the app puts Telegram or iMessage on the same account.
- **Telegram groups.** Reply to somebody with `/pay 10`. Only the sender can approve, and balances stay in the private chat.

Texts are read by plain code in `lib/brain`. No model is involved. "actually make it 30", "yes but only 10", "send dad and sam 10 each" and "how much do i have left" all work.

| Folder | What is in it |
|---|---|
| `lib/brain` | Reads a text and decides. Knows nothing of networks, chats or pages |
| `lib/pay` | The only place that knows Stellar |
| `lib/accounts` | People, invitations, passkeys, and what each chat has said |
| `lib/chat`, `lib/telegram`, `lib/imessage` | The chat apps. What they share is in `lib/chat` |
| `app`, `components` | The pages |
| `contracts` | The account, its limit, the market, and the desk that practice uses instead |

Why each part is the way it is, and what was tried: `DECISIONS.md`.

## Real money

The same code, built with `NEXT_PUBLIC_MONEY=real`, runs on the real network. Everything but the euro market is the same as in practice.

**On 24 December 2026 nobody had moved real money with it.** The market trade was tried on a copy of the real network's state and in a dry run on the real network. Nobody outside has checked the contracts.

## What is not done

- The Telegram bot answers in the real Telegram. **Payments there, groups included, were only tested against a pretend Telegram.**
- **iMessage was only tested against a pretend Sendblue**, who would carry the texts.
- Passkeys were tested with keys made in code, not yet with a face on a phone.
- In practice, euros are a coin of our own, sold by a desk of our own, because almost nobody sells euros on the test network.
- Paying starts from dollars. Euros can be kept or taken out, not sent on.
- For the seconds it takes to carry money in, it is at an address whose key our server has.
- There is no way back into an account without its passkey.
- The public euro price it checks against is paid for until 27 January 2027. If nobody renews it, euros stop and dollars go on.
- Splitting a bill, monthly payments and sending to a bank are not built.

## Put it online

One server that stays on, with a disk. The `Dockerfile` builds and starts it, and `/api/health` says whether it is up. Never run two copies. Add a volume, set `PENNYWISE_SEED`, `NEXT_PUBLIC_MONEY` and `NEXT_PUBLIC_SITE_URL`, and deploy. Then look at it from outside:

```bash
npm run check -- https://your-address
```

## What existed before the hackathon

- **The landing is adapted from Plinth**, a site by the same maker from July 2026: the bridge scene, road, vans, scroll, cursor, buttons, fonts, and the frames of the sections below. The words and pictures are new.
- The chats, the app, Telegram, iMessage, the payments and the contracts were written during the hackathon.
- The account is built on OpenZeppelin's `stellar-accounts`. The spending limit and the two key checkers are theirs, unchanged.
- The van model was generated with Tripo for Plinth. Here its badge and number plate are replaced.

## Credits

- Clash Display and Satoshi by Indian Type Foundry, under the [ITF Free Font License](https://www.fontshare.com/licenses/itf-ffl). The files are not in this repository: `npm run fonts` gets them from Fontshare.
- JetBrains Mono, under the SIL Open Font License. Icons from Phosphor, MIT. The hand cursor runs on Rive, MIT, and its drawing came with Plinth.
- Those licences, and OpenZeppelin's, are in `licenses/`.
- The coin, the closing picture and every face are generated. None of them is a real person.
- The iMessage and Telegram marks belong to Apple and Telegram, and only show which chat app someone uses.
