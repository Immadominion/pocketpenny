# Penny

Save one contact. Pay anyone from the chat you're already in.

You text Penny "send maya 20 for dinner". Penny says it back, you say yes, and Maya gets euros in her own chat, even if she uses a different app from yours.

Built for Stellar Hacks: Full Orbit. Test money only.

## Run it

You need Node 22.18 or newer.

```bash
npm install && npm run dev
```

Then open http://localhost:5210. The app is at http://localhost:5210/app. No keys are needed.

```bash
npm test
```

## What works

- The landing.
- The app: balance, people, recents, and one box you type into.
- The part that reads a message and decides: who, how much, is it under the daily limit, did you say yes. It is plain code with tests, in `lib/brain`. No model is involved in moving money.

## What is not done, or is pretend for now

- **The app does not touch the network yet.** The balance, the people, the recents and the euro rate in the app are sample data that resets when you reload.
- **Penny does not answer in any chat app yet.** "Text Penny" opens the app until there is a bot.
- Above the daily limit, Penny says no. The Face ID step is not in the app yet.
- Splitting a bill, monthly payments and sending to a bank are not built.

The payment itself works on Stellar's test network, outside the app for now: $20 leaves one account and euros land in another in one transaction, under a daily limit the network enforces. Transactions and contract addresses are in `DECISIONS.md`, the contracts are in `contracts/`, and the scripts are in `spike/`.

## What existed before the hackathon

- **The landing is adapted from Plinth**, an earlier site by the same maker: the bridge scene, road, vans, scroll, cursor and button styles. The words, the sections below the first screen, and everything in the app are new.
- The van model was generated with Tripo for Plinth. Here its badge and number plate are replaced.

## Credits

- Clash Display and Satoshi by Indian Type Foundry, under the ITF Free Font License. JetBrains Mono, under the SIL Open Font License.
- Icons from Phosphor, MIT.
- The coin, the closing picture and every face are generated. None of them is a real person.
- The iMessage and Telegram marks belong to Apple and Telegram, and only show which chat app someone uses.
