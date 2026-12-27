# What is done, and what is not

As of 27 December 2026. What was proven, with links to the ledger, is in the [README](../README.md#see-it-on-the-ledger). This is everything else.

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

## Real money

It is online with real money since 26 December 2026. That evening the first account was opened and the first $2 came in. On 27 December $1 of it went into savings, on Blend, and the first post on X was paid by [Penny's answer to it](https://x.com/heypocketpenny/status/2137040374422278570): 10 pennies wait there for somebody who has not come in yet. So nobody has received money from somebody else with it yet. The market trade was tried on a copy of the real network's state and in a dry run on the real network.
