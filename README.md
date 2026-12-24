# Penny

Save one contact. Pay anyone from the chat you're already in.

You text Penny "send maya 20 for dinner". Penny says it back, you say yes, and Maya gets euros in her own chat, even if she uses a different app from yours.

It is for people who send money to friends and family in other countries, and already talk to them in a chat.

**Try it: https://textpenny.up.railway.app/try**

Built for Stellar Hacks: Full Orbit. That page is on test money. A payment made on the live site: [`27e615e1…44fd`](https://stellar.expert/explorer/testnet/tx/27e615e166cafc29ce79b4016aabcf43ea6d2b28cba950e5955d9e96ed8144fd), $20 from Leo, €18.69 to Maya.

## How to run

You need Node 22.18 or newer.

```bash
npm install && npm run dev
```

Then open http://localhost:5210/try. You are Leo on the left, Maya is on the right. Text "send maya 20 for dinner", say yes, and watch it land. No keys are needed. The first payment after a fresh start takes about a minute, because Penny is opening its test accounts.

The landing is at http://localhost:5210 and the app at http://localhost:5210/app.

```bash
npm test          # what Penny understands, limits, repeats, bad networks, restarts
npm run crowd     # two people paying at the same moment, with test money, while the site is running
npm run kill      # kills its own server in the middle of eight payments, then counts them on the ledger
```

There is a second way to build Penny, where people are real: they open an account with their own passkey and pay friends who are there too. `practice` does that on the test network, with play euros of its own:

```bash
NEXT_PUBLIC_PENNY_MONEY=practice npm run build
PENNY_DATA=/some/empty/folder npm start    # its log says where the first account is opened
npm run people                             # or let made-up phones do it: two people, with somebody trying to break in
```

`real` is the same on the real network, with a market instead of play euros. See "Real money" below.

`npm run kill` needs `npm run build` first, and your own Penny stopped. So does this one, where three friends pay each other in a pretend Telegram group, with test money and the server killed three times on the way:

```bash
node scripts/pretend-telegram.mjs group
```

And this one, where two people text Penny on a pretend iMessage, with SMS, forged texts, lost ones and late ones among them:

```bash
node scripts/pretend-sendblue.mjs
```

The first run fetches five font files from Fontshare, because their licence does not let us keep them here. Without a connection Penny still works, in your system's letters. `npm run fonts` tries again.

No environment variables are needed. They are all listed in `.env.example`. To put Penny on Telegram, set `TELEGRAM_BOT_TOKEN` and start it again.

To put her on iMessage you need an account with Sendblue, who carry iMessages for a server. Set the four `SENDBLUE_` variables, start her on an https address, and tell Sendblue where she is, once:

```bash
node scripts/imessage-webhook.mjs https://where-penny-lives
```

On their free plan only phones you added there can text her, so the site does not offer iMessage to visitors. The people you added open `/app?imessage` to put iMessage on the same account as the app.

## Put it online

It is online at https://textpenny.up.railway.app, on Railway.

Penny needs one server that stays on, with a disk. The `Dockerfile` builds and starts it. `railway.json` points Railway at it, with the health check (`/api/health`) and one copy. Add a volume, and Penny keeps everything on it. Set `NEXT_PUBLIC_SITE_URL` to the address before the build.

After each deploy, look at it from outside:

```bash
npm run check -- https://textpenny.up.railway.app
```

It checks that every page has its stylesheet, scripts, fonts and pictures, the safety headers, and what a chat shows when somebody sends the link. It changes nothing.

## What works

- **The two chats.** Leo texts, Penny says it back, Leo says yes, and euros land in Maya's chat. Every payment is a real transaction on Stellar's test network, with a receipt you can open.
- **Texting like a person.** "actually make it 30", "yes but only 10", "yh", "send dad and sam 10 each", "how much do i have left", "did maya get it". Changing a payment kills the old one. A yes buried in a longer text approves nothing.
- **The daily limit.** A plain yes covers $50 a day, and the network enforces it, not our server. Above it, Penny asks for Face ID.
- **No double payments.** Each approval carries a number made from the payment, and the network accepts it once.
- **A bad network.** Penny says it does not know, keeps looking, and only says the money stayed when it can no longer leave. A text that did not go stays on the screen until you send it again.
- **A restart.** Chats, accounts and payments on their way are in one file, `penny.db`. Stop the server at any moment, and the next one finishes the same payment, once. On the live site, the chat and the balance were still there after a restart.
- **The app.** The same account and the same Penny, as one screen.
- **One account, more than one chat.** A code from the app puts Telegram on that same account, as Leo or as Maya. It works once, for ten minutes, and Penny asks whether the account is yours before anything moves.
- **Paying friends in a group chat.** Add Penny to a Telegram group, reply to somebody with `/pay 10`, tap Yes, and they have $10 in their own account. Only the sender can approve. Balances and limits stay in the private chat. A friend who is not on Penny yet gets nothing until they open it, and then the sender is asked again.

Plain code reads the texts and decides, in `lib/brain`. No model is involved.

## Real money

The site above is a try-out. Built with `NEXT_PUBLIC_PENNY_MONEY=real`, Penny works with real people and real money:

- **Your passkey is the only owner of your account.** It never leaves your phone, and Penny has no copy. If you lose it, nobody can open the account again.
- **You pay friends who are here too.** They come in with an invitation from you, which works once.
- **Dollars turn into euros on an open market**, in the same transaction that delivers them. `contracts/market` refuses a rate more than 1% under the public one, and never keeps anything.
- **Money comes in from any wallet** through an address of your own, and goes out to any address with your face.
- **Up to $50 a day on a plain yes**, up to $200 at a time by face, from $0.50 up, 30 payments a day, 25 people.
- **Paying starts from dollars.** Euros you were paid can be kept or taken out, not sent on yet.
- **Euros need a fresh public price.** The feed we use is paid for until 27 January 2027. If nobody renews it, payments in euros stop and dollars go on.

**Where that stands on 24 December 2026:** accounts, invitations, paying, adding, taking out, signing in again and a stop in the middle of a payment all held on the test network (`npm run people`). The market trade was tried on a copy of the real network's state and in a dry run on the real network. **Nobody has moved real money with it yet**, and nobody outside has checked the contracts.

## What is not done, or is pretend for now

These are about the try-out.

- **It is test money.** Each visitor gets an account with $100 in test dollars. The euros come from a small stock we put there, and go back to it after each payment so the next person can use them.
- **Leo and Maya are made up, and so are their chat apps.** The Telegram bot, its group chats, and linking it to the app have only met a stand-in for Telegram (`scripts/pretend-telegram.mjs`), because it needs a token. iMessage has only met a stand-in too (`scripts/pretend-sendblue.mjs`), so Penny is not on iMessage yet. "Text Penny" opens the two chats until there is a bot.
- **Our server opens each demo account and keeps an owner key to it**, even after a visitor adds their own passkey. With real money it does not: there the passkey is the only owner from the start.
- Face ID has been tried with a stand-in key in the browser, not yet with a real face on a real phone.
- A demo account that nobody uses for a week is forgotten.
- Raising the limit above $50 works on the network but is not in the app.
- In a group, Penny pays one person at a time, in dollars, up to the daily limit.
- Splitting a bill, monthly payments, sending to a bank and "Keep it" are not built, in either.

How it was decided, what was tried, and the transactions: `DECISIONS.md`. The contracts are in `contracts/`, and the first experiments in `spike/`.

## What existed before the hackathon

- **The landing is adapted from Plinth**, a site by the same maker from July 2026: the bridge scene, road, vans, scroll, cursor, buttons, fonts, and the frames of the sections below. The words and pictures are new.
- That is about a fifth of the code here, all of it in the landing and the shared styles. The chats, the app, Telegram, iMessage, the payments, the desk contract and the account contract were written during the hackathon.
- The account is built on OpenZeppelin's `stellar-accounts`. The spending limit and the two key checkers are theirs, unchanged.
- The van model was generated with Tripo for Plinth. Here its badge and number plate are replaced.

## Credits

- Clash Display and Satoshi by Indian Type Foundry, under the [ITF Free Font License](https://www.fontshare.com/licenses/itf-ffl). The files are not in this repository: get them from Fontshare, which `npm run fonts` does.
- JetBrains Mono, under the SIL Open Font License. Icons from Phosphor, MIT. The hand cursor runs on Rive, MIT, and its drawing came with Plinth.
- Those licences, and OpenZeppelin's, are in `licenses/`.
- The coin, the closing picture and every face are generated. None of them is a real person.
- The iMessage and Telegram marks belong to Apple and Telegram, and only show which chat app someone uses.
