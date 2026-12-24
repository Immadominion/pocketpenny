# Decisions

Everything here ran on Stellar's test network on 23 and 24 Dec 2026. Every hash below was read back from the network, not copied from a script's output.

## 1. The account: a smart account, not an ordinary one

**Decision.** Leo's money sits in a contract account built on OpenZeppelin's `stellar-accounts` 0.8.0. It is born with three rules and has no admin and no upgrade function.

| Rule | Covers | Who can approve | Limit |
|---|---|---|---|
| 0 | anything | Leo's passkey | none |
| 1 | calls to the dollar | Penny's key | $50 in any 24 hours |
| 2 | calls to the euro desk | Penny's key | the dollars it takes count under rule 1 |

**Why.** "Just say yes up to $50 a day, above that Face ID" has to hold even if our server is broken into. An ordinary Stellar account can share signing power but has no idea how much was spent. We tried it: after a $20 payment, Penny's key sent $60 more and nothing stopped it.

**What Penny's key was refused**, trying as a thief would: raising the limit, adding a signer, adding a rule, removing the limit, `approve`, passing the dollars under another rule, touching Maya's euros, going over the limit. Three of these were sent to the network and failed there: over the limit, raising it, and adding a signer. The rest were dry runs, where the network checks the signatures and rules but records nothing.

**What a stolen Penny key can still do:** send what is left of the day's $50, to anyone. Leo can switch Penny off with the passkey, and that takes effect in seconds.

## 2. Dollars to euros: our own small desk contract

**Decision.** One call, `pay(from, to, dollars_in, min_euros_out)`, takes dollars from Leo and gives euros to Maya, or does nothing. The rate is Reflector's public EUR/USD price less 0.2%. The euros are stock we put there.

| Route | Lands in euros in one transaction | Works from a smart account | Verdict |
|---|---|---|---|
| Path payment on the order book | yes | no, it needs an ordinary account | loses the limit |
| Soroswap | its pool held 7 euros, so $20 would buy €0.04 | no, its swap takes from and pays the same person | no euros there |
| Another team's exchange contract | yes, $2 landed as €1.87 | yes | unknown code we cannot rely on |
| **Our desk** | yes | yes | chosen |

**Said plainly:** the desk is ours, and so are its euros. On the test network almost nobody sells euros, so without our stock a payment has nowhere to land. On the main network this should be replaced by an open market.

## 3. The rate

Reflector gave 1.0678 dollars per euro. The European Central Bank published 1.0678 the same day. So $20 lands as €18.69.

The chats and the app ask the desk for its rate, so they show what will really land. The landing shows €18.69, the figure for 23 Dec.

## 4. Fees

A separate sponsor account pays every network fee. Leo and Maya never hold XLM.

## 5. Many visitors at once

**The problem.** If everyone were the same Leo, two $20 payments would use up the $50 day for everybody. And the desk's stock covers one $20 payment.

**Decision.** Everyone gets their own Leo. Euros are shared in turn.

- **An account per visitor**, with $100 and its own $50 a day. Test dollars are free: the server gets test coins and buys them. Three accounts are kept ready, so nobody waits for theirs. It opens when a visitor first says something, not when a page loads.
- **Euros go straight back.** The moment Maya's euros land they are returned to the desk. A payment that needs euros others are using waits its turn, and Penny says it has not left yet.
- **Five sender accounts**, because one can only have one transaction in the air at a time.
- **Caps:** 200 new accounts an hour in all. From one address, 10 an hour, 30 a day, and 20 chats that never opened an account. 40 texts a minute each. An address is kept only as a scrambled name. A home's whole block of long addresses counts as one.

**Tested on 23 Dec, with test money on the network:**

| | Landed | Middle | Slowest |
|---|---|---|---|
| Two people, $20 to Maya, same moment | 2 of 2 | | 35 s, from a cold start |
| Twenty people in 3 minutes, on a connection that was failing | 13 of 20 | 55 s | 138 s |
| The same twenty after making Penny more patient | 20 of 20 | 20 s | 62 s, the first one from a cold start |
| Twenty again on the final code, with a Telegram chat paying alongside | 20 of 20 | 46 s | 63 s |

The seven that did not go were told that their money never left, and it had not. All 25 payments from each of the last two runs were read back from the public ledger with the right amounts, and none was sent twice. Payments to Maya take longest in a crowd, because they wait for the euros in turn.

**What this costs.** It needs one server that stays on, with a disk. Two servers would trip over each other, so the second one is refused (section 9).

