# Pocketpenny: how it looks

One page. If a screen disagrees with this, the screen is wrong. What each screen does is in `FLOW.md`.

## One world
- **Everybody is a coin with arms and legs.** Orange is Pocketpenny. Every colour has its own outline, its own eyes and its own way of being: yellow is keen, pink bats her eyes, violet has one eye, green has three, silver has a moustache. They look at the pointer, blink, and never just float.
- **One blue line.** It is the @ on the first screen, the road in the four steps, the voice when somebody talks, the string a card hangs from, and the limit. At the end it is yellow, and you write on it.
- **On the front page every room is one flat colour**, edge to edge, with black ink around everything drawn and real light on everything photographed. A photo and a coin always do something to each other.
- **In the app everybody lives under a sky.** Hills, sea, desert, snow, rain, a beach, a lake at night. Its sky is the hour it is where you are.

## The front page
| Room | Colour | What happens in it |
|---|---|---|
| Got their @? | pink | somebody runs around the @, somebody looks out of it |
| Four steps | tomato, lilac, yellow, green | the scroll runs sideways along the line, from a key press to a pair of hands |
| The apps | white | a heap of stickers to throw. A hole opens in it |
| What was that for? | pink, tomato, yellow, lilac, white | four people answer, wiping each other away. Then it is added up |
| Your card | whatever you pick | the colour comes out of whoever you press |
| Your limit | night, then tomato | push a payment over the line and he wakes up |
| Three promises | green, pink, yellow | hold, call back, try to take the key |
| Wait, but | white | the answers |
| Who do you owe? | blue | the @ again, to write on |

No two neighbours share a colour, and no room comes in the same way as the one before it. Between things there is room on purpose: small shapes stand in it, never boxes.

## Containers earn their place
A box is only for a thing you could pick up: a card, an envelope, a voice note, the box you type in. Everything else stands on the page. No boxes in boxes, no grids of the same box, no thin grey lines around nothing.

## Type
| Where | Face | Size |
|---|---|---|
| Front page headings | Rubik Black, very tight | up to a third of the window's height |
| App headings, names on cards | Rubik ExtraBold, tight | 26 to 48 |
| Body and all else | Satoshi | 16 to 21 |
| Money | Satoshi Bold, tabular | as big as the place allows, with quiet cents |

## Colour
| Name | Hex | Used for |
|---|---|---|
| Green | `#0B8366` | the limit, sending, yes |
| Night | `#232427` | the buttons, voice notes, text in the app |
| Mist | `#F0F0F2` | quiet buttons and fields |
| Gain | `#2FA84F` | money that came in |

The front page has its own: ink `#141210`, and blue `#0B4FE0`, tomato `#FF4A1C`, pink `#FF9DC2`, lilac `#B9A4FF`, yellow `#FFC42E`, green `#00B368`, night `#171B3D`. Ink on every one of them is 5.6 to 1 or more, except on blue and night, where the words are white: 6.5 and 16.7. No grey words on a colour.

## Shape
Cards 34, buttons full, fields 24. Touch areas 44 or more. One soft shadow, on things that float. Buttons are chunky, dark, and dip when pressed.

## Motion
- Press: 97%. Enter: from 95% and fade, ease-out, under 300 ms. Nothing bounces. Everything can be interrupted.
- Money that arrives rains as coins, once.
- The scroll glides, and only transform, opacity and clip-path ever move. Places are measured when the window changes, never in the middle of a frame.
- With reduced motion on, things stand in place, and the four steps can be pushed along by hand.

## Words
Fewest words, the way you would say it to a friend. No "secure" or "seamless", no emoji. The names of apps people have usernames in, and nobody else's, except on the two sheets where money comes in and goes out.

## Small things to find
The list is at the end of `FLOW.md`. Each one is quiet, costs nothing to miss, and never gets in the way of paying.

## Never
A drawn phone around the app. Made-up people inside the app. A photo of a made-up person as somebody who uses Pocketpenny, with a name or a quote as proof. A picture of a feature that is not there. Badges and follower counts on a card.

## Where the pictures are from
The people, the pigeon, the hand and the keys are AI-generated photos, cut out by us. Nobody in them exists. The skies are AI-generated. The coins, what they wear and the line are drawn in code (`components/cast`). The small 3D things are Microsoft's Fluent Emoji (MIT). The app marks are Simple Icons (CC0).
