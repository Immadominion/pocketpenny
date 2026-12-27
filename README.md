# Pocketpenny

If you know their @, you can pay them.

You pick @jamie, type 2,000 pennies, which is $20, say yes, and the money waits for Jamie. Jamie does not need an account first. They log in with that same username, make a passkey with their face, and the money is theirs.

It is a web app, for people who already have each other in a chat and never have each other's bank details.

Built for Stellar Hacks: Full Orbit.

## How to run

You need Node 22.18 or newer.

```bash
npm install && npm run demo
```

`demo` builds it and starts it. Later, `npm start` is enough.

That is practice: real accounts and real transactions, on Stellar's test network, where money is free. No keys and no settings are needed. The first start takes about a minute, because it puts up the desk that sells practice euros.

Open http://localhost:5210 in Chrome or Safari, on a computer or phone that has Touch ID, Face ID or a passkey. Press Open Pocketpenny, log in with an email address, make a card, pick a PIN, and take the practice money it offers. Any address will do.

Then send some to an email address, and open the link it gives you in another browser. On your own machine the six-number code for an email is printed in the terminal, so there is nothing to set up. Logging in with X, Discord, Google and the others is on once each has its two keys. `.env.example` says where they come from.

No Touch ID, Face ID or passkey at hand? Or no second person? Then made-up people do all of it for you, with somebody trying to break in:

```bash
npm run people    # about six minutes. Needs the build, and prints what held and what did not
npm test          # 552 tests: what it understands, limits, repeats, bad networks, restarts
```

The contracts have tests of their own (`cd contracts && cargo test`). The market contract also has some that run it against a copy of the real network (`cd contracts/market-fork && cargo test`).

The first run fetches five font files from Fontshare, because their licence does not let us keep them here. Without a connection it still works, in your system's letters.

## How it works

