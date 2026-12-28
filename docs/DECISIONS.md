# Decisions

Why Pocketpenny is built the way it is. The numbers were read back from the network on 23 and 24 December 2026, not copied from a script's output.

## 1. The account is a smart account, and only its owner's passkey owns it

Each person's money sits in a contract account of their own, OpenZeppelin's smart account, 0.8.0. It has no admin, and only the owner's passkey can give it new code. It is born with the first rule. Its owner signs the second one with their face, right after:

| Rule | Covers | Who can approve | Limit |
|---|---|---|---|
| 0 | anything | the person's passkey | none |
| 1 | calls to the dollar | our server's key | up to $50 in any 24 hours |

**None of it is our code, and we did not put it up.** Until 25 December we uploaded copies of our own, for about 115 XLM. The Stellar Development Foundation has the same contracts on the network, for anybody to use, and somebody who starts small should not have to pay for a second set. We built all four again from the public source and got the same bytes. `contracts/shared` has them, the tests that try to break them, and how to build them.

**What that gave up.** The account cannot tell our key "only through this market", so our key cannot buy euros for anybody. A payment that arrives as euros takes a face every time.

**Why not an ordinary account.** It can share signing power but has no idea how much was spent. We tried one on the test network: after a $20 payment our key sent $60 more, and nothing stopped it.

**The daily limit lives on the network.** You change it with your face, up to $50 or down to nothing, and the network keeps it. So it holds even if our server is broken into. At nothing, our key can move nothing.

**Logging in comes first, and the passkey second.** Until 26 December the passkey was the login too. That tied somebody to the devices their Apple or Google account reaches, and it is not how anybody expects to get into their money. Now an account somewhere else opens it, on any device, and the passkey is asked for before anything leaves. Section 15 has the rules.

**The account's address grows from the passkey.** If we lose our file, whoever has the passkey still finds their account, their door and their limit. Tried: with the file thrown away, a sign-in found all of it on the ledger.

**A passkey belongs to one web address.** Browsers tie it to the address it was made at. Move the site, and people can log in but their keys do not work there. Browsers can be told that two addresses belong together, which we have not built. So the address should be final before many people have an account.

## 2. Dollars become euros on an open market

`contracts/market` takes the dollars, trades them on Aquarius, and passes the euros on, all in one transaction or not at all. It keeps nothing, has no owner and cannot be changed. It refuses a trade that would give less than 99% of the public rate, or less than was promised in the read-back. Which pools to use comes from Aquarius's own route finder. A bad route can only fail. It cannot take money.

| Tried against a copy of the real network's state | Euros |
|---|---|
| $5 | €4.69 |
| $20 | €18.76 |
| $100 | €93.73 |
| $1,000 | €936.66 |

The public rate that day gave €18.71 for $20. A dry run on the real network itself gave €18.76. A dry run signs and sends nothing.

| Other ways | Verdict |
|---|---|
| Path payments on the order book | need an ordinary account, so the limit is lost |
| Soroswap | its swap pays the same person it takes from, so it cannot pay a friend |

**In practice there is a desk instead.** Almost nobody sells euros on the test network. So practice makes a coin that stands for them and puts up a desk full of it, at Reflector's public rate less 0.2%.

**The public euro price is paid for until 27 January 2027.** It is the same day for every currency on that feed, and we found nothing public that says who renews it. If nobody does, euros stop about an hour later and dollars go on. The log warns three weeks ahead. The market cannot be pointed at another price. That would take a new market, and each person's face to allow it, which is not built.

## 3. Never twice

- **The number.** Every approval carries a number made from the payment, and an end about a minute away. The network accepts a number once.
- **One signature.** A payment is signed once. If a server does not answer, the same signed copy is sent again, never a new one.
- **Three things are written to disk before each can matter:** the signed approval, the finished transaction, and how it ended. A new server that finds a payment without an ending looks for it on the network first, then goes on with the same signed copy.
- **"Sent" needs proof.** Only the payment's own mark on the network counts. A changed balance does not.
- **"It never left" needs proof too.** The approval has run out, two separate servers have no record of it, and nothing on the ledger took money out of that account under that number.
- **Everything is counted in whole cents.** What lands is rounded down to a cent, so what we show is never more than what the ledger holds.

## 4. Understanding texts