**Not chosen:** smaller amounts only (the story is $20 for dinner), one shared Leo with a reset (the limit is on the network and cannot be reset without the passkey), buying euros (about €14 were for sale on the whole test network on 23 Dec, and under a cent the day after).

## 6. Never twice

- **The number.** Every approval carries a number made from the payment's id, and an end about a minute away. The network accepts a number once. Sending the same payment again was refused: `Error(Auth, ExistingValue)`.
- **One signature.** Penny signs a payment once. If a server does not answer, the same signed copy is sent again, never a new one.
- **While it is moving**, asking for the same payment again gets "I won't send it twice."
- **When Penny says the money never left**, three things are true: the approval has run out, two separate servers have no record of it landing, and nothing on the ledger took money out of that account with this payment's number on it. The balance alone stopped being proof once friends could pay each other: money coming in can hide money going out.
- **The rate is checked before anything is signed**, so "the rate just moved" comes at once and nobody has an approval to misuse. If the network turns a payment down after that, Penny waits out the minute before saying so.

**Across a restart.** The same three steps are written to disk before each can matter:

1. the signed approval, before any server sees it;
2. the finished transaction, before it is sent;
3. how it ended, before the chat says so.

A new server that finds a payment without an ending looks for it on the network first, then goes on with the same signed copy. It never signs again. If nothing was signed when the old server stopped, a yes less than five minutes old still goes. An older one gets "I was away for a bit", and Penny asks again.

**Tested** by `npm run kill`, which kills its own server with no warning, starts it again, and compares Penny's words with the ledger. On 24 Dec, 18 kills from 0.05 to 6 seconds after the yes: 7 before anything was signed, 9 while it was being sent, 2 just after it ended. All 18 landed, once, and every account held exactly the right amount. The gap between signing and sending is too short to hit from outside. The tests stop a pretend server there and at every other step, and each safeguard has a test that fails without it.

**A text that did not go** stays on the screen with "Try again". It carries a number, so a text that did arrive is not said twice, and the payment that was on the screen, so a late yes cannot approve a newer one.

## 7. Understanding texts

Plain code, no model. It was built from messy messages, and those are the tests. A yes has to be the whole message, spelled as a yes, and typed while that payment was on the screen. Spelling slips can stop a payment but never send one. Names have to match someone Leo knows, or Penny asks. The note Maya sees is one short line with no links, so nobody can hide a message in it.

## 8. Telegram and iMessage

The bot is written and tested against a stand-in, `scripts/pretend-telegram.mjs`. It has not met Telegram itself, because that needs a token.

- **It runs inside the same server** and asks Telegram for new texts, so it needs no public address and works from a laptop. Only one server may use a token at a time.
- **Every private chat starts as its own Leo**, with its own $100. The people to pay are the same made-up ones.
- **What can approve:** Yes, tapped under the read-back it belongs to, or a yes typed after that read-back was in the chat. A forward, an edit, a picture, an inline bot, anything said in a group, a text more than five minutes old, or a tap Telegram calls too old cannot.
- **No Face ID there yet.** Over the limit, Penny says how much is left today and asks for a smaller amount. A face needs a page of ours on an https address. A linked chat gets a button to the app once the site has one.

**One account, more than one chat.** The app shows a code. Texted to Penny on Telegram, it puts that chat on the app's account, as Leo or as Maya.

- **The code** works once, for ten minutes, and a new one replaces it. There are about 400 billion. A Telegram account gets five wrong tries an hour.
- **Penny asks first.** Anybody can send somebody else a link with a code in it, and that would put them on a stranger's account. So Penny says what the code does and waits for the "It's mine" button. Typing never links. A typed yes is only to the last thing Penny asked, so if that was about a code, an older payment is read back again first.
- **Money shows in both places. Words stay where they were said.** A yes in one place cannot approve what was only read back in the other.
- **A chat linked as Maya can only receive.**