- **Money for somebody who is not here yet stays in the sender's own account.** It is set aside, so it cannot be spent twice, and nobody else holds it. The sender can call it back until it is claimed. After 7 days it comes back by itself.
- **A link opens nothing by itself.** Only whoever shows that the username is theirs can claim: on that app's own sign-in page, by a code to their email, or by writing to our bot on Telegram.
- **You log in with an account you have already, on any device.** Google, X, Discord, GitHub or a code by email. That opens your account, for looking and for being paid. Connect more than one, and each of them is a way in.
- **Your PIN sends money, up to your daily limit.** Six numbers, on any device you are logged in on. Wrong five times and it is off, for every device, until you show your passkey and pick another. We keep it scrambled with a secret of ours, and never write it anywhere else.
- **Your passkey owns the account.** It is a smart account on Stellar. The key is made on your phone or laptop and never leaves your own devices. It is asked for above the limit, to take money out, and to change your limit, your PIN or your logins. Up to five devices can have one of their own. Somebody who takes over your X sees your balance and moves nothing.
- **Every key lost is not everything lost.** Your PIN goes on working up to the limit. Lost that too? You say so, all your devices are told, and any of them can stop it. After 3 days logging in is enough to send up to your daily limit, and nothing above it. The network keeps that limit, so we could not do more for you if we wanted to.
- **A plain yes covers up to $50 a day, in dollars.** Our server's key can move that much and no more. A payment that arrives as euros always takes your face. The network enforces it, not our server. You can move the limit with your face. Above it, you approve each payment with your face.
- **It says it back first.** Nothing moves until you hold the button, or say yes, to exactly what it read back.
- **Never twice.** Each approval carries a number made from the payment, and the network accepts it once. Stop the server in the middle of a payment, and the next one finishes it, once.
- **Ask, and split.** Ask a friend for $30, or pick who was at dinner and everybody is asked for their share. You can only ask somebody who has already said who you are to them. Everybody else gets a link.
- **A link of your own.** Anybody who opens it, or points a camera at its code, can pay you. Somebody new makes an account on the way and pays right after. Such a page never vouches for a name: it says "That's what they call themselves."
- **Every week or every month.** $20 to Ada for the wifi, every month: it goes now and then by itself, inside the daily limit the network keeps, until you stop it. A payment that cannot go says why.
- **Savings.** Money you put away is out of what you can spend. Give it goals with a name and a target, and let it fill by itself: round up every payment, the same amount every week or month, or a share of whatever comes in. Until it earns, it never leaves your account: what is saved is a line in our file, not a place.
- **Savings that earn, if you want that.** One approval with your passkey lends them out in [Blend](https://blend.capital), a lending market on Stellar, to people who borrow dollars there and pay for it. The loan is in the name of your account, not ours, and only your key brings it back. The app shows what it pays today, says that this moves, and says that it is not insured. $500 per person at most for now.
- **Any coin that comes in gets used.** People pay in dollars here. If the network's own coin, XLM, lands in somebody's account, the app says so the next time they open it and what it is worth. One press swaps it on Stellar's open market, for what they were shown less 1% at the most, or nothing happens. Their dollars are there a few seconds later. A login alone cannot do it: the device has to have shown their key or their PIN before.
- **Pennies.** Everything is counted in them, with a sign of their own, and 100 of them are a dollar. A plain number is pennies everywhere: in the app, a chat, a post. "$2" and "0.02" are dollars. One is the least you can send. What enters and leaves Pocketpenny, and the limits, stay in dollars.
- **A usual tip.** "tip maya" needs no amount. It sends the one you picked, or the small one you send most, or 10 pennies.
- **It tells you when something comes**, if you want: a payment, somebody asking, a repeat that went or could not.
- **Say what it was for.** After a payment you can hold a button and talk. The words, the sound and a label hang on your side of the payment, and only you can see or hear them. Activity adds them up and gives you a file for your books.
- **Dollars become euros inside the payment**, in one transaction or not at all. On the real network `contracts/market` trades them on an open market and refuses a rate more than 1% under the public one.
- **The same account in a chat.** A code from the app puts Telegram or iMessage on it, and "send maya $20 for dinner" works there too. In a Telegram group, reply to somebody with `/tip`, or `/pay 10`.
- **A post that pays.** "@heypocketpenny tip @leo", or "send $5 to @leo", on X. The post is the order and the yes in one, so it is read far more strictly than a chat, it only counts from the X account its owner connected, and posts can send $20 a day until they pick another amount or turn it off. Penny answers under it, and never says there how much somebody has.

Texts are read by plain code in `lib/brain`. No model is involved. "actually make it 30", "yes but only 10", "send dad and sam 10 each" and "how much do i have left" all work.

| Folder | What is in it |
|---|---|
| `lib/brain` | Reads a text and decides. Knows nothing of networks, chats or pages |
| `lib/pay` | The only place that knows Stellar |
| `lib/accounts` | People, usernames, money that waits for one, passkeys, PINs, voice notes |
| `lib/apps` | Logging in with another app, which also shows that a username is yours |
| `lib/chat`, `lib/telegram`, `lib/imessage` | The chat apps. What they share is in `lib/chat` |
| `lib/x` | Posts that pay: reading them, answering them, and Penny's own account there |
| `app`, `components` | The pages |
| `contracts` | The euro market, and the desk and the lending pool that practice uses instead of the real ones, which are ours. `shared` has the account, its limit and its key checkers, which are not, and the tests that try to break them |

How the web app goes, screen by screen: `FLOW.md`. Why each part is the way it is, and what was tried: `DECISIONS.md`.

## Real money

The same code, built with `NEXT_PUBLIC_MONEY=real`, runs on the real network. Nothing of ours has to be put up first, so it opens with 13 XLM. Everything but the euro market is the same as in practice. Paying somebody in euros is off until `NEXT_PUBLIC_EUROS=yes`, because that market costs about 18 XLM to put up.

**It is online with real money since 26 December 2026.** That evening the first account was opened and [the first $2 came in](https://stellar.expert/explorer/public/tx/77596431c252bafc72fd8cd42595ec8fae1507fe297ad3c34b6d06201bd9313d). On 27 December [$1 of it went into savings](https://stellar.expert/explorer/public/tx/bfd010665862522f9ae4c5cde7db7ef6499f9a1973bd349d5acc3da54ea6eaee), on Blend, and the first post on X was paid by [Penny's answer to it](https://x.com/heypocketpenny/status/2137040374422278570): 10 pennies wait there for somebody who has not come in yet. So nobody has received money from somebody else with it yet. To look around, run the practice version above: the real one lets in who is invited, or who has money waiting. The market trade was tried on a copy of the real network's state and in a dry run on the real network. Nobody outside has checked the contracts.

## Check it on the network

On the real one:

| What | Where |
|---|---|
| The first $2 came in, 26 December | [`77596431…313d`](https://stellar.expert/explorer/public/tx/77596431c252bafc72fd8cd42595ec8fae1507fe297ad3c34b6d06201bd9313d) |
| $1 of it put into savings with a passkey, 27 December | [`bfd01066…eaee`](https://stellar.expert/explorer/public/tx/bfd010665862522f9ae4c5cde7db7ef6499f9a1973bd349d5acc3da54ea6eaee) |
| The daily limit every account has, by OpenZeppelin | [`CDB2CVES…CY3UG`](https://stellar.expert/explorer/public/contract/CDB2CVES2QMAL73US4EEAM43B4V3MBEP4K6I2UM7XZ25O4GGQE5CY3UG) |
| The passkey checker, by OpenZeppelin | [`CB7HENHJ…Q5YR`](https://stellar.expert/explorer/public/contract/CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR) |

On the test network, from one run of `npm run people` on 25 December. Everybody in it is made up:

| What | Where |
|---|---|
| $5 waited for a username on X, and went to whoever showed it was theirs, on a pretend X | [`b6361900…798a`](https://stellar.expert/explorer/testnet/tx/b636190008e64786b4a85a2f68c5262f7e60cd17ddf20c662722be62952b798a) |
| "send ben 10 for dinner", then "yes". $10 leaves Ada, €9.33 reaches Ben | [`e3877346…dc95`](https://stellar.expert/explorer/testnet/tx/e3877346f8ae309e8be2c1d651d0cba1720ac67da20265ac94694b43a743dc95) |
| $8 more, over Ada's limit for the day, approved with her passkey | [`5b840364…07a4`](https://stellar.expert/explorer/testnet/tx/5b840364839b58e165dd5cdf8bd1294337abe24873daa05e72b5ba2f1b2007a4) |
| $3, with the server stopped in the middle. The next one finished it, once | [`9f2b0c2d…2d47`](https://stellar.expert/explorer/testnet/tx/9f2b0c2d6400464a78995f51b0df9b83a48ed742a3bf5ce5441ef2d16baa2d47) |
| A yes that would pass $50 in a day, refused by the network. From the first prototype, 23 December | [`e2bc22f5…37f0`](https://stellar.expert/explorer/testnet/tx/e2bc22f5f0f9a3cd422ff924d550e38d3d35aba2ce4d7f0cde833d752a6837f0) |
| Our own key tries to raise a limit. Refused. Same prototype | [`22bdeefe…64f1`](https://stellar.expert/explorer/testnet/tx/22bdeefe9a252050cb9b225a813ea387e12f2aba27d16f38eb8faf695dfb64f1) |
| The contract that trades dollars for euros in those payments | [`CC57G2OF…SS2F`](https://stellar.expert/explorer/testnet/contract/CC57G2OFVLG7QDIIREMR24YI54HEAEZ6AJEYMHI2MTCGJQTWW3Z3SS2F) |

## What is not done

- **Claiming was only tested against pretend sign-in pages and a pretend mailbox**, for X, Discord, GitHub, Google and email. Logging in with the real Google, and connecting a real X, work. Twitch and Reddit are written and were only tested in code.
- **Usernames on WhatsApp, Instagram, TikTok, Snapchat, iMessage and Messenger are shown and cannot be paid yet.** Each needs a way for its people to show that a username is theirs.
- The Telegram bot answers in the real Telegram. **Claiming and paying there, groups included, were only tested against a pretend Telegram.**
- **iMessage is connected to the real Sendblue**, who carries the texts. Paying there was only tested against a pretend one.
- **Paying with a post works on the real X since 27 December**, for money that waits. Everything else about it was tested against a pretend X. She cannot see posts of people whose account is protected.
- **Notifications were never sent to a real phone.** What goes into them, and who gets them, is tested in code. An iPhone only allows them for a site that is on its home screen.
- **Bank transfer, card, Apple Pay and Google Pay are on the Add money page as "Coming soon", and nothing is behind them yet** but a button to be told. Each needs a company and a licensed partner. Today money comes in from a crypto wallet, and goes out to one.
- **Swapping a coin was tested with money on the test network**, and on the real one only its price was read. Mail about a coin that came in is written, and goes out once the app has an address of its own to send from. Until then the app and its notifications say it.
- **Earning was tested with money on the test network, against a pool of our own** that answers the way Blend does. On the real network one deposit was made. Taking it out again was only simulated. Somebody's dollars come back only as far as the pool has free ones: when nearly all of them are borrowed, they wait. The pool we use is the newer copy of the one that was audited.
- **Rounding up, saving every week and saving a share put money away by themselves. Making it earn does not**: that takes the key each time.
- **The PIN stops at our server.** The network knows the daily limit and not the PIN. Whoever breaks into our server gets past it, up to that limit for each person.
- Whoever has your login can turn your PIN off with five wrong tries. They cannot pay. You need your key to pick another.
- Passkeys work with Touch ID on a Mac, and were otherwise tested with keys made in code, not yet with a face on a phone. Voice notes were tested with a pretend microphone.
- In practice, euros are a coin of our own, sold by a desk of our own, because almost nobody sells euros on the test network.
- Paying starts from dollars. Euros can be kept or taken out, not sent on.
- For the seconds it takes to carry money in, it is at an address whose key our server has.
- **Without any passkey only the daily limit goes out**: with your PIN at once, without it 3 days after saying so. An account like that cannot get a new key. Its owner sends what is in it to a new account, a day at a time. Somebody who has your login, and whose warning you miss for those 3 days, could do the same.
- Telegram's own login is written and was only tested in code. Until it has its keys, Telegram shows that a username is yours, and does not log you in.
- The privacy page and the terms were written from what the code does. **No lawyer has read them.** Getting a copy of your data, or having it deleted, is done by hand.
- The public euro price it checks against is paid for until 27 January 2027. If nobody renews it, euros stop and dollars go on.

## What can go wrong with usernames

- **Usernames change hands.** We keep the number an app has for a person, and on Telegram we ask again before anybody pays by username. The other apps do not let us ask, so there a username counts for 30 days after it was shown. If it passes to somebody else inside those days, a payment can still go to the one who had it before.
- **Money that waits, or a pay-me link, lets somebody in without an invitation.** With real money those are the only ways in besides one, and a link lets in five at most. There can be 25 people in all.
- **A name can be picked to look like somebody you know.** So a name somebody gave themselves takes no payments until you say who they are to you. Paid by username, you read the username back and not their name.

## Put it online

One server that stays on, with a disk. The `Dockerfile` builds and starts it, and `/api/health` says whether it is up. Never run two copies. Add a volume, set `PENNYWISE_SEED`, `NEXT_PUBLIC_MONEY` and `NEXT_PUBLIC_SITE_URL`, and deploy. Then look at it from outside:

```bash
npm run check -- https://your-address
```

## What existed before the hackathon

- Nothing you see. The front page, the people on it, the web app, the chats, claiming, the payments and the contracts were made during the hackathon.
- The first versions of the front page, in this history until 25 December, had a bridge and a van adapted from Plinth, a site by the same maker from July 2026. They are gone.
- The account, the spending limit and the two key checkers are OpenZeppelin's, unchanged. The Stellar Development Foundation put them on the network for anybody to use, and we use those.

## Licence

The code is under the GNU AGPL, version 3: `LICENSE`. Use it, change it, run it, and share your changes the same way. The name Pocketpenny, Penny herself, the drawings and the photos are not part of that.

## Credits

- **The people in the photos do not exist.** They, the pigeon, the hand and the keys are AI-generated, then cut out by us. 
- The coins with arms and legs, everything they wear and the blue line are drawn in code, here. So are the ink drawings in the app, by a pen of our own in `scripts/ink.mjs`: `node scripts/ink.mjs` draws them again.
- The small 3D things on labels are from Microsoft's [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), MIT.
- The app marks are from [Simple Icons](https://simpleicons.org), CC0. The marks belong to their owners, and only show where a username is from. None of those companies has anything to do with Pocketpenny.
- Satoshi by Indian Type Foundry, under the [ITF Free Font License](https://www.fontshare.com/licenses/itf-ffl). Its files are not in this repository: `npm run fonts` gets them from Fontshare.
- Rubik and JetBrains Mono, under the SIL Open Font License. Icons from Phosphor, MIT. The wheel glides with [Lenis](https://github.com/darkroomengineering/lenis), MIT. The squares that a camera reads are worked out by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT.
- Those licences, and OpenZeppelin's, are in `licenses/`.