Plain code, no model. It was built from messy messages, and those are the tests. A yes has to be the whole message, spelled as a yes, and typed while that payment was on the screen. Spelling slips can stop a payment but never send one. Names have to match someone the sender knows, or it asks. "20 thousand" is asked about, never read as 20. The note the other person sees is one short line with nothing in it a phone would turn into a link, in any alphabet.

## 5. Who you can pay

Anybody whose username you know. On which app, you say. Somebody who is here already becomes a friend, and is paid at once. For anybody else the money waits.

**While it waits it stays in the sender's own account.** We only write down who it is for, and count it as spent and as part of that day's limit. When somebody claims it, it becomes a payment like any other, under the sender's own limit on the network.

| Other ways | Verdict |
|---|---|
| We hold it until somebody comes | then we hold other people's money, which is what we promised never to do, and what the law is strictest about |
| Lock it in a contract | safe, but the sender signs twice, and it needs a new contract nobody checked. Calling it back would cost a payment too |
| Make an account for them ahead of time | somebody has to have its key until they come, and that would be us |

What that costs: the sender could take the money out in the meantime with their face, past our counting. Then it is not there when somebody claims it, the claim is tried again for a week, and it never lands. We say "waiting", never "sent".

**Showing that a username is yours.** On the app's own sign-in page, by six numbers to an email address, or by writing to our bot. We ask for the least each app has, look once, and throw the key away. What the app calls the person for good is kept, because a username can pass to somebody else. On Telegram we ask again before a payment. The other apps do not let us, so there it counts for 30 days, and then it takes showing it again. A link from our bot is asked about before it puts a username on an account that is open.

**What somebody is called.** By whoever pays them. Anybody can call themselves Maya and send you a dollar, so a name like that takes no payments, in the app or in a chat, until you say who they are to you.

- Google is only believed for its own mail and for companies whose mail it runs. Anybody can open an account there with an address they once had.
- An old Discord name with a number after it can be on many people, so it does not count.
- The words after # in a link never reach a server's list of addresses.
- A link says who sent how much. Somebody's email address or number in it is hidden until they have shown that it is theirs.
- One person can try 30 new usernames an hour, so nobody can go through a list to find out who is here.

**Anybody who logs in can open an account**, since 27 December, with real money too. Until then it took an invitation, and that was a wall in front of exactly the people it is for. What keeps it from being emptied: every account needs a login of its own at Google, X, Discord or GitHub, one address opens 30 a day at most, and what is in the house ends it before our list does.

**Invitations are still there**, and now they only make two people friends from the start. Each works once, for a week. With `PENNYWISE_OPEN=no` they are the way in again.

- A name is refused when it would be misread, when it is too close to another friend's, or when it only looks different to a computer: letters of two alphabets, invisible letters, a Turkish ı for an i. Sam, Will and May are fine: a name that is also a word is only a name where one goes.
- An invitation is behind the # of the link too. Anybody who gets hold of it first could use it, so the one who sent it is told who came in.

## 6. Money in and out

**In, through a door.** Most wallets and exchanges cannot pay a smart account directly. So each person gets an ordinary address that anyone can pay. What comes in is carried to their account, all of it, and nowhere else. **For those seconds it is at an address whose key our server has.** That is the one place where we hold anything.

**Out, only by face.** To an ordinary address the person types, read back first. Never by a plain yes, and never to a contract, a coin's issuer, or an address that says it needs a memo. Not every exchange says so, and the sheet warns about those.

**This is the one place that names a coin and a network.** "Add money" says USDC on Stellar, because any other coin sent there is gone.

## 7. Limits

At most $200 to one person at a time. A penny is the least, because somebody who wants to try it should risk a cent. It costs us more than it carries, so there are at most 50 payments a day per person. 1,000 people (`PENNYWISE_MOST_PEOPLE`). Where it is closed to strangers, five invited by any one person except the first. Ten payments waiting for people at once, and all of them have to fit in the daily limit. After money has been carried in from a door 20 times in a day, the next waits for an hour. We pay the fees, so without these one member could send cents in circles until nobody's payment has a fee left.

## 8. What it costs to run

One account, the house, pays every fee. Nobody else ever needs XLM. Until it is filled the site says "I'm not open yet", and the log says how much is missing and where to send it. New accounts wait when it runs low, and payments go on.

**When it runs low, who comes first.** The payments of whoever is here: the last 3 XLM are for those, and nobody new touches them. Then whoever has money waiting for them, who has 2 more kept, so they still get in when nobody else does. Then anybody else, who needs 2: 0.5 to come in and 1.5 for an address to add money by. `lib/pay/seats.ts` counts. Somebody who finds no seat reads that before they log in, and the page they left open lets them in by itself. While it is full the server looks for more every 20 seconds. Whoever runs it sees under You how many more fit and how many found it full, and gets a notification at 10, at 3 and at none.

