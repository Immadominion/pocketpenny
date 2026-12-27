# The web app: how it goes

One line: **if you know their @, you can pay them.** They do not need an account first.
They log in with that same username, and the money is theirs.

This is a web app. It has a real desktop page and a real phone page, and no drawn phone around it.

## What we took, and what we changed

| From | We take | We change | We leave |
|---|---|---|---|
| Pinterest: profile cards (sky cover, face cut into its edge, three small numbers, one chunky button) | the card is the person: yours, theirs, and the one on the envelope | the face is our coin, the cover is a sky you pick | badges, followers, fake counts |
| X: "You might want to tap everything", Brett's dial, Adi's labels, the button that becomes the next step | big numbers with quiet cents, ticks on the limit, soft labels for what it was for, one button that turns into the next thing | one accent, our own type | grids of identical boxes |
| family.co | little characters around the words, short plain lines, things that move when touched | the characters are coins | phones in frames |
| Pinterest: voice notes | round stop, play with seconds, a wave, then the words | it hangs on a payment, and sorts it | ums and ahs left in grey |
| Pinterest: envelopes | the letter comes up out of it and the money is on the letter | the wax seal is the sender's own coin | confetti for its own sake |
| Coach marks (Discord, Asana) | the real screen, dimmed, one thing lit, few words, an arrow | you do the thing, there is no "Next" | step counts, welcome pages |
| Scrim (bought by Chimoney, 2023) | money sent to a social handle | nobody holds it while it waits | their look |

## The places

1. **`/`** says what it is, and lets you start paying before you have an account: the box at the end of it is the real one.
   From the top: the @, and one button. How it goes, in four rooms you scroll through sideways.
   The apps as stickers, with a line that says which of them work today. That line is the server's to say, never typed in.
   "What was that $14 for?" Your own card, which you can make right there. The limit. Three promises to try. Questions. The @ again, and this time you write on it.
   You log in first, with an account you have. Then your card, then Face ID, then a PIN.
2. **`/claim#…`** an envelope with your name on it. Prove the name, it opens.
3. **`/pay#…`** a paper slip with somebody's coin looking over it: who asks, how much, what for. One button pays it.
4. **`/app`** Home, Savings, People, Activity, and You. One frame, and sheets for the rest.

## Sending to somebody who is not here yet

- You pick the app and type their username, the amount, and what it is for. You say yes once.
- **The money stays in your own account until they claim it.** It is set aside, so you cannot spend it twice, and
  it counts for your daily limit, so there is always room for it to go. We never hold it. A standing yes can do no more
  than a yes can: the account itself refuses more than the daily limit from our key.
- You can call it back any time before they claim. After 7 days it comes back by itself.
- If they have texted our bot before, it tells them: "Hello Leo. Maya sent you $10 for lunch." Telegram does not let a bot
  write to somebody who never wrote to it, so for the others you get a link, and a message to them with the link in it, ready to send.
- The link opens nothing by itself. Only whoever has that username can claim.
- Up to the daily limit in all. More than that needs them to have an account first.

## Claiming

- **Telegram:** the page opens our bot. The bot sees who they are, tells them what is waiting, and gives them a button
  back to us that is good once, for half an hour. The button goes only to that person's own chat, so a link somebody else sends
  them can never let that somebody in.
- **X, Discord, GitHub, Twitch, Reddit, Google:** the app's own sign-in page. Somebody who backs out of it is told so, and can try again. Each one is on once its two keys are set.
- **Email:** a six-number code. On once there is something to send mail with.
- Until they have shown it is theirs, an address or a number is hidden on the page: l•••@example.com.
- Then one Face ID makes the account. The username says who you are. **Only the passkey owns the money**: whoever takes
  somebody's X can look into an account that is there already, and moves nothing.
- The button from our Telegram bot can be passed on, so it shows a username and is not a login. Whoever comes by it logs in with something else before the card.

## Logging in, and the key

- **Log in first**, on any device: Google, X, Discord, GitHub, a code by email. The same screen for somebody new and somebody back. "Been here before? Use Touch ID" goes straight in.
- **A login is for looking and for being paid.** Your PIN sends money, up to your daily limit, on every device you are logged in on.
- **The PIN** is six numbers, picked right after the card, typed twice. After you held the button it comes up if the last time here was more than ten minutes ago, and then the payment goes on by itself. On a device that has only logged in, it comes up once before the first payment is read back. A computer takes it from the keyboard, a phone has keys of ours.
- **Wrong five times** and it is off, on every device. Home and You say so, a notification too. "New PIN" there, or "Forgot it?" under the dots: show your key, pick another.
- **No PIN yet?** The first payment asks for one, and for your key before that.
- **The key** is for what is bigger: above the limit, the limit itself, taking money out, a new PIN, and whatever lets something in. "Show it's you" comes up, and for the last two again if the last time was more than ten minutes ago.
- **One key per device.** Under You, in "Your key": it says whether this device has one, and adds it. Five at most.
- **Lost all of them:** your PIN still pays, up to the daily limit. Lost that too: "I lost my key" on that same sheet. Three days later logging in is enough for what a yes can do, up to the daily limit. Everybody who can get in sees it on Home and gets a notification, and any of them can press Stop it.
- What you log in with cannot run out and the last one cannot be taken off. What you are paid by runs out after 30 days without a login, because usernames change hands.

