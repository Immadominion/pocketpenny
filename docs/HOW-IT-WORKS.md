# How it works

What Pocketpenny does, and what keeps the money safe while it does it. Screen by screen: [FLOW.md](FLOW.md). Why each part is this way, and what was tried: [DECISIONS.md](DECISIONS.md).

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

## What can go wrong with usernames

- **Usernames change hands.** We keep the number an app has for a person, and on Telegram we ask again before anybody pays by username. The other apps do not let us ask, so there a username counts for 30 days after it was shown. If it passes to somebody else inside those days, a payment can still go to the one who had it before.
- **Anybody can open an account.** Each one needs a login of its own at another app, one address opens 30 a day at most, and it ends when the money for opening accounts does.
- **A name can be picked to look like somebody you know.** So a name somebody gave themselves takes no payments until you say who they are to you. Paid by username, you read the username back and not their name.

## Put your own online

One server that stays on, with a disk. The `Dockerfile` builds and starts it, and `/api/health` says whether it is up. Never run two copies. Add a volume, set `PENNYWISE_SEED`, `NEXT_PUBLIC_MONEY` and `NEXT_PUBLIC_SITE_URL`, and deploy. Then look at it from outside:

```bash
npm run check -- https://your-address
```

With real money, nothing of ours has to be put up first, so it opens with 15 XLM. Each person after that costs about 0.4 XLM, and 1.5 more is lent to whoever adds money. Everything but the euro market is the same as in practice. Paying somebody in euros is off until `NEXT_PUBLIC_EUROS=yes`, because that market costs about 18 XLM to put up.