| | XLM, from dry runs on the real network |
|---|---|
| Opening for business, once | 15 has to be there. 6 of it goes to the three accounts that send payments, and the rest is for people and fees |
| Keeping the contracts awake, from spring, if nobody else does | up to about 20 a month |
| A new account, its limit and its first dollars | about 0.5 |
| The euro market, once, only with `NEXT_PUBLIC_EUROS=yes` | about 18 |
| A door | 1.5, locked and not spent |
| A payment in dollars | 0.005 |
| A payment in euros | 0.02 to 0.05 |

**What one person can cost us.** An account is its owner's, so they can give it rules or code of their own that make it dear to use, and we pay. So one payment may cost us half an XLM at most, and one account 2 XLM a day (3 where there are euros). `lib/pay/cover.ts` keeps count. Above that we do not send it, and the money stays where it was.

**Contracts fall asleep.** The network puts a contract away when nobody has paid to keep it. Many others use the same ones, and any of them may pay first, so we wait until 14 days are left. While one we all share is asleep, no payment moves. So the server looks every day and pays for more time before that happens, wakes one that is asleep already, and warns in the log when it could not. A person's own account wakes by itself with their next payment.

## 9. Telegram and iMessage

What a private chat is lives in one place, `lib/chat`. Each app adds only what is different about it. A chat belongs to nobody until it is linked to an account, with a code from the app.

- **The code** works once, for ten minutes. Before anything is linked, the chat is asked "Is it yours?", because anybody can send somebody else a link with a code in it.
- **Money shows in both places. Words stay where they were said.** A yes in one place cannot approve what was only read back in the other.
- **What can approve on Telegram:** Yes, tapped under the read-back it belongs to, or a yes typed after it. A forward, an edit, a picture, an inline bot, or a text more than five minutes old cannot.
- **Above the limit**, the chat hands over to the app, because a face needs a page of ours.

**In a group**, somebody replies to Ada with `/pay 10`. Who gets the money is always an account that Telegram names, never one guessed from words. Only the sender can say yes, and at the yes it looks again: is the friend still in the group, is it still the same account, is there still enough. Balances, limits, and why a friend cannot be paid go to the private chat. Telegram's privacy mode stays on, so the bot is sent commands and replies to its own messages, and nothing else people say.

**On iMessage**, carried by Sendblue, a yes is typed, so it has to be to the right question. It counts only when it came as an iMessage, after the newest read-back, which Sendblue says arrived, with nothing they sent in between that has not reached us. An SMS can be sent in anybody's name, so an SMS does nothing. Phone numbers are filed under a keyed hash and kept once, encrypted. They are never in a log, an error or a link.

Two things it cannot tell apart or avoid: a forwarded iMessage looks typed, and Sendblue keeps "stop" and "cancel" for itself, so a no should be "no".

**Neither has carried a payment in the real app yet.** Both were tested against stand-ins, with the server killed in the middle.

**A post on X** is the order and the yes in one, and everybody can read it. That makes it the riskiest way to pay, so it has the least room:

- **On as soon as they connect an X**, because nobody looks for a switch, and only for that one. Home says so until they press "Got it". It only comes on when they signed in to X from this very browser. Somebody else can sign in to an X of their own and pass the link on, so a link asks "is this yours?" first, and an X that came by one never pays, not even with the switch. The switch says which X it listens to. What that costs: whoever gets into their X can post up to that amount a day. We go by the number X gives an account, not its name, because names change hands. Taking the account off ends it, and once they turned it off, it stays off.
- **$20 a day to start with.** They can pick another amount on the You page. It never goes past their limit for everything, which only their face can raise.
- **All of it has to be understood.** It has to begin with our name and a word like "send", then one person and one amount with a dollar sign or a unit. "send 5", two people, "$5k", a question, "tomorrow", a second sentence: nothing is sent, and it asks again. What it was for is a few plain words: a number, a comma, or a word like "cancel", "if" or "next" in there, and nothing is sent. In a reply, X puts names in front that nobody typed, so only what they typed counts.
- **Once per post, edits included.** A payment is named after the first version of a post. An edit can put a wrong order right, but never pay again. Only the newest version counts. If X does not say whether a post was edited, it pays nobody.
- **To one account, not one name.** X tells us which account a name stands for, so money that waits goes to that one, even if somebody else gets the name.
- **Signing out everywhere turns it off**, until they turn it on again.
- **Older than 15 minutes is too old.** After we were away, it asks them to post it again.
- **One short answer under the post**, without a link, a balance or a reason. Why it did not go is on their own Home page. "stop" ends the answers for good, until "start".