## Connecting your accounts

"You" is one screen. Your card stays on the left. On the right is a list of everything else, each with how it stands today, and pressing one opens it in the same place, with a way back. On a phone the card is the first thing on the list. Every one has an address of its own, like `/app/you#limit`, so the back button works.

"Accounts" has a row for every app that is on, with Connect, or the username and Take off. The ones that are coming soon are
grey under them. Money sent to a username that is connected comes straight in. "Pay from a chat" links Telegram or
iMessage, so you can text a payment. "Pay with a post" is there once Penny has an account on X: a switch, on as soon as yours is connected, a slider for
how much a day, and an example of a post that pays. "Usual tip" is what goes when nobody says how much. Home says that it is on, and why when a post paid nobody, until "Got it". Whoever opened Pocketpenny also sees "Penny's own X", and connects her
account there. Home has a row that leads here until the first one is connected.

## Getting in without money waiting

Anybody may open an account, with practice money and with real money, for as long as there is room (`PENNYWISE_MOST_PEOPLE`, and enough XLM in
the house). `PENNYWISE_OPEN=no` closes it: then it takes an invitation, or money that is waiting for you.

## Asking

- Home has four things to press under the balance: Send, Add money, Ask, Take out. Your link is on the card itself.
- **Ask:** an amount, what it was for, and who shares it. Pick one friend and it is all theirs. Pick three and yourself, and it is split in four. The button says what will happen: "Ask 3 people for $15 each".
- They see it at the top of Home under "Waiting on you", with Pay and Not now. If their chat is linked, it is said there too.
- **Only somebody who has said who you are to them can be asked.** Otherwise anybody could call themselves Maya and ask.
- **Anyone with a link:** the same amount for whoever opens it, for two weeks. It counts who paid. Take it back any time.
- **Your link** has no amount and does not run out. It changes when you log out everywhere else.
- Somebody new who opens one makes a card, puts money in, and Send opens by itself with it filled in.

## Home

One page, and it does not scroll on a computer: your balance with the four things you can do, who you can send to, your savings, one card with whatever wants something of you, and the last few payments. On a phone the same, and what does not fit is one press away. There is no box to type a sentence into: what would go in it was not clear. Texting a payment works in a chat, where people expect it.

## Send

Who, how much, read it back, hold. "Who" is somebody you know, or an app and a username. A payment to a friend can repeat from the same sheet.

## Savings

- **Put in, take out.** What is saved cannot be spent until it is taken out.
- **Goals:** a name, a picture, a target if you know it. Eight at most. Taking a goal off leaves the money in savings.
- **Automatic:** round up every payment to the next dollar, the same amount every week or month, or 5, 10, 20 or 50% of whatever comes in. Any of them can go to a goal.
- **Earning** is a choice, made with the key each time: the rate is what the borrowers pay today, and moves. "How it earns" says who borrows, what can go wrong, and that nobody insures it. $500 at most. While it is on its way, the page says so.
- Earning starts switched off the first time, because it can be lost. After that the switch stands where you left it.
- What it made counts up while you look. What went in and came back is a line in Activity.

## By itself

- **On repeat:** "every week" or "every month" on a payment to a friend. The first one goes now. Each one has to fit in the daily limit, because nobody is there to show their face. One that cannot go says why and tries again. Ten at once.

- **Add money:** crypto today, from a wallet. Bank transfer, card, Apple Pay and Google Pay say "Coming soon", and a tap says you want to hear.
- **XLM came in:** the app opens by itself on what came and what it is worth. One press, and it is dollars.

## First time in

Logging in is a page of its own: a white box in the middle of a pale morning, drawn in brown. Two of them stand at the sides with a tin each, and a penny rolls along the string between them, behind the box. On a phone they stand on top of the box. The card (name, coin, sky, Face ID) is made there too.
Then the real Home, dimmed, with one thing lit at a time and an arrow at it: your PIN, then money, then Send. Doing the thing moves the light. "Skip" is always there.

## Names

A name somebody gave themselves takes no payments. Otherwise anybody could call themselves Maya, send you a dollar, and be who you pay the next time you type "maya 20".
So the first time you pay a friend you did not name, Send asks "Who is this to you?" After that the name works, here and in a chat.
Paid by username, it says the username and not the name they picked.

## After a payment

"What was it for?" Press and say it, 30 seconds at most. We keep the sound, the words and a label with the payment, for you only.
The words are read by the browser, and the page says that some do it online. Activity finds them again, adds them up, and gives you a file for your books.