Through the stand-in, on the test network: [$10 to Maya](https://stellar.expert/explorer/testnet/tx/c547e7af5499dd8b385740b398b3ccddb826e3615df69f1c3c423c5adf016805) and [$5 to Dad](https://stellar.expert/explorer/testnet/tx/56ec62ca9a08c4733b0d7184ab8f6d9454bb1eee6a403c93ac6cba7e9ecf0dce). Linked: [Leo in the app, Maya on Telegram, $20](https://stellar.expert/explorer/testnet/tx/35424668cf79f10611e4197499ad8a6d09cce90f17ae976280ed73a3b07f766c) and [$5 to Dad from Telegram, on the app's account](https://stellar.expert/explorer/testnet/tx/44cf9908d032638d55662a70678ba8651cfa364de5d7d358de703bae26cc010e).

### In a group

Friends add Penny to the chat they already have. Somebody replies to Ada with `/pay 10`, Penny says it back, they tap Yes, and Ada has $10 in her own Penny account. These are the first payments between real people.

**What Penny hears.** Telegram's privacy mode stays on, so she is sent commands, replies to her own messages, and nothing else people say. Telegram's documents do not list "@penny send ada 10" among the things that get through, so the way in is one command, `/pay`.

**Who gets the money.** Always an account that Telegram names, never one guessed from words.

- Reply to somebody with `/pay 10`, or type @ and pick them.
- A @username counts only if that person has opened Penny, has that @username right now, and is in the group. If Telegram will not say, Penny asks for a reply instead.
- A name alone counts only for somebody this sender has paid before, spelled the same, and only while nobody else Penny knows there has that name. Otherwise she asks which one.
- Any other word that could be a name is asked about, never passed over. Reply to Ben with `/pay kim 10` and Penny asks which Kim.
- The read-back shows the @username, or the full name with a link to the profile. So a member who takes a friend's name is still not the friend.

**Who can say yes.** The sender, by tapping Yes or by typing it as a reply to that read-back. Anybody else's tap gets a notice only they see. A read-back is good for ten minutes, and a new one from the same sender replaces it. As soon as the sender asks for a change, the old read-back is over, even if Penny did not follow the change. At the yes, Penny looks again: is the friend still in the group, is it still the same account, is there still enough.

**Somebody who is not on Penny yet.** Nothing is sent, and nothing waits for a yes. The group gets a button that opens the private chat. Once they are in, Penny reads the payment back for the first time, and the sender has to say yes to that. A yes given before does nothing. One person can have three of these open in a group.

**What stays private.** Balances, limits, history, "that's more than you have" and why a friend cannot be paid go to the private chat. The group sees "Answered in our chat." There is no receipt button in the group or on the friend's side, because a receipt leads to both accounts and what is in them. The sender has it, in their own chat.

**Not chosen: Telegram's messages that only one person sees.** A bot that is not an admin can send one only within 15 seconds of what somebody did, and Telegram does not promise it arrives or stays. The private chat does both.

**Kept small.**

- One line when added, one for the read-back, and that same message is changed for the result. At most 14 new messages a minute in a group, under Telegram's limit of 20. Eight texts and twenty taps a minute from one person. A text over 300 characters is never a payment, and never a yes.
- One person at a time, in dollars, up to the plain daily limit. Face ID does not work from a group.
- Penny writes down only what is still open in a group. From private chats she keeps the first and last name and the @username, to match them.
- When a group gets a new id, its read-backs are void. Payments already on their way are finished and told in the new one.

**Tested** with a stand-in for Telegram that keeps its privacy rule, not with Telegram itself. We broke 63 of the rules in the code, one at a time, and a test caught each one. Two reviews that tried to attack it found 15 things to fix. Each has a test now.

Then three friends made seven payments with real test money, and the server was killed after three of the yeses. Each payment landed once, and all three balances matched the ledger at the end.

- [$10 for lunch](https://stellar.expert/explorer/testnet/tx/6c5a8851dd95d03fa662faf2a9b39be21877231186c19e773da593769eb67995), after a stranger tapped Yes and a third friend typed it. Neither did anything.
- [$3 back](https://stellar.expert/explorer/testnet/tx/be980c883aa11b80386f19e6ae584baa2ccc8dea6ec193ed7800bc69ab36d219), killed after 60 ms. [$4 for coffee](https://stellar.expert/explorer/testnet/tx/6ee7b45e5afd945bcfc144c084cbd077769aeb1d912277a696d4b847ff4d1fb6), killed after 2.6 seconds.
- [$5 to somebody who had just joined Penny](https://stellar.expert/explorer/testnet/tx/3cf8296c8c786d0fded04602c34e66762fa14b8b4b4801b1cdbe264964291fa9). The yes typed before they joined did nothing.
- [$2](https://stellar.expert/explorer/testnet/tx/f20740191771741e1351a33d79d42fe97844dccd4d70d82ecae1b902b8830272) and [$6](https://stellar.expert/explorer/testnet/tx/98c50442d30c37784f1caae1f296e06a6d7deedd6fd2c73ffc226a2f4736c71b), said yes to at the same moment.
- [$1](https://stellar.expert/explorer/testnet/tx/93d90c4d733f0cad1aa84f471ffeb49c4b01813687cbd4feb96f6f3186b67b27), after the group got a new id, killed after 1.2 seconds. The yes from before the move did nothing.

### On iMessage

Written and tested against a stand-in, `scripts/pretend-sendblue.mjs`. It has not met Sendblue or a real iPhone.

**The same Penny.** What a private chat is lives in one place, `lib/chat/chats.ts`, for Telegram and iMessage both. Each app adds only what is different about it. Each phone starts as its own Leo with $100, or joins an app account with a code.

**A yes is typed, so it has to be to the right question.** Telegram numbers its messages. Texts have only their times. A typed yes approves a payment only when all of this is true:

- It came as an iMessage.
- It came after the newest read-back in that chat, by the phone's clock and by ours.
- Sendblue says that read-back went out. If it was lost, or Sendblue does not answer, Penny asks again.
- Sendblue's list shows nothing they sent in between that has not reached us. So "make it 10" and then "yes" cannot pay the old amount because the first text was late.
- Nothing older from Penny is still on its way. It would land under the read-back, and the yes be to that.
- If they used iMessage's reply, it points at that read-back. That also proves it arrived.

If Sendblue never lets an account ask those things, the clocks alone decide. If it did before and now says no, that is a no.

**SMS does nothing.** An SMS can be sent in anybody's name. So Penny opens no account for one, takes no code from one, and approves nothing. She answers once a minute at most: "SMS can be faked, so I only act on iMessage. Turn it on and send that again." She keeps nothing of it, not even the number, and it takes no place in the real person's chat. At most 20 people a minute get that answer, because it goes to whatever number the sender made up. The same for RCS, and for a text that does not say what it is.

**A code** needs its own words. After "Is it yours?" the answer is "it's mine". A plain yes gets asked for those words, so nobody lands on a stranger's account out of habit. So does "it's mine?", or those words with a symbol after them: a question is not an answer.

**Phone numbers.**

- A chat is filed under a keyed hash of the number, made with Penny's own secret. The same number always gives the same name, and the name does not give the number back.
- The number itself is kept once, encrypted with a key from that secret, and opened only for the request that sends an answer. It goes when its account goes: after a week of nobody using it.
- What a text said is dropped from the journal once it has been dealt with. The chat itself is kept like every other chat, without the number.
- Errors and logs hold a status and Sendblue's own fixed word, never what they wrote out. The app calls the chat "iMessage", not by its number.
- Whoever has both `penny.db` and the secret can open the numbers. And Sendblue sees every number and every text, because they carry them.

**The way in** is an address that ends in 43 characters made from the webhook secret, and the secret itself in a header. Both are compared in constant time. Anything wrong gets the same 404 as when Penny is not on iMessage at all. She never answers 410, because Sendblue then forgets the address. Without a secret of at least 24 characters she does not start there.

**Sent is not arrived.** Sendblue takes a text first and sends it later.

- An answer, a read-back or news of a payment that they did not take is owed, and tried again until they do. A remark about a code, or about having been away, is tried for a few seconds and let go.
- One they took is looked up after 15 seconds, one minute and five minutes. If it was lost, it goes once more, but only while it is still the newest one in the chat. An old question on top of a newer one would get the wrong yes. News of a payment goes again either way.
- Texts cannot be changed afterwards. So Penny does not text "Sending". She texts "Sent" when the money has landed, with the receipt.
- A receipt is an address of ours, `/receipt/...`, that goes on to the public ledger.

**A text twice, late, or during a restart.** Each one is written down before Sendblue hears that we have it, under its own number, so the second time is nothing new. After a restart Penny finishes what was written down, and asks Sendblue for the last hour, because they stop trying after a few minutes. If they are away too, she goes on asking for a quarter of an hour. Older than five minutes, she asks to hear it again.

**What cannot be told apart.** A forwarded iMessage looks typed. So a yes that somebody forwards to Penny, themselves, is a yes.

**Words Sendblue keeps for itself.** Their documents say that a text like "stop", "cancel" or "end" makes them block us from answering until that person texts "start". Penny takes those as a no as well, but she cannot say so. If a payment was already on its way, it lands, and she tells them once they are back. "No" and "not now" are fine.

**Not on the site.** Only phones added at Sendblue get through, so visitors are sent to Telegram or the two chats. The number is shown at `/app?imessage` alone, an address to hand to the people who were added. It is unlisted, not secret.

**Not known until it meets the real one:** whether numbers outside the US work on the free plan, how soon Sendblue says that a text has arrived, whether two texts can arrive in the other order, and whether an SMS "stop" in somebody's name also silences their iMessages.

**Tested on 24 Dec** with that stand-in and test money:

- `node scripts/pretend-sendblue.mjs` plays two people through SMS, forged texts, a group, a text twice, late texts, a bad day at Sendblue, a "stop" in the middle of a payment, and linking with the app. Nothing was paid twice, and all three accounts matched the public ledger. No phone number was in what she printed or in her file.
- The server was killed 0.06 seconds after a yes ([`7ec0de73…b1d6`](https://stellar.expert/explorer/testnet/tx/7ec0de738654cac3ddbb8f2dc0e5f4054dd4a1bae92d388afa69b7f1f632b1d6)) and 2.6 seconds after one ([`4389c764…97c4`](https://stellar.expert/explorer/testnet/tx/4389c764abd279654ad976124b8ec995f57a531064c60b3d39593c6ae01e97c4)). Each was paid once, and told once.
- "Make it 2" was sent while she was away and she was never told of it. She found it, and paid $2, not $1 ([`662e509c…dc62`](https://stellar.expert/explorer/testnet/tx/662e509c1a02a2aa50baf5383d097a6e6a7b6e2c195112b9384fbb2eed26dc62)).
- After "stop", Ben heard how his payment ended once he texted "start" ([`77a9982d…64b7`](https://stellar.expert/explorer/testnet/tx/77a9982dab3c438a5bbdb4ad42647df9e02e94164e81d4ccfdf39cfd24d764b7)).
- We broke 98 of the rules in the code, one at a time, and a test caught each one. Reviews that tried to attack it found ten things to fix, none of which paid twice or gave away a number. Each has a test now.

## 9. One file, one server

**Decision.** Chats, accounts, caps, codes and payments on their way are in one SQLite file, `penny.db`, using what Node already has. The secret sits beside it. Both are readable only by the server's own user.

- **The file stays locked** while a server runs. A second one waits ten seconds, says so, and stops.
- **On Railway** a service with a volume is stopped before the next version starts, so a deploy means a few seconds away. Payments go on after it.
- **The health check** says the file is open and the chats are back. It does not check the test network, because a restart would not fix that.

**Not chosen:** a separate database. It would be one more thing to pay for and to keep up, and only one server may send anyway.

**Tested here:** a fresh clone, a production build, their port, volume and address headers, a second copy, and a polite stop.

**On Railway:** online since 24 December, at https://textpenny.up.railway.app. A $20 payment landed, and after a restart the chat and the balance were still there.

**A Dockerfile, not Railway's own builder.** Railway's builder works in `/app`, and our pages are in a folder called `app` too. Built there, the main stylesheet was missing and all three pages were half unstyled, though each still answered 200. Built in `/srv/penny`, the same code is fine. That the two names clash is a guess from the fix working: it was not traced inside Next. A folder that is only called `app`, somewhere else, builds fine.

**A check from outside.** `npm run check` looks for the stylesheet that has the letters and the page colour in it, on every page. It was tried on a copy with that file missing, and on one whose pages did not link it. It fails on both.

## 10. Light on a slow line

**Decision.** Words and buttons first. The bridge next, without waiting for the van. The van and the hand cursor last.

| On a slow phone line (1.6 megabits a second) | Before | Now |
|---|---|---|
| Words and buttons | 1 second | 1 second |
| The bridge | 22 seconds | 5 seconds |
| The van | 22 seconds | 18 seconds |
| The hand cursor, on a phone | 1 MB, never shown | not fetched |

- The van's badge has its own small picture, 19 KB. It used to load the 0.5 MB coin.
- The hand is fetched after the page has loaded, and only with a mouse. Until it is here, the normal pointer stays.
- On a slow line the words no longer disappear and come in again once the code arrives.
- Heavy files keep in the browser for a week, so a new version of one needs a new name.

Measured once each, on this machine, through a server that slows everything down. Not on a real phone.

## 11. What may be public

**The fonts may not.** Clash Display and Satoshi are under the ITF Free Font License, version 2.0. Section 1 lets us serve them on our own site. Section 2 forbids passing the files on through "another font website, font library, marketplace, repository", and anyone else has to get their own copy from Fontshare. So `npm run fonts` fetches the five we use, and checks that each is the exact file. The look is the same, because the files are the same.

**A deploy without them stops**, so the live site never changes its letters. On your own machine Penny goes on in the system's letters.

**They are still in this repository's history**, so this one must not be made public as it is. `scripts/public-copy.sh` makes a copy without them in any commit.

JetBrains Mono allows it, and its licence is in `licenses/`.

## 12. Real people and real money

Everything above is the test site: made-up friends, free money, and a server that holds an owner key to every account. That is fine for trying and wrong for money. So there is a second way to build Penny.

**One copy, one kind of money.** `NEXT_PUBLIC_PENNY_MONEY` is `test`, `practice` or `real`, and is fixed when the site is built. Practice is real people on the test network. Each copy has its own secret, its own file and its own address. A file remembers which money it is for, and Penny refuses to start on another copy's file.

**The passkey is the only owner.** The account is opened with the person's own passkey as rule 0, and nobody else ever had it. Penny's key keeps the two small rules: up to $50 in 24 hours, to pay or to change into euros. They use that passkey twice on the way in: once to make it and once to show that it works, so nobody can be sent money they cannot reach. The address of an account grows from the passkey, so if we lose our list, whoever has the passkey still finds their account. Tried: with the file gone, a sign-in found the account and its balance on the ledger.

**No way back in without the passkey.** Phones back passkeys up to the owner's Apple or Google account, but there is no reset. Penny says so before the account is opened. A second passkey or a friend who can vouch is the next thing to build.

**You can only pay people you know here.** Somebody new needs an invitation from a friend. It works once, for a week, and each of the two picks what to call the other. A name is refused when Penny would misread it ("Will", "Penny"), when it is too close to another friend's, or when it only looks different to a computer: letters of two alphabets, invisible letters, a Turkish ı for an i. The name somebody gives themselves is never filled in for the other. The invitation is behind the # of the link, so it is in no server's list of addresses. There is no search and no list of members, so nobody can be paid by mistake because their name looked like another. Anybody who gets hold of a link before the friend does could take it, so the one who sent it is told who came in and what they call themselves.

**Euros can be kept or taken out, not sent on.** Paying a friend starts from dollars. Somebody who only has euros is told so. Paying from euros is not built.

**The euros come from the open market.** The desk was ours and pretend. `contracts/market` takes the dollars, trades them on Aquarius, and passes the euros on, all in one transaction or not at all. It keeps nothing, has no owner and cannot be changed. It refuses a trade that would give less than 99% of the public rate, or less than Penny promised. Which pools to use comes from Aquarius's own route finder. A bad route can only fail. It cannot take money.

| Tried on 24 Dec against a copy of the real network's state | Euros |
|---|---|
| $5 | €4.69 |
| $20 | €18.76 |
| $100 | €93.73 |
| $1,000 | €936.66 |

The public rate that day gave €18.71 for $20. A dry run on the real network itself gave €18.76. A dry run signs and sends nothing.

**Money comes in through a door.** Most wallets and exchanges cannot pay a smart account directly, so each person gets an ordinary address that anyone can pay. What comes in is carried to their account, all of it, and nowhere else. **For those seconds the money is at an address whose key our server has.** That is the one place where Penny holds anything. Nobody has such an address before their passkey has worked.

**Money goes out only by face.** To an ordinary address the person types, read back first. Never by a plain yes, never to a contract or a coin's issuer, where it would be lost.

**Limits while this is new.** At most $200 to one person at a time, 25 people (`PENNY_MOST_PEOPLE`), and nobody without an invitation. One person brings in five at most, except whoever opened this Penny. The daily limit goes down with a tap and up only with the passkey.

**Limits because we pay the fees.** The least is $0.50, 30 payments go out per person per day, and after money has been carried in from a door 20 times in a day, the next waits for an hour. Without them one member could send cents in circles until nobody's payment has a fee left.

**What Penny pays.** One account, the house, puts up her contracts and pays every fee. Until it is filled she says "I'm not open yet", and the server's log says how much is missing and where to send it. She checks what is left before every account she opens. When it runs low, payments go on and new accounts wait.

| | XLM, from dry runs on the real network |
|---|---|
| Putting up the contracts, once | about 115. 20 of it is set aside for our own market, which was not in the dry run |
| A payment | 0.005 to 0.05 |
| A new account | about 0.035 |
| A door | 1.5, locked and not spent |

**This is the one place that names a coin and a network.** "Add money" says USDC on Stellar, because any other coin sent there is gone.

**Practice has play euros.** Penny makes a coin of her own that stands for them, and puts up her own desk full of it. The first practice runs bought from the try-out's desk instead and took €19.60 of its €23. Those accounts' keys were thrown away with the run, so the euros are gone. They were test euros.

**Tried on the test network, 24 Dec (`npm run people`, all of it held):** contracts put up from nothing and open within a minute; a made-up and a used invitation refused; two accounts owned by a passkey only; nobody let in with a passkey they cannot use; $40 from an outside wallet counted once; $10 to a friend who got €9.34; a payment over the limit refused on a plain yes and with somebody else's face, sent with the right one; €5 taken out to an outside wallet; the server killed in the middle of a payment, which went out once; signing out and in, and nobody else's passkey letting them in; Penny's list and the ledger agreeing to the cent; and the file thrown away, after which a passkey found its money again.

**What could still go wrong.** Nobody outside has checked the contracts. The market and the price feed we rely on can be changed by whoever runs them, and the company behind the dollars and euros can freeze any account. The page shows what a face approves, so a broken-into server could show one thing and ask for another. Somebody who steals the server's secret could send what is left of each person's $50 a day, and whatever is at a door at that moment. They could not take over an account.

**Attacked on 24 Dec** by a reviewer who only tried to break it. There was no way to read or spend from somebody else's account. Found and fixed: a broken passkey could stop Penny from starting; two friends' first payments shared a number, so the second went unannounced; a friend who had been removed could be offered again after a failed payment; one member could use up the fees or the 25 places; lookalike names; signing out everywhere left linked chats open. In a group, a member is now named the way the receiver calls them.

**The payments were attacked too, the same day.** No way was found to steal, to pay twice, or to get round the price check. Found and fixed:

- Penny could say "Sent" about a payment that never left, if a slow server had counted the money before the last payment showed. Now only a payment's own mark on the network counts as proof. Tried on four real test payments: each was found, and none that was never made.
- A contract's address now depends on what it is told as well as on its code, so a changed setting cannot be ignored in silence. Penny refuses to start with other contracts than people's accounts were opened with. **So never rebuild `contracts/wasm` or change `PENNY_SEED` once people are in.**
- Money is not sent to an address that says it needs a memo. Not every exchange says so, and the sheet warns about those.

**The public euro price is paid for until 27 January 2027.** We read that on the network on 24 December. It is the same day for every currency on that feed, and we found nothing public that says who renews it. If nobody does, euros stop about an hour later. Dollars go on, and people can switch to them. Penny's log warns three weeks ahead. The market cannot be pointed at another price. That would take a new market, and each person's face to allow it, which is not built.

## On the network

| What | Transaction | Result |
|---|---|---|
| $20 leaves Leo, €18.6926 lands with Maya, signed by Penny | [`a22161f5…a1ed`](https://stellar.expert/explorer/testnet/tx/a22161f5142e008906bc28fa89f50d1b310e659aa32c63ac2fc254758213a1ed) | went through |
| The same, on the live site | [`27e615e1…44fd`](https://stellar.expert/explorer/testnet/tx/27e615e166cafc29ce79b4016aabcf43ea6d2b28cba950e5955d9e96ed8144fd) | went through |
| The next $20, which would pass $50 | [`e2bc22f5…37f0`](https://stellar.expert/explorer/testnet/tx/e2bc22f5f0f9a3cd422ff924d550e38d3d35aba2ce4d7f0cde833d752a6837f0) | refused, error 3221 |
| The same $20, approved by passkey | [`b01bc93b…3f91`](https://stellar.expert/explorer/testnet/tx/b01bc93b534af5dceaacf0a37538646d8eacd2617ae79ada7fd73496333e3f91) | went through |
| Penny's key raises the limit | [`22bdeefe…64f1`](https://stellar.expert/explorer/testnet/tx/22bdeefe9a252050cb9b225a813ea387e12f2aba27d16f38eb8faf695dfb64f1) | refused, error 3002 |
| Penny's key adds a signer | [`e8824fce…f345`](https://stellar.expert/explorer/testnet/tx/e8824fceb6a9eb0b9a4b10581cd4ca4fe063351cda714c5f0962dcc02538f345) | refused, error 3002 |
| Passkey raises the limit to $75 | [`d650d2cb…2303`](https://stellar.expert/explorer/testnet/tx/d650d2cb02334ea0216548ce19fbdd6a613c13d849d4dde0086627cf5b452303) | went through |
| Passkey switches Penny off | [`6454f397…a585`](https://stellar.expert/explorer/testnet/tx/6454f397b15835985c08c26e22084e0cd8d0f16411cdb52a875c1b9dd54ea585) | went through |
| Passkey switches Penny back on | [`e175fbfd…e76c`](https://stellar.expert/explorer/testnet/tx/e175fbfd7014394c9cab60c561bc88826309b329a150d8f4260da3af9970e76c) | went through |
| Ordinary account: $20 by path payment, €18.23 lands | [`cfab5f6b…cd6d`](https://stellar.expert/explorer/testnet/tx/cfab5f6bbe4409b4e6b0dd8896e74af83dbeb4448496a69a8db0bbabf0f6cd6d) | went through |
| Ordinary account: Penny's key sends $60 more | [`fc833f60…6c29`](https://stellar.expert/explorer/testnet/tx/fc833f60f4573d7fdb8281ec492c0bd1cad8a197c77422d31c57cd35e7ba6c29) | went through, and should not have |
| Another team's exchange: $2 lands as €1.87 | [`596c2e56…fcaa`](https://stellar.expert/explorer/testnet/tx/596c2e565eeba136926d583240932d37531fd2f5797102f6ce0b80499876fcaa) | went through |

| Contract | Address |
|---|---|
| Euro desk | [`CDRQ2BNIHFLEF43Q7ZGNTSTXJT3XNLBM4U7NBMTQ7PAT4NVZROYFOSF6`](https://stellar.expert/explorer/testnet/contract/CDRQ2BNIHFLEF43Q7ZGNTSTXJT3XNLBM4U7NBMTQ7PAT4NVZROYFOSF6) |
| Limit | [`CBOZKZDD5NA3YLYPOZ4GPYYJ6DZFFCEIRHGVXHJN5JYHH4QU7XVAURVE`](https://stellar.expert/explorer/testnet/contract/CBOZKZDD5NA3YLYPOZ4GPYYJ6DZFFCEIRHGVXHJN5JYHH4QU7XVAURVE) |
| Passkey checker | [`CCVCSUJRJNID64422UGY6XXUCDERPURHUD3SR3M4TEYKWEWTC4Q6VZ3C`](https://stellar.expert/explorer/testnet/contract/CCVCSUJRJNID64422UGY6XXUCDERPURHUD3SR3M4TEYKWEWTC4Q6VZ3C) |
| Penny's key checker | [`CDUD2ADSHHHJQKGETYZLEQBZAD3ZZ5XS4CZ7YRKLXSCEQKOPGQHAT7OA`](https://stellar.expert/explorer/testnet/contract/CDUD2ADSHHHJQKGETYZLEQBZAD3ZZ5XS4CZ7YRKLXSCEQKOPGQHAT7OA) |
| Leo's account | [`CBTD4Q24P2BN6FUNVO36LLKQWDTZRZ2OQVTSVUQSCLFYEVH52PFBTYUW`](https://stellar.expert/explorer/testnet/contract/CBTD4Q24P2BN6FUNVO36LLKQWDTZRZ2OQVTSVUQSCLFYEVH52PFBTYUW) |
| Maya's account | [`CD5OH6TWBDD3WH5IPCRCBF2DTDKBUYHGCJQHOBEFP25747TUIDFKVIP5`](https://stellar.expert/explorer/testnet/contract/CD5OH6TWBDD3WH5IPCRCBF2DTDKBUYHGCJQHOBEFP25747TUIDFKVIP5) |

The dollars and euros are Circle's own test USDC and EURC.

## Not settled

What is said here about the desk and about owner keys on the server is about the try-out. With real money there is neither: see section 12.

- **The desk can sell at a price up to 15 minutes old.** The feed updates every 5 minutes. If the euro jumps more than the desk's 0.2% margin in between, someone can buy at the old price and the desk loses the difference. The most at stake now is about 23 test euros. Before any real money, the desk needs a shorter age limit, a margin sized to how fast the rate moves, and a cap on how much it sells at once. That means a new desk contract, which Leo's passkey has to approve.
- **The try-out's desk holds about 3.40 euros since 24 Dec, less than one $20 payment needs.** With €23 in it, it was enough for one at a time. Until it is filled again, "send maya 20" is refused. On 24 Dec the whole order book had less than one cent of EURC for sale and the pools held a quarter of a cent, so test euros cannot be bought either. Circle's faucet is the way, and it is a page a person has to use.
- There is no way back in if Leo loses the passkey.
- The passkey here is a test key making a full passkey signature in the browser. It has not been a real phone with Face ID yet.
- The server holds an owner key for every demo account, because it opens them.
- The limit window rolls over 17,280 ledgers, which is a day only while a ledger takes five seconds.
- Payments approved by passkey do not count towards the $50.
- Our account wrapper and the desk have 17 passing tests and no audit. The rules and the limit are OpenZeppelin's code.

How to run all of it again, and what each script proves: `spike/NOTES.md`. It was run twice, the second time from new keys, with the same results.