We ask X every 20 seconds what is new. X charges for what it hands over and nothing for "nothing new", so a quiet day is free. It stops at 300 posts and 150 answers a day, about $4, or up to $10 if X also charges for the names that come with a post. Its price list does not say. X could push posts to us instead, but that needs another kind of access and an address X can reach.

Penny speaks from an account of her own, not from the one the app was made in. X gives a pass for it that is good for two hours and another to renew it, which works once. The new one is written down, sealed, before the old one is let go. **None of this has met the real X yet.**

## 10. One file, one server

Accounts, chats, codes and payments on their way are in one SQLite file, `pennywise.db`, using what Node already has. The secret sits beside it, or in `PENNYWISE_SEED`. Both files are readable only by the server's own user.

**The app was called Pennywise until 26 December, and inside it still is.** Everybody's address and the number that stops a payment from going twice are made with that word, so changing it would cut people off from their money. It also names the second rule of every account on the network. The files, the cookies and the settings keep it too, so an account from yesterday still opens.

- **The file stays locked** while a server runs. A second one waits ten seconds, says so, and stops.
- **A file remembers which money it is for.** The server refuses to start on practice's file with real money, and the other way round.
- **It refuses to start with other contracts** than people's accounts were opened with. So never change the addresses in `lib/pay/network.main.json`, never rebuild `contracts/wasm`, and never change the secret, once people are in.

**Not chosen:** a separate database. It would be one more thing to pay for and to keep up, and only one server may send anyway.

**A Dockerfile, not Railway's own builder.** Railway's builder works in `/app`, and our pages are in a folder called `app` too. Built there, the main stylesheet was missing and every page was half unstyled, though each still answered 200. Built in `/srv/pennywise`, the same code is fine. That the two names clash is a guess from the fix working. `npm run check` looks for it from outside.

## 11. The page

**A web page first, not a phone in a frame.** The first app was one phone screen, and on a computer it was drawn inside a phone. People will open this from a link, on whatever they are holding. So every page is a real desktop page and a real phone page now, with an address of its own. `FLOW.md` has all of it.

**You can start before you have an account.** The box at the end of the front page is the real one. What you type there is carried through opening the account, and is the first thing waiting when you are in.

**Learning it by doing it.** The first time in is the real page, dimmed, with one thing lit. Doing that thing moves the light. There are no welcome screens.

**The front page is ours from end to end.** It used to begin and end on a bridge from an older site. It was a good bridge, and it said nothing about paying a username. Now one line, which starts as the @ itself, goes through all of it.

**The people on it are drawn in code, not pictures and not video.** One skeleton, a list of poses, and it moves from any of them to any other, so they can answer to the pointer, to typing and to the scroll. All of them together weigh less than one photo.

**How smooth it is, was measured.** On 25 December, scrolled four times from end to end in Chrome on a MacBook Pro with an M2 Pro, a normal frame took 8.3 ms, as fast as its screen goes. The slowest frame that came back at the same place every time took 25 ms. A weaker computer and a real phone were not measured.

Words and buttons load first. The photos load on the way to them.

**Satoshi is not in the repository.** It is under the ITF Free Font License, which lets us serve it on our site and forbids passing the files on. `npm run fonts` fetches the three we use and checks that each is the exact file. A deploy without them stops, so the live site never changes its letters.

## 12. What it was for

After a payment somebody can hold a button and say what it was for. It hangs on their own side of the payment, and the other side never knows of it.

- **The words** are read by the browser. Chrome does that on Google's servers and Safari on Apple's or on the phone, so the page says so while it listens. Where a browser cannot, the sound alone is kept, and they can type.
- **The sound** is sealed before it is written down, and only opens for the payment it was made for. 30 seconds at most, and the newest 150.
- **The label** comes from the words by plain code, and can be changed.
- **History** adds up by label and month, and gives a file any spreadsheet opens.

## 13. The audit, 24 December

Two reviews, each trying to break it: the money and the contracts, and the web side. Both were done in-house. **Nobody outside has checked it.**