## Small things to find

- The scene on your card is drawn for the hour outside: the sea in the morning, hills at noon, a city at dusk, a lake at night. Or pick one: dunes, beach, snow, rain.
- The coins look at the pointer, and blink when you leave them alone.
- On the front page: the one inside the @ watches you. Push a payment past the line and somebody wakes up. Pull the key, and it goes back. Type at the end, and they all cheer.
- Hold to send: the coin rolls along and lands.
- The stickers on the front page can be thrown.
- Type a name in the front page's card and it becomes yours.

## What the page and the server say to each other

Everything goes through `/api/account`, as before. New:

```ts
// in what GET answers, for somebody who is in
email: { google: boolean, code: boolean }   // which of email's two ways are on
apps: AppId[]                       // where a username can be claimed today
unlocked: boolean                   // the key was shown in this browser
doors: AppId[]                      // where somebody can log in today
me: { …, handles: Handle[], logins: Handle[], pin?: "on" | "off", keys: { id, at }[], lost?: number /* when logging in becomes enough */, look: Look, people: { id, name, look: Look, handle?: Handle, given?: true }[] }   // given: they picked that name, and cannot be paid by it yet
waiting: { id, needs, legs: { name, cents, eurCents?, coin?, note?, out?: string, person?: string, look?: Look, to?: Handle }[] } | null
held: { id, to: Handle, cents, note?, at, until, code, told?: true }[]   // set aside, newest first
// money lines
{ …, at: number, person?: string, to?: Handle, said?: { words: string, tag: Tag, seconds: number, wave: number[], voice?: true } }
// for somebody who is not in
offered?: Handle                    // of the link a signed-in person came by: asked about before it goes on their account
guest: { invited, from?, spent?, closed?, soon?: true, open: boolean, apps: AppId[],
         doors: AppId[], login?: Handle,                              // where to log in, and what this browser logged in with
         proved: Handle[],                                            // the usernames it showed: by logging in, and by our bot's link
         here?: string,                                               // … and an account has one of them already: they log in to it
         claim?: { from: string, look: Look, by?: Handle, cents, note?, to: Handle, state: "waiting" | "gone" },   // of the link it came with
         waiting?: { from: string, look: Look, by?: Handle, cents, note? }[] }                     // everything for the proved username

// 428 to anything a login is not enough for. The page gets what is missing, and asks again. Which is which: lib/accounts/gate.ts
//   { error: "key", question, keys, pin? }   it shows a key and sends "unlock". pin: the key is for picking one
//   { error: "pin", pin: "type" | "pick" }   it sends "pin", or "new pin"
{ do: "pin", pin }          // → { left } when it was wrong: how many tries there still are
{ do: "new pin", pin }      // the key was shown here in the last ten minutes. Without a pin it only says what is missing
{ do: "unlock", credentialId, answer }   { do: "open" }          // "open" does nothing but ask for the key
{ do: "add key", credentialId, publicKey, answer? } // → { prove, credentialId } the first time: what a key they have signs
{ do: "lost" }   { do: "not lost" }

// POST
{ do: "pay", to: Handle | { person: string }, cents, note?, ask?, every? }   // reads it back: `waiting` is set, and "yes"/"face" go on as before
{ do: "call back", id }                                         // a held one
{ do: "look", look }        { do: "say", line, words, tag, seconds, wave }
{ do: "call", id, name }                                       // what they call somebody. After that the name takes payments
{ do: "take on" }                                               // the username in `offered`, which their link says is theirs
{ do: "take off", app, name }                                   // that username is not on this account anymore
{ do: "prove", app, name?, at? } // at: "app" or "you", where to come back to. → { go: string }  where to send them, or { sent: true } for email
{ do: "code", code }        // email's six numbers
{ do: "come in", name, look, credentialId, publicKey, answer, from? }   // an invitation, a proved username, or nothing where it is open
{ do: "practice money" }    // practice only: $20 to try things with
{ do: "ask", of: { person, cents }[], note? }                   // friends
{ do: "ask", cents, note? }  { do: "my link" }   // → { made }  the code of a link
{ do: "ask off", id }                                           // not now, or taken back
{ do: "meet" }                                                  // whoever's link they came by is somebody they know now
{ do: "stop repeating", id }
{ do: "save", cents, goal? }  { do: "goal", id?, name, thing, target }  { do: "no goal", id }
{ do: "round up", on, goal? }  { do: "save every", cents, every, goal? }  { do: "save share", percent, goal? }
{ do: "earn" }  { do: "unsave", cents, goal? }   // these two come back with something for the key to sign
// a link we made ourselves
/pay#a=<code>   // passed on in the header X-Ask
/claim#c=<code>   and   /claim#in=<ticket>&c=<code>   // the page passes them on in the headers X-Claim and X-Ticket
// sound
POST /api/voice?line=<id>  (audio/webm or audio/mp4, 250 kB at most)      GET /api/voice?line=<id>
```
