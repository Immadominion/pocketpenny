# Decisions

Everything here ran on Stellar's test network on 23 Dec 2026. Every hash below was read back from the network, not copied from a script's output.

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
- **Caps:** 200 new accounts an hour in all, 30 from one address, 40 texts a minute each.

**Tested on 23 Dec, with test money on the network:**

| | Landed | Middle | Slowest |
|---|---|---|---|
| Two people, $20 to Maya, same moment | 2 of 2 | | 35 s, from a cold start |
| Twenty people in 3 minutes, on a connection that was failing | 13 of 20 | 55 s | 138 s |
| The same twenty after making Penny more patient | 20 of 20 | 20 s | 62 s, the first one from a cold start |
| Twenty again on the final code, with a Telegram chat paying alongside | 20 of 20 | 46 s | 63 s |

The seven that did not go were told that their money never left, and it had not. All 25 payments from each of the last two runs were read back from the public ledger with the right amounts, and none was sent twice. Payments to Maya take longest in a crowd, because they wait for the euros in turn.

**What this costs.** It needs one server that stays on. The chats and the queue live in its memory. Two servers with the same secret would trip over each other.

**Not chosen:** smaller amounts only (the story is $20 for dinner), one shared Leo with a reset (the limit is on the network and cannot be reset without the passkey), buying euros (about €14 are for sale on the whole test network).

## 6. Never twice

- **The number.** Every approval carries a number made from the payment's id, and an end about a minute away. The network accepts a number once. Sending the same payment again was refused: `Error(Auth, ExistingValue)`.
- **One signature.** Penny signs a payment once. If a server does not answer, the same signed copy is sent again, never a new one.
- **While it is moving**, asking for the same payment again gets "I won't send it twice."
- **When Penny says the money never left**, three things are true: the approval has run out, two separate servers have no record of it landing, and the account still holds the money.
- **The rate is checked before anything is signed**, so "the rate just moved" comes at once and nobody has an approval to misuse. If the network turns a payment down after that, Penny waits out the minute before saying so.

## 7. Understanding texts

Plain code, no model. It was built from messy messages, and those are the tests. A yes has to be the whole message, spelled as a yes, and typed while that payment was on the screen. Spelling slips can stop a payment but never send one. Names have to match someone Leo knows, or Penny asks. The note Maya sees is one short line with no links, so nobody can hide a message in it.

## 8. Telegram

The bot is written and tested against a stand-in, `scripts/pretend-telegram.mjs`. It has not met Telegram itself, because that needs a token.

- **It runs inside the same server** and asks Telegram for new texts, so it needs no public address and works from a laptop. Only one server may use a token at a time.
- **Every private chat is its own Leo**, with its own $100. The people to pay are the same made-up ones.
- **What can approve:** Yes, tapped under the read-back it belongs to, or a yes typed after that read-back was in the chat. A forward, an edit, a picture, an inline bot, a group, a text more than five minutes old, or a tap Telegram calls too old cannot.
- **No Face ID there yet.** Over the limit, Penny says how much is left today and asks for a smaller amount. A face needs a page of ours on an https address, so that comes after the site is live.

Through the stand-in, on the test network: [$10 to Maya](https://stellar.expert/explorer/testnet/tx/c547e7af5499dd8b385740b398b3ccddb826e3615df69f1c3c423c5adf016805) and [$5 to Dad](https://stellar.expert/explorer/testnet/tx/56ec62ca9a08c4733b0d7184ab8f6d9454bb1eee6a403c93ac6cba7e9ecf0dce).

## On the network

| What | Transaction | Result |
|---|---|---|
| $20 leaves Leo, €18.6926 lands with Maya, signed by Penny | [`a22161f5…a1ed`](https://stellar.expert/explorer/testnet/tx/a22161f5142e008906bc28fa89f50d1b310e659aa32c63ac2fc254758213a1ed) | went through |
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

- **The desk can sell at a price up to 15 minutes old.** The feed updates every 5 minutes. If the euro jumps more than the desk's 0.2% margin in between, someone can buy at the old price and the desk loses the difference. The most at stake now is about 23 test euros. Before any real money, the desk needs a shorter age limit, a margin sized to how fast the rate moves, and a cap on how much it sells at once. That means a new desk contract, which Leo's passkey has to approve.
- **The desk holds about 23 euros, enough for one $20 payment at a time.** That is why "make it 30" to Maya gets "I only have €23.02 in test euros". More from Circle's test faucet would fix it.
- There is no way back in if Leo loses the passkey.
- The passkey here is a test key making a full passkey signature in the browser. It has not been a real phone with Face ID yet.
- The server holds an owner key for every demo account, because it opens them.
- The limit window rolls over 17,280 ledgers, which is a day only while a ledger takes five seconds.
- Payments approved by passkey do not count towards the $50.
- Our account wrapper and the desk have 17 passing tests and no audit. The rules and the limit are OpenZeppelin's code.

How to run all of it again, and what each script proves: `spike/NOTES.md`. It was run twice, the second time from new keys, with the same results.