**The money.** No way was found to steal, to pay twice, or to send the wrong amount. 200,000 read-backs matched what was sent, to the cent. 25,000 simulated payments with 42,563 restarts paid nobody twice. Twelve ways of getting past the $50 were all refused.

**The web side.** No way was found into somebody else's account, or to forge a yes.

| Found | Now |
|---|---|
| Contracts would have fallen asleep after about four months, and payments stopped | looked after every day |
| The daily limit could be lowered in our file only, so a stolen secret could still spend $50 | the network keeps it |
| Anyone could have linked their own Telegram to an account by sending a link | asks "Is it yours?" first |
| "send maya .50" was read as $50 | read as 50 cents, and "20 thousand" is asked about |
| A note could carry a link written in another alphabet | taken out |
| A cent of rounding showed up as money coming in | ignored |
| After a lost file, a door was not found again | found at sign-in |
| Many sign-in questions at once could push out somebody else's | questions carry their own proof, and none is stored |
| The picture resizer was open to anybody | off |

**What could still go wrong**

- **Somebody who steals the server's secret** could send what each person's own limit allows that day, take the house's XLM, and take what is at a door or comes to one later. They could not take over an account. Anyone can stop it for themselves by setting their limit to nothing.
- **A broken-into server** could show one thing on the page and ask a face for another.
- **The market and the price feed** can be changed by whoever runs them, and the company behind the dollars and euros can freeze any account.
- **Payments are public.** Amounts are on the ledger under an account number. Whoever you pay can see that number and what is in it.
- **Everything hangs on one web address.** Lose it, and nobody can sign in.

**This copy is for its makers to test, not a service to the public.** Moving money for other people is a licensed business in many countries, and that has not been settled for this one.

## 14. More of a bank, 25 December

Until now it could send, receive and keep. A bank app does more, so we went through one and built what does not need a licence.

- **Asking costs the asker nothing, so it is where strangers would start.** A request reaches somebody only if that person has already said who the asker is to them. A link reaches anybody, and its page says that the name is only what they call themselves. At most 20 open, 40 a day, 10 people at once.
- **A request is only a note.** It moves nothing. Paying it is an ordinary payment, read back like any other, and it closes the request only if the amount and the people match.
- **Repeats use the yes that is already there.** Our key may send up to the daily limit without a face, and the network enforces it. A repeat is that, on a day. It is checked again at the moment it goes, so one that was just stopped does not slip out. Signing out everywhere stops them all.
- **Savings that do not earn are a line in our file, not another account.** Moving pennies on the ledger costs a fee every time. If our file is lost, what was in there is simply back in the balance.
- **Savings that earn are lent out on Blend, from the person's own account.** The pool is Fixed v2.1, and Blend's own factory confirms it made it. On 27 December 2026 it held about $27 million and paid lenders about 5.5% a year. We looked at vaults on top of it (one more party to trust, for less), and at tokens of government bonds (from $5,000, or with an identity check). Lending in and out takes the passkey each time, so our server cannot do either. Because of that, what is put by automatically waits until its owner presses once.
- **The risk is said before the button.** It is not insured, the rate moves, and money can be stuck while all of it is lent out. In February 2026 another pool built with Blend lost about $10 million through a bad price. At most $500 a person can earn for now.
- **The pool rounds down.** Whoever takes everything out right after putting it in may see a penny less. The rest of that penny is still in their account, under a whole one.
- **Pennies are cents.** No second unit and no second balance: "5 pennies" is $0.05 everywhere, and only small amounts are also said in pennies.
- **The code for a camera is drawn at the highest error correction**, because a coin sits on the middle of it. It was read back by a second program from a picture of the page.

**Left out, and why:** a bank account to add money from, naira or any local bank, and a card. Each is a licensed business with a partner that wants a registered company.

## 15. Logging in, 26 December

**What a login may do.** Look, be paid, and say that a key was lost. The list is in `lib/accounts/gate.ts`, and everything that is not on it asks for the PIN or the key. So something new is shut until somebody opens it.

**A login goes by the number the other app has for a person**, never by the username. Usernames change hands. An email address stands for itself, unless the account was made with Google. Then a code in the mail does not open it, because a company gives an old address to the next person. Gmail never does, so there both work.

**One login opens one account**, and the last one cannot be taken off.

**A link is not a login.** Our Telegram bot hands out a button that anybody can forward. It shows a username and nothing more.

