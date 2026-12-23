# Penny

Save one contact. Pay anyone from the chat you're already in.

You text Penny "send maya 20 for dinner". Penny says it back, you say yes, and Maya gets euros in her own chat, even if she uses a different app from yours.

Built for Stellar Hacks: Full Orbit. Test money only.

## Run it

You need Node 22.18 or newer.

```bash
npm install && npm run dev
```

Then open http://localhost:5210/try. You are Leo on the left, Maya is on the right. Text "send maya 20 for dinner", say yes, and watch it land. No keys are needed. The first payment after a fresh start takes about a minute, because Penny is opening its test accounts.

The landing is at http://localhost:5210 and the app at http://localhost:5210/app.

```bash
npm test          # what Penny understands, limits, repeats, bad networks
npm run crowd     # two people paying at the same moment, with test money, while the site is running
```

To put Penny on Telegram, set `TELEGRAM_BOT_TOKEN` (see `.env.example`) and start it again.

## What works

- **The two chats.** Leo texts, Penny says it back, Leo says yes, and euros land in Maya's chat. Every payment is a real transaction on Stellar's test network, with a receipt you can open.
- **Texting like a person.** "actually make it 30", "yes but only 10", "yh", "send dad and sam 10 each", "how much do i have left", "did maya get it". Changing a payment kills the old one. A yes buried in a longer text approves nothing.
- **The daily limit.** A plain yes covers $50 a day, and the network enforces it, not our server. Above it, Penny asks for Face ID.
- **No double payments.** Each approval carries a number made from the payment, and the network accepts it once.
- **A bad network.** Penny says it does not know, keeps looking, and only says the money stayed when it can no longer leave.
- **The app.** The same account and the same Penny, as one screen.

Plain code reads the texts and decides, in `lib/brain`. No model is involved.

## What is not done, or is pretend for now

- **It is test money.** Each visitor gets an account with $100 in test dollars. The euros come from a small stock we put there, and go back to it after each payment so the next person can use them.
- **Leo and Maya are made up, and so are their chat apps.** The Telegram bot is written and has only met a stand-in for Telegram (`scripts/pretend-telegram.mjs`), because it needs a token. Penny is not on iMessage. "Text Penny" opens the two chats until there is a bot.
- **Our server opens each demo account and keeps an owner key to it**, even after a visitor adds their own passkey. In a real product the passkey would be the only owner from the start.
- Face ID has been tried with a stand-in key in the browser, not yet with a real face on a real phone.
- The chats are kept in memory. Restart the server and they start again.
- Raising the limit above $50 works on the network but is not in the app.
- Splitting a bill, monthly payments, sending to a bank and "Keep it" are not built.

How it was decided, what was tried, and the transactions: `DECISIONS.md`. The contracts are in `contracts/`, and the first experiments in `spike/`.

## What existed before the hackathon

- **The landing is adapted from Plinth**, an earlier site by the same maker: the bridge scene, road, vans, scroll, cursor and button styles. The words, the sections below the first screen, and everything in the app are new.
- The van model was generated with Tripo for Plinth. Here its badge and number plate are replaced.

## Credits

- Clash Display and Satoshi by Indian Type Foundry, under the ITF Free Font License. JetBrains Mono, under the SIL Open Font License.
- Icons from Phosphor, MIT.
- The coin, the closing picture and every face are generated. None of them is a real person.
- The iMessage and Telegram marks belong to Apple and Telegram, and only show which chat app someone uses.