**What lets something else in takes the key again:** another login, a chat, a key, Penny's own X. Logging out everywhere else takes it too, and leaves the browser it was done in, with its notifications: whoever is thrown out still has the login, and somebody has to hear it if they come back. Otherwise somebody with a stolen login could silence the owner's other devices first and then say that the key was lost.

**A second key is a rule of its own on the account**, with all the rights of the first. An old key signs it in, and which rule it is gets written down, because an approval has to name its rule. If our file is lost, only the first key finds the account by itself.

**Every key lost.** Our server's key can already move up to the daily limit on a yes. So after 3 days without anybody stopping it, a login counts as a yes, and as nothing else: the list is in `lib/accounts/gate.ts` too. It cannot make a payment repeat, take off a login, turn on posts, or turn off who hears it. Nothing was added on the network for this, and nobody can go past the limit, us included. The price: a stolen login, plus an owner who misses the warnings for 3 days, is worth up to the limit a day. With the limit at $0 there is no such way, for them or for the owner.

**The warning has to arrive, and stopping it has to work.** Each browser hears all the news for itself, so a stolen login cannot collect it before the owner's phone does. A browser with only a login may ask for little a minute, and showing the key or stopping the three days never waits for that. Any use of a key ends the three days: a payment, a new limit, a new key, signing out everywhere.

**A PIN for every day, the key for the rest.** At a bank a fingerprint is not the key to your money, a PIN is. So a payment up to the daily limit takes a login and six numbers, on any device. This gives our server nothing new: its key could always move that much on a yes, and the network holds it to the limit. What changed is what the server wants to see before it calls something a yes. Before, that was a key shown in that browser once, however long ago. Now it is the PIN from the last ten minutes, so an open laptop pays nobody.

**What takes the PIN from the last ten minutes is what sends money away.** Getting a payment ready, asking, naming a friend and saving go on where the key was shown or the PIN was right before. Otherwise it would come up while somebody is still typing, and not after the button. In a browser that has only a login, it comes before the payment is read back: a stolen login could swap the payment that waits, and the owner might say yes to it in a chat. A payment that repeats takes the key and the PIN.

**What stays with the key:** above the limit, the limit itself, taking money out, other keys and logins, chats, posts, repeats, logging the others out, and a new PIN.

**Five wrong ones and the PIN is off**, counted for the account, in our file, and before we look at it. So neither many at once nor a restart is worth another guess. The right one takes off only what was wrong in that same browser. Somebody with a stolen login has five guesses in all, however often the owner pays in between, at one in a million each. What they can do is turn it off. The owner hears it, shows the key and picks another, and the key has a count of its own that they cannot use up.

**What we keep of a PIN** is made slowly, about a tenth of a second and 32 MB for each try, with salt of its own and something from `PENNYWISE_SEED`. A million numbers are quickly tried, so our file alone must not be enough to try them. Change the seed and nobody's PIN works anymore. The easiest ones are refused: all the same, up or down, pairs and triples.

**Every key lost and the PIN known:** it goes on paying up to the limit, at once. Nobody has to say that the key is lost for that. The 3 days are for whoever has lost both.

**Chats and posts take no PIN.** Typed in a chat it would stay there to be read. Linking one takes the key.

**The one way a login pays by itself is a post on X.** It is on from the start, at $20 a day at most. So whoever gets into somebody's X can post as them, up to that. Their own page turns it off or lowers it, and both ask for the key.

**Looked at and left out:** a key of ours that could bring in a new passkey. It would get everybody's money back, and it would mean that whoever breaks into our server has everybody's money.

**Money is counted in pennies.** An app that says pennies and shows "$2" has two moneys in it. So there is one unit, one sign, and one line that says what it is worth, "100 pennies = $1", wherever somebody meets it first: under the balance, under an amount while it is typed, on a pay link and on a claim. A plain number means pennies everywhere, because the same number meaning one thing in the app and another in a post would cost somebody money. Whoever forgets and types 20 for twenty dollars sends too little, never too much. From 100 pennies on, sentences say both.

**What stays in dollars:** money that comes in from outside or goes back out, because the other side counts in them, and the limits.

**A tip needs no amount.** Only the word "tip" does that. "send maya" still asks how much. In a chat the usual amount is read back like any other. In a post it goes at once, so it is never more than 500 pennies, and it starts at 10.

**The way in is one picture.** The two halves with grey over one of them are gone: the drawing was as strong as the box. Now it is pale, its lines are brown, it fades into light behind the box, and what there is to see is out at the sides.
