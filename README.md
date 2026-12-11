# talking.systems · Prediction Booth

Where is technology taking society? (the Netherlands until 10 Dec) A visitor marks on four statements, from disagree to
agree, how they see the country today and where they think it is going, and on a fifth how hopeful
they are about where it is going, with any one sticker, big or small (Maks, 10 Dec: "Any one sticker."). Since 6 Dec the booth
prints nothing: visitors put stickers on a paper card, the card reader scans it, the wall shows it,
and later the card's QR code leads to talking.systems/connect, where the visitor opens their card. The
site shows every card on the wall (on the wall page since 7 Dec as one block per card, see "The
wall") and lets anyone leave a comment on a card. The survey for people without a card is not linked
for now (7 Dec, see "Pages").

We show where your stickers went, never which colours you picked. The colours are your key. (Since
7 Dec: no sticker colours and no photos of cards anywhere public. On the projector the dots are
coloured by the card's feeling, worried to hopeful; the website is in one ink. The sticker colours
stay on the server and open the card on connect/.)

## The journey, from paper card to website (7 Dec)

At the booth (ThingsCon, Amsterdam, 11 Dec 2026):
1. A visitor puts stickers on the paper card (`paper/card.html`): big = today, small = where it is going, then the feeling.
2. The card goes under the camera. The card reader (`s3/prototypes/card-reader`, `server.py`, scan page on
   http://127.0.0.1:4420) reads it; **Send** saves it to `scans.jsonl` and its feed `/scans.json`.
3. The projected wall (`prediction/wall.html`, served on port 4430, see "The wall") reads that feed every
   2 s: the card's stickers join the piles, coloured by the card's feeling, and pulse for ten seconds.
4. The visitor keeps the card. It says talking.systems.

Online:
5. talking.systems is the project page: the question, **Connect your card** and **Open the wall**, and
   the cards people made in one row that scrolls sideways.
6. The survey (`survey.html`; since the evening of 7 Dec no page links to it, its address still
   works): no card needed. The end screen shows the card and sends it
   (`POST /talk/online`); **See it on the wall** opens the wall with that card pulsing (`wall.html?mine=<id>`).
   On the wall, online cards have their own place, Online.
7. **Connect your card** (`/connect/`, the card's QR code; `/talk/` and `/prediction/talk/` forward
   there). Since the evening of 7 Dec the page opens on the camera, full screen: the card's outline,
   one button (**Scan**, experimental) and under it the way round the camera. The browser asks for
   the camera on arrival; a phone that remembers a card opens that card and asks for nothing. The card
   reader runs in the browser (`js/cardreader.js`, plain JS, 58 KB, no OpenCV; since 10 Dec one sticker of either size on row 5 is the answer; since 11 Dec it reads the dark Riso card from a handheld photo, without colour drift on the warm black and with no pink, a copy of
   `s3/prototypes/card-reader/browser/cardreader.js`: copy it again when the reader changes; the outline
   is passed as `guide`; `ok: false` or an error is no read, and nothing is filled in from it; when the booth card's
   feeling row does not line up it tries the 2 Dec pilot card with the years line, and a picture from the camera app
   with no card edges in it is read as the whole card, 8 Dec) and the picture never leaves the phone. A clean read asks "Is this your
   card?" and opens it with the read positions and all eight colours. A refused camera (then a plain
   page with **Take a picture**, the phone's camera app), a failed read or an unsure one drops into
   the fallback with what was read filled in. The fallback, which must always work: **Can't scan? Tap your dots instead**, the dots
   as the card is now (8 taps, the feeling optional), `POST /talk/find` says how many booth cards have
   dots like these, then the colour of each big sticker (4 taps; the small ones too when the big ones
   are all one colour). `POST /talk/unlock` checks positions and every colour sent on the server, so a
   picture of the wall (no colours) opens nothing: 5 wrong tries lock every card those dots could be
   for 30 minutes, then 1 h, 2 h ... at most a day. Open, the card shows its dots, the wish, the
   comments approved on it (`GET /talk/mine`) and "Did this card start a conversation?" (the old
   feedback questions, `POST /talk/reply`, linked to the card by its token). The phone keeps the token
   (localStorage) until "Forget this card". If the visitor moved stickers afterwards, the wall rings
   that card's dots and draws a dotted line to where they are now.
8. The wall on the site (`wall.html`) shows Rotterdam (the class pilot), Amsterdam (the booth's scans)
   and Online, together or one place at a time, then the cards themselves, each drawn from its dots.
   Open a card to leave a comment for whoever filled it in: held until Maks approves it on
   `review.html`, then only the card's holder reads it; the wall shows how many a card has.

What joins the two (since 7 Dec, on Netlify; see "Netlify" below):
- One dataset. The site's own function (`netlify/functions/talk.mjs`, data in Netlify Blobs) takes the
  survey answers, the replies, the comments and every card the booth scans. The card reader pushes each saved card
  (`server.py --talk-url https://talking.systems --talk-token <BOOTH_KEY>`), so a scanned card is on the
  website within seconds, with no deploy. The site's wall and the projector both read `GET /talk/cards`
  and `GET /talk/summary`.
- Fallbacks. When the feed does not answer, the site shows the files: `cards/rotterdam.json` and
  `cards/thingscon.json` (written by `tools/export-booth.py`, the offline way from the booth to the site).
  The projector keeps reading the card reader on the same MacBook first, so the wall in the room never
  depends on the hall's wifi.
- Free text (the survey's "I predict this because" line, "What did you talk about?", comments on a
  card) is never shown until Maks approves it on `prediction/review.html`. Dots, feelings and
  yes/partly/no are public at once. Sticker colours never are: `GET /talk/cards` leaves them out.

A static site: HTML, CSS and JavaScript modules. No framework, no build step for the pages. The only
server code is the one Netlify function above. The pages call it on their own address when they are
served by Netlify (`prediction/talk/config.js`); anywhere else (GitHub Pages, `python3 -m http.server`)
they are not connected: they say so and send nothing.

Live: https://talking.systems/. Until the DNS moves to Netlify (Maks's steps under "Netlify"), GitHub
Pages serves the `main` branch; after that, Netlify does. Either way every push to `main` updates the
public page. The `CNAME` file holds the domain; GitHub Pages also needs it set under
Settings → Pages, with "Enforce HTTPS" on. The old address, https://maksfredrikson.github.io/prediction-booth/,
redirects there. Every path in the site is relative, so it works at the root of the domain and in
a subfolder alike: keep it that way (no links, fetches or assets starting with `/`).

Since 6 Dec the root is the **project page** (`index.html`, the address printed on every card:
"no additional link. It's the project page."), and the Prediction Booth's pages live under
`prediction/`. Since 7 Dec `prediction/` itself (the booth's old first page) sends visitors to the
project page, and its Explore part is the wall (`prediction/wall.html`). All the booth's files below are in `prediction/`; paths
in this README are relative to it unless they start with `/`. The old addresses (`/survey.html`,
`/scenarios.html`, `/about.html`, `/explore.html`, `/talk/` (now to `/connect/`), `/paper/card.html`, `/index.html#explore`
and `#data`, `prediction/index.html`, `prediction/explore.html`) are small pages that send the visitor
on, keeping `?…` and `#…` (on Netlify, `netlify.toml` answers them first with real redirects). Since 7 Dec there is one offline cache for the whole site, the root
`sw.js` (registered by `js/chrome.js` from every page); `prediction/sw.js` only removes the booth's
old one from browsers that still have it.

## Run it

```bash
python3 -m http.server 8137
```

Then open http://localhost:8137 (the project page) or http://localhost:8137/prediction/wall.html (the wall). (It needs a local server because browsers do not load
JavaScript modules from a double-clicked file.) After the first load it also works with the
network off. This way nothing is connected: no survey answers are sent.

With the live data, as on Netlify (needs Node; the first run downloads the Netlify CLI):

```bash
npm install
echo "BOOTH_KEY=local-test-key" > .env
npx netlify-cli dev --offline
```

Then open http://localhost:8888. The function runs locally with a local stand-in for Blobs (in
`.netlify/`, not committed): nothing reaches the real site. `.env` is not committed either.

## Pages

| Page | File | What it does |
|---|---|---|
| Project page | `/index.html` (the root) | talking.systems. The question, then **Connect your card** (`/connect/`, the card page) and **Open the wall**, with one line on who the card page is for. Then "Every card so far": the cards people made in one row that scrolls sideways, the newest first, each drawn from its dots as at the end of the wall page (`js/cards.js`, `js/hist.js`). A card opens on the wall (`wall.html?card=<id>`); the row holds 24 cards and its last tile leads to all of them. Then "How it goes", titled "Donate a prediction. Keep the card.": the three steps of the how-to sheet (scan at the booth, open it on your phone, find a card unlike yours and talk). Since 10 Dec the page takes its wording from the how-to sheet in Figma ("Cards that start conversations.", five statements, "Scan your card to read it. Scan someone else's to connect." (Maks, 10 Dec: "read", not "see"), "Your colours stay private: they are the key to your card."). No link to the survey (7 Dec). |
| The wall | `wall.html`; website: `js/wallsite.js`, `js/hist.js`, `css/site-next.css`, `css/tokens.css`, `fonts/`; projector: `js/wall.js`, `css/wall.css`, `js/piles.js`; both: `js/cards.js`, `cards/` | Replaces Explore (7 Dec). One page, opened two ways (see "The wall"). On the website, in the site's look (see "Look"), which it was the first page to take. One row per question: the statement, then Disagree · the chart · Agree on the line, the chart taking all the width the two labels leave and drawn to it (10 Dec, Maks: "make charts adaptive horizontally", then "I liked when disagree and agree were on the line"); on a phone the labels sit under its two ends. No hint under the first chart since 10 Dec. Every card is one block on its step: the prediction a solid block above the line, today a halftone block below it, the number of cards on each stack, all in one ink (no feeling colours on this page). An arrow on the line is the room's shift, its size beside the question ("Shift +1.4 →"; how many cards move which way is in its tooltip only since 8 Dec, Maks: too much detail). Pointing at a step, or tapping it, reads what that step stands for. The feeling is a fifth row once a card has one. The visitor's own card sits on every line as two dots (big halftone = today, small solid = prediction), also in ink: the card just added (`?mine=<id>`, it pulses for a few seconds) and the paper card opened on this phone on connect/ (only its id is read from the phone). A ● ○ line chooses the cards (All, Rotterdam, Amsterdam, Online), shown once there is more than one place. The detail line names the places and counts the cards, the online answers kept out of the publication (`withheld`) and the conversations (reported afterwards, plus cards linked on connect/). Cards linked on connect/ get a light arc on the line between their two small stickers (one arc per pair of steps, thicker the more pairs share it; none where they agree), and an opened card says who it talked with. On the projector a faint line (30% ink, behind every dot) joins the two cards' small dots on each question, and the counter reads "N conversations so far". Then the cards themselves, each drawn as on the paper card (five small dots per question, a big halftone disc for today and a small solid one for the prediction; rings and a dotted line where its holder moved dots after a conversation) and opening its read (`cards/rotterdam.json` for the 8 Rotterdam class pilot cards of 2 Dec 2026, `cards/thingscon.json`, the feed), the reader's doubts, the text the booth makes of it, and a comment box (`POST /talk/comment`, held for review). `?card=<id>` opens one card at once (the project page's row of cards links so). No photos and no sticker colours (7 Dec). |
| Connect | `/connect/index.html`, `js/connect.js`, `js/cardcheck.js`, `talk/config.js` | **Since 11 Dec (night): the card's QR code lands on the home page.** People struggled to scan their card to connect (Maks: "they should land on the homepage, but they can still choose to connect a card by pressing a button on the homepage"). The bare address the QR code holds, talking.systems/connect (and the old /talk/ addresses that forward to it), goes on to the home page (a one-line script in `connect/index.html`). The site's own links into Connect carry `?open` (the plus sticker, Connect your card, Your card, Connect with someone, the survey's menu, Your connections), and a code from Show my code carries `#with=...`: both stay on Connect. No reprint is needed. **Since 11 Dec (evening):** a close (×) at the top right of every screen and **Close** at the foot of the card go to the home page and keep the card on the phone (Maks: "close my card in connect and see home"); the card page's parts are divided by a rule and a part's buttons sit in one group. Once a phone holds a card, the colour-cycling plus sticker on the other pages shows a check mark instead (`js/chrome.js`; Maks: "replace + with check mark once logged in"). Then the home page asks **Connect with someone** (to `connect/#theirs`, which opens on scanning their card) with **Your card** beside it, in place of Connect your card and Open the wall (Maks: "when i am logged in with my card I want to see call to connect others on home instead of default"). The card page lists the cards it is connected with under Connect with someone, newest first, each opening on Your connections at that card (Maks: "i want to see list of connected cards when logged in on connect"). **Since 11 Dec: scan, correct, let's go** (Maks: "user side connect should be simpler, work as my scan page: scan, correct, let's go"; then "preview and manual input under a button to fix if wrong"). **Take a picture** (the phone's camera app) first, **Choose a photo** and **Use the live camera** under it, **Can't scan? Tap your dots instead**. Then "Check your card": the card picture in its sticker colours (the booth page's check screen, `js/cardcheck.js`, shared with `booth.js`), **Let's go**, and under **Something wrong? Fix it** one line per sticker (its place and its colour; the reader's doubts marked Check). The corrections open by themselves when tapping by hand, when a place or a big sticker's colour is missing, and after the server says no (wrong dots or colours, how many tries are left, no such card, or the small stickers needed when the big ones are all one colour). Let's go sends the places and colours to `POST /talk/unlock` (their card: `POST /talk/link`); `POST /talk/find` is no longer asked. A read and opened card is 3 taps (Take a picture, the shutter and Use Photo, Let's go). The older journey, kept for the record: talking.systems/connect/, the card's QR code and the project page's **Connect your card**; `/talk/` and `/prediction/talk/` forward to it (301 on Netlify, small forwarding pages elsewhere). It opens on the camera, full screen (the browser asks for it on arrival): the outline of a card, **Scan** (experimental, see the journey above) and under it **Can't scan? Tap your dots instead**. Without a camera, or with `?mockscan=ok|unsure|fail|noanchor` (stands in for the reader in tests): a plain page that says what this is, with **Take a picture**. A phone that remembers a card opens that card at once, with no camera. The tap path: "Copy the dots on your card" (per question a big-sticker and a small-sticker line of five dots, then the feeling, optional), **Find my card** (`POST /talk/find`, says how many cards have such dots), then "What colour is each big sticker?" (six swatches per question; the small stickers too when asked), **Open my card** (`POST /talk/unlock`). Wrong colours say how many tries are left; a locked card says for how long. Open: the card drawn as on the wall, the wish, the approved comments (`GET /talk/mine`), "Did this card start a conversation?" (who with, whether a conversation moved the dots that moved, one optional line; `POST /talk/reply` with the card token; Delete my last reply), See the wall, Forget this card on this phone. About 15 taps to open a card. Elsewhere than Netlify it is not connected and says so. **Another card** (8 Dec, Maks: "Scan your card to see it. Scan someone else's to connect."): the open card has "Talking with someone?" with **Scan their card** (the same scan and tap fallback, worded for their card; a clean scan links at once, with no "is this your card?") and **Show my code** (`POST /talk/code`: a QR code on screen, `connect/#with=<code>`, good for 15 minutes; the code maker is `js/qr.js`, plain JS; the phone asks every 4 s whether the link was made and then shows it). Reading another card never opens it and never shows its comments: it links the two (`POST /talk/link`, the other card's dots and colours checked as for unlock, wrong tries counting towards the same lock, or `{code}`). One side is enough, a pair is stored once (`link/<hash of the two ids>`), a card is never linked with itself ("That is your own card"), and links have their own flood guard (30 a minute, 20,000 in all). A phone with no card that opens a code connects its own card first (the code waits on the phone for 20 minutes), then the link completes. Then the two cards side by side (positions and feeling colour, never sticker colours), headed by the question they differ on most ("You disagree most on: ..."), or "You two see it almost the same. Where do you still differ?" when no question differs by more than one step. "Did it move anything?" shows the holder's own card to tap the dot that would move, or **No, same** (`POST /talk/link/move`, stored against the link). A move shows on the wall as the rings and dotted line of a moved card (`/talk/summary` merges it into the card's dots now). The open card lists the cards it is connected with. Taps: a link by scan is 2 (Scan their card, Scan), by code 1 on the showing phone and none on the other (its camera opens the link), by the tap fallback 16; a move is 3 (2 for No, same). Links have no text, so they need no review. Test cards: booth cards with ids `test-1`, `test-2`, ... (pushed by hand with `POST /talk/cards`, 8 Dec, from two photos Maks sent; to be deleted before the booth with `{"id": "test-1", "deleted": true}`) are labelled "Test card N" on the wall, here and on the review page. Replaces the photo-based talk page (`js/talk.js`, removed 7 Dec). | **Since 10 Dec** the opened card has two steps (Maks: "1. You're scanning your own card, and you can comment on it. 2. You can scan another person's card, and your colors become visible to this person."): the card and the holder's comment on it (`POST /talk/comment` with the card's token; only the holder can comment, Maks approves it, then it is public on the card on the wall), then Connect, which links to Your connections. No dot moves after a conversation any more (Maks: "everybody can scan the card or take a photo, so I don't think it's a viable step to change the card after voting"): "Did it move anything?" and the moved-dots question are gone, `/talk/link/move` answers 410, and the wall and projector draw no rings.

**Rooms compared (11 Dec, Maks: "on card page, add info on how does a card compares to the answers in the room", "rename scenarios to trends, add block of comparison between the rooms there", then 'remove "as read by ...", place room comparison in this place').** A room is a place (Rotterdam, Amsterdam) or Online. `js/rooms.js` draws, per statement, one line per row: a halftone disc for today, a solid dot for the prediction, the shift between them (in ink, as on the wall); a room is its average. The card page (Connect) has "Your card and the room" under "What the booth makes of it": the card against the other cards from its place (or every other card when its place has fewer than three others), with the statement they differ on most and which is more hopeful, in words. The wall's card view says the same two lines where "As read by the card reader" was (that line and the reader's doubts are gone from it). Scenarios is called **Trends** in the menu and on its page (the address stays `prediction/scenarios.html`); under the trends, "How the rooms see it": every room with three cards or more, side by side, and the statement they differ on most. The wording of these lines is a draft. On the wall page, no text under the charts and none under "The cards themselves" since 11 Dec (Maks: "remove text under charts on the wall, and text under 'the cards themselves'").
| Your connections | `/connect/connections.html`, `js/connections.js`, `GET /talk/circle` | Since 10 Dec (Maks: "visualize the connections which have happened and have the board with the connections and comments live", "a separate page because I want each person to have their own view based on people connected", "you see not the grayscale version of the card, but the color version of their card"). Only on a phone that holds a card (its token from connect/). The circle: the holder's card in the middle, the cards it is connected with around it (numbered, each a link to its card below), the cards those are connected with one step further out (dots, dotted lines). Then every connected card in its sticker colours (`cardRows(c, {colours})`), newest first, with the comments its holder wrote once Maks approved them, and the holder's own card last. Asks again every 15 s while the page is in view. The colours show only here, to the two holders of a link: so a connected holder could open the other's card on Connect. |
| Booth backup (Maks's phone) | `prediction/booth.html`, `js/booth.js`, `GET /talk/booth` | Since 10 Dec (Maks: "a separate link, which is hidden from others, to add new votes. This link, I will open on my phone and will be scanning cards, and they will be landing in the wall."). The laptop scanner stays the main way in; this is the backup. Linked from nowhere, `noindex` (meta and header), not precached by the service worker, and nothing on it without the booth key: it asks for `BOOTH_KEY` once, checks it with `GET /talk/booth` and keeps it on the phone. Scan: since 11 Dec a picture from the phone's camera app comes first (Maks: "Yes, photo first"; the live camera view read his dark Riso card's green stickers as blue and once a row off, the camera-app photo read it right), the live view with its outline as on Connect is one tap away ("Use the live camera"); the browser reader, both row printings. Then "Check the card": the card in its sticker colours and **Save**; under **Something wrong? Fix it** (since 11 Dec, Maks: "preview and manual input under a button to fix if wrong") a line per sticker, the reader's doubts marked Check, a tap on a dot moves a sticker, a tap on a colour changes it (the colours are the visitor's key, so they are checked here). The check screen is `js/cardcheck.js`, shared with Connect. No yes/partly/no (Maks, 10 Dec: "Yes, drop it": the fifth statement covers it), so a phone card has no `wish` field and nothing on the site prints one for it. A few taps a card (Take a picture, the shutter, Use Photo, Save, Next card). The record is the laptop's (`server.py`, `Pusher.add`) without `wish`, signature included; ids are `phone-<date>-<time>-<hex>` and numbers start at 501 (`GET /talk/booth` gives the next; the phone counts on while offline), so they never meet the laptop's `scan-...` from 1. `?place=<key>` sets the place (default from `cards/places.json`). Every card goes into a queue on the phone first and is sent in order, again every 15 s and when the page comes back, with "N waiting" at the top; the page reopens offline from the cache. After saving: "Saved as card N", **Undo** (sends `{id, deleted: true}`; the number is not used again), **Next card**, and the last cards saved from this phone. |
| Survey | `survey.html`, `js/survey.js` | Not linked from any page since the evening of 7 Dec (Maks: "Remove survey for now"). The page, its script and its place in the offline cache are as they were, its address still works, and it keeps the earlier look (`css/site.css`). Made for touch. It opens on the framing line ("Where is technology taking the Netherlands?", the `frame` field of the content file, which may change per event) with one short sentence (four questions, a prediction and not a wish), then four questions on a five-step scale, each on two lines labelled "Today" and "Prediction"; the meaning of a chosen step shows under its line. Then the feeling, "How do you feel about it?", five stops from worried to hopeful with words on the two ends only, tapped like the questions (since 6 Dec it replaces the years question, 5 to 30 years; the wording matches the paper card). Then one closing question, "Is this where you want it to go?" (yes, partly, no), kept with the card. Then one last step: consent (required), one line of reasoning and a "tip" of data (how long they have lived in the country, how much they work with digital technology), both optional, then **Add my card**. The end screen shows the card drawn as on the wall, the text the booth makes of it, and where the answer went: sent to the site's function (`POST /talk/online`, with **Delete my card**: `DELETE /talk/online/<id>`, the id kept on the device only), or, while not connected, "nothing is sent, so this card does not count yet". A 429 (the server's flood guard) says "try again in a minute" with a Try again button. A consent "No" answer counts but is left out of `GET /talk/cards`; the wall adds the server's `withheld` count as "N more online answers counted but not shown". Once sent, **See it on the wall** opens `wall.html?mine=<id>`, where the card pulses among the Online ones. Tested 6 Dec against card-reader's `talk_server.py` on :4440 and 7 Dec against the Netlify function under `netlify dev` (send, consent no, the wall, delete). A copy stays in the browser either way. No receipt and no printing since 6 Dec. |
| Trends (was Scenarios) | `scenarios.html`, `js/scenarios.js` | Since 10 Dec (Maks: "show common trends and look more like the cards with predictions", the method "A + C"): the trends among all the cards. Cards are grouped by which way each statement moves from today to the prediction (toward disagree, stays, toward agree); the biggest groups of two cards or more, up to five, are the trends, and every other card joins the trend it is nearest to (the sum of its step differences from the trend's typical card). A trend is drawn and opened as a card on the wall: its typical card (on each statement the median of its cards, today and prediction; the feeling if at least half have one), named like a card from the trade-off of its biggest move (the next biggest when an earlier trend has that name), "Shared by N cards", and opened to the same build as a wall card: what its cards share, the dots, "What the booth makes of it", and the cards in it, each linking to the wall. Fewer than 6 cards: no trends yet, and the page says so. Below, "From the zine": the zine's two scenarios (B, C), marked as written, not given; the edges and the middle are gone. `scenarios.html#2` opens the second trend. |
| About | `about.html` | The project description as written for the ThingsCon website, then the three lenses (8 Dec: three numbered parts (no triangle since 10 Dec), Data, Meaning, Participation, each with its question, Maks's line of 23 Nov and what the tradition and the booth answer; no zine since 8 Dec), "Who gets to read the data" (was "Why this matters to people who design"; rewritten 8 Dec as a draft on his direction: participation becoming culture over time, framed as critical data research), "How your prediction is translated into text" (the three rules), and the data policy in plain words, with the terms of use merged in (no disclaimer since 8 Dec), then "Your rights (GDPR)" (9 Dec, draft: Maks is responsible without a name, data kept until the research ends (then only where the stickers sit) or removal is asked, the card as proof of whose it is, the published card data under CC BY 4.0). Each part's title sits in a column of its own beside its text (above it on a phone). |

## The wall

`wall.html` opens as the **projector** (one 16:9 screen, no scrolling, live from the card reader) when it
is served on port 4430, the booth's wall server:

```bash
python3 -m http.server 4430 --bind 127.0.0.1    # from the repository's root, on the booth MacBook
```

then http://127.0.0.1:4430/prediction/wall.html?look=poster. It also opens as the projector anywhere when the
address carries `?booth` or any projector option: `?look=poster` (the minimal look Maks chose, 6 Dec),
`?labels=1` (the poster with its words), `?layout=rows`, `?demo=1` (the pilot cards only), `?show=nl|<place key>|here|last|online`
(keys 1, 2, …; the ⋯ menu on the poster lists NL, every place in `cards/places.json`, Last and Online), `?src=<scans.json>`, `?every=2`, `?dots=stack`, `?colours=0`, `?theme=light`,
`?place=<key>` (one place only, see "Add a location"; the older `?place=ThingsCon, Amsterdam&date=…` only renames the heading), `?mark=wish`, `?talk=<base>` (where the live feed is; default
https://talking.systems, `?talk=0` for none, none with `?demo`). From the feed: the conversation counter,
rings on moved cards, the online answers as their own place, and the booth's cards when the card reader on
this MacBook is not running (the reader's own cards come first). Anywhere else (talking.systems) it opens as the **website's wall**;
`?site` forces that locally. The inline script in `wall.html`'s head decides, and loads `css/wall.css`
+ `js/wall.js` or `css/site-next.css` + `js/wallsite.js`.

The projector draws with **`js/piles.js`**: the line and its points, the piles
(each sticker at the free place nearest its point along a spiral seeded by the card's id, so a card
keeps its place as others arrive), the room's shift arrow, the feeling row, and the rings and dotted
lines after a conversation. `js/wall.js` sets its sizes for the projector (viewBox units, poster or
columns). `js/rows.js` lays the same drawing out for a web page (CSS pixels, redrawn when the width
changes): only the survey's end still uses it.

The website has its own drawing since 7 Dec, **`js/hist.js`**: the wall as one block per card stacked
on each of the five steps, and a single card as its dots (the wall's card tiles and opened card, the
project page's row of cards, scenarios, the card page).
It draws at the page's own size in CSS pixels and redraws when the width changes. It knows no colour:
every mark is ink.

## Add a location

Every place the booth has been is one entry in **`prediction/cards/places.json`**; the website's wall,
the projector and connect/ read it (`js/places.js`). With no place given everything works as before:
the file's default is ThingsCon, and a booth card that carries no place belongs to it.

1. Add the place to `prediction/cards/places.json`: a `key` (short, lowercase, hyphens: `utrecht-library`),
   a `name` for buttons and card labels (`Utrecht`), `where` and `date` for the wall's heading, and
   `"feed": true`. Commit it; the push publishes it (one deploy).
2. Start the card reader with `--place <key>`, so each card it scans and pushes carries that place (in
   `s3/prototypes/card-reader`, with the venv's Python, which has OpenCV):
   `../../data/.venv/bin/python server.py --data ~/booth-data-<key> --place <key> --talk-url https://talking.systems --talk-token "$TALK_PUSH_TOKEN"`.
   The reader refuses a key outside `a-z`, `0-9`, `-` (up to 32); a rescan keeps the card's first place.
   Without `--place` its cards carry no place and count as ThingsCon, as before.
   `$TALK_PUSH_TOKEN` holds the booth key (`BOOTH_KEY`), set in the shell by Maks.
3. Open the wall for that place only: on the booth laptop, with the wall server on port 4430 running,
   http://127.0.0.1:4430/prediction/wall.html?look=poster&place=<key> (the projector); on the website,
   https://talking.systems/prediction/wall.html?place=<key> (the site wall, that place's cards only).

For ThingsCon on Maks's laptop: start the wall server (`python3 -m http.server 4430 --bind 127.0.0.1`, from
the repository's root) and the card reader
(`../../data/.venv/bin/python server.py --data ~/booth-data-thingscon --place thingscon --talk-url https://talking.systems --talk-token "$TALK_PUSH_TOKEN"`,
in `s3/prototypes/card-reader`), then open
http://127.0.0.1:4430/prediction/wall.html?look=poster&place=thingscon for ThingsCon alone, or
http://127.0.0.1:4430/prediction/wall.html?look=poster for every card with the ⋯ menu (NL, Rotterdam,
Amsterdam, Last, Online). The talk server keeps a card's `place` (a key: `a-z`, `0-9`, `-`, up to 32) and
returns it in `/talk/cards`. A key the file does not list yet still shows on the site, under its key.
After the event, `tools/export-booth.py` writes the place's cards file; add it as `"file"` in the entry.

## The statements (8 Dec)

The site uses the wording of the statements card in the print set
(`s3/prototypes/thingscon-card/statements.js`): four statements and "I'm hopeful about where this is
going.", each on one scale, Disagree to Agree, with five levels (disagree, somewhat disagree, neutral,
somewhat agree, agree). `js/content.js` is the one source; the question wording of 26 Nov stays there
under `was`. A step read back (the card's text, the survey, scenarios, connect/) is its level said with
the statement ("you somewhat agree that numbers settle public decisions"); the step sentences of 26 Nov
no longer print. The price lines (`toLeft`, `toRight`) and card titles are as before. The fifth row takes any one sticker, big or small (Maks, 10 Dec: "Any one sticker."): its place is
the answer, and the site says "one sticker" (the project page, the tap fallback on Connect, the booth
backup page) and draws it as one dot. Each statement
names what the old right end meant, so stored answers keep their place and nothing is remapped.
**Rotterdam as a demo:** the 8 pilot cards (2 Dec) answered the earlier wording and show on the
statements for demonstration, as the site says next to them. They asked the years, not the last row:
only the projector's `?demo=1` gives them made-up values there, the same each time, labelled "demo
values, not answered" on screen; `cards/rotterdam.json` never carries them.

## From the booth to the site

Live, during the event: start the card reader with
`--talk-url https://talking.systems --talk-token <BOOTH_KEY>`. Each saved card (a new card, a rescan,
a fix, a delete) is pushed to `POST /talk/cards`; offline, cards wait in `talk-queue.jsonl` and go up
when the wifi is back. Dots, the wish and the reader's doubts are public; the sticker colours are kept
on the server as the card's key (connect/) and never served; the sticker positions (`signature`) are
kept for matching only. No photo is sent.

Offline fallback, after the event: the card reader's records are already in the wall's format (`today[4]`, `prediction[4]`, `feel` 1-5,
`wish`, `colours` {today, prediction, feel}, `layout`, `no`, `id`, `at`, `updated`), so nothing changes on
its side. After the event, on the booth MacBook:

```bash
python3 tools/export-booth.py
```

It reads `~/PredictionBooth/data/scans.jsonl` (or `--data <folder>`, or `--url http://127.0.0.1:4420/scans.json`
while the reader runs) and writes `prediction/cards/thingscon.json` in the same feed format, keeping only
the dots, the feeling, the wish, the reader's doubts (`unsure`) and the times: no colours, no photos.
Check the wall locally (`?site`), then commit and push.

## Look

A plain navigation column on the left (on top on a phone): talking.systems, then Wall, Connect,
Scenarios, About; one wide working area. One kind of information and one clear action per screen.
The card page (connect/) has no navigation: one column, and the camera full screen.

Since 7 Dec the site has its own look (`css/tokens.css` and `css/site-next.css`; the wall page took
it first, the project page, connect/, scenarios and about the same evening): Geist for text and Geist
Mono for labels and numbers (two variable files in `fonts/`, served from the site, SIL OFL 1.1, see
`fonts/README.md`), a spacing scale and a grid, one ink on a dark ground (dark only since 8 Dec: the light/dark switch gave its place to Connect, a big
round sticker with a plus at the end of the navigation, on the right across both lines on a phone, which
cycles through white, red, yellow, green and blue (no pink), still for anyone who asks for less motion) and no other colour. Today is a big halftone dot, the prediction a
small solid one. The only colours on the site are the six sticker colours on connect/, shown to a
card's holder as their key.

The projector keeps the earlier look (`css/wall.css`): one monospace face, and a card's dots in its
feeling's colour, worried (orange) through undecided (stone) to hopeful (blue), `piles.js` `FEELCOL`;
a card with no feeling stays in ink. The survey (not linked for now) and Maks's review page read
`css/site.css`, the same earlier look for a page.

Quiet keyboard helpers on the Survey page: Enter = the main action, Esc = back, 1 to 5 = choose a step.

## Another country

The country, the question line and the four "already happening" lines sit together at the top of
`js/content.js`. Change them there and the survey and the pages follow. Three places
still name the country by hand: the two page descriptions in the `<head>` of `index.html` and
`survey.html`, and the author's own project description on the About page.

## Where things live

- `js/content.js` is the single content source: the four questions, the 20 step descriptions (five steps per question), the
  price lines, the feeling question, the ready-made answers and the take-home questions. Site and paper card
  both read it. Edit text there and nowhere else.
- `js/compose.js` assembles the scenario text from the chosen steps by a fixed rule, and generates
  a card's name from the price of its biggest move. Nothing is generated while a visitor answers,
  and there is no network call.
- `js/piles.js` is the drawing of the cards as piles of dots, shared by the projector (`js/wall.js`)
  and the survey's end (`js/rows.js`).
- `js/hist.js` is the website's drawing since 7 Dec: the wall as one block per card on the five
  steps, and one card as its dots (the wall, the project page, scenarios, the card page).
  `css/tokens.css` (type, colours, spacing) and `css/site-next.css` are the site's look, `fonts/` its
  two typefaces.
- `js/cards.js` loads every card the site knows, by place: Rotterdam, Amsterdam (the booth), Online,
  and names a card (`label`).
- `js/scale.js` is the five-dot control for the questions and the feeling.
- `js/store.js` keeps answers in the browser (localStorage) and handles the JSON file.
- `cards/rotterdam.json` is the class pilot's cards: the reader's values per card, its doubts
  (`unsure`) and the wish as asked in the room. No colours and no photos (removed 7 Dec; the photos
  stay in `s3/trajectory` and the card reader's `debug/`, and in this repo's history before 7 Dec).
  The projector shows the same file as its sample (`?demo`).
- `cards/thingscon.json` holds the booth's cards once exported (`tools/export-booth.py`); empty until then.
- `paper/card.html` is the printable paper card (A6, four per A4). Open it through the local
  server: http://localhost:8137/prediction/paper/card.html
- `/sw.js` (the root) is the site's offline cache. When you add a file, add it to the list there.
  It never caches the live data (`/talk/…`) or the review page.
- `/netlify/functions/talk.mjs` is the server: the survey, the card key, the replies, the comments, the
  booth's push, the feed, the review of free text, the export. `/netlify.toml` holds the redirects and headers. `review.html` is
  Maks's page to approve free text (the key is `BOOTH_KEY`).

## Links that open an answer

- `survey.html?m=232344532` opens an answer without saving it: four digits for today, four for
  the prediction (each 1 to 5), one for the feeling (1 = worried to 5 = hopeful).
- `survey.html?preset=3` opens a ready-made answer (0 to 4).
- `wall.html?card=rotterdam-3` opens one card on the wall, by its id.

## What is kept

Marks, the feeling, the consent answer, and what a visitor chooses to add: one line of
reasoning and a tip of data (how long they have lived in the Netherlands). Never a name.
An optional email address is kept as a list of its own, never attached to a card. Right now it
stays on the device it was typed on: nothing sends it anywhere yet.
On Netlify (since 7 Dec) the survey answers, the feedback and the booth's cards are stored in Netlify
Blobs (store `talk`). No IP addresses: the function stores none and logs nothing about a request.
The free text stays private until approved; answers with "No, keep them out of the publication" are
counted and never shown. `GET /talk/export` (with the key) gives everything for the analysis.
Cards carry their scale; cards from the earlier seven-step version are never mixed in.

## Netlify

Why: the data is live. A survey answer, a feedback reply or a scanned card is stored by the function
and shows on the wall within seconds, for visitors exploring after they give feedback.

Endpoints (`netlify/functions/talk.mjs`, the same paths and bodies as the card reader's
`talk_server.py`, contract in `s3/prototypes/card-reader/TALK-API.md`):
`POST /talk/online`, `DELETE /talk/online/<id>`, `POST /talk/reply`, `DELETE /talk/reply/<id>`,
`POST /talk/find`, `POST /talk/unlock`, `GET /talk/mine` (card token), `POST /talk/comment`,
`POST /talk/link`, `POST /talk/link/move`, `POST /talk/code` (card token, 8 Dec),
`GET /talk/cards` (no colours; with the links and their moves), `POST /talk/cards` (booth, key), `GET /talk/summary`,
`GET /talk/health`, `GET /talk/export` (key), `GET|POST /talk/review` (key). `/talk/look` is gone
(7 Dec). The card token (`X-Card-Token`, from `/talk/unlock`) is the card's id signed with a secret
derived from `BOOTH_KEY`: changing the key signs every phone out of its card.
The key is `BOOTH_KEY`, sent as `Authorization: Bearer <key>`; a wrong or missing key gets 401.
The flood guard stays: at most 30 online answers a minute over all visitors, 5,000 in all, then 429
("try again in a minute", which the survey shows with a Try again button). Comments: at most 30 a
minute, 10,000 in all. Unlock tries: at most 60 a minute over all visitors.

### Credits (Free plan: 300 a month, a hard limit)

When the credits run out, Netlify pauses every site on the account until the next month. So:
- **A production deploy costs 15 credits.** That is a push to `main`. Data never deploys: answers and
  cards go to Blobs. Bundle changes into few pushes, above all around 11 Dec. (Deploy previews and
  branch deploys cost nothing.)
- Web requests: 2 credits per 10,000. A visit is about 30 requests; the projector asks every 10 s
  (about 6,000 a day). The feed is kept by Netlify's CDN for 10 s, so many visitors cost one function call.
- Bandwidth: 20 credits per GB. A first visit is about 0.3 MB.
- Functions: 10 credits per GB-hour; each call takes well under a second.
- Netlify Blobs comes out of the same credits (no separate price published).

To see the usage: Netlify, team overview → **Usage & billing** (or **Billing → Usage**), which shows the
credits used this month per meter (deploys, requests, bandwidth, compute). Netlify also sends an email
as a team nears its limit. Check it on 10, 11 and 12 Dec.

### Maks's steps (in this order)

1. Netlify → **Add new project → Import an existing project → GitHub**, choose
   `maksfredrikson/prediction-booth`, branch `main`. Granting Netlify access to GitHub is yours. Leave
   the build command empty and the publish directory `.` (`netlify.toml` sets both). Deploy.
2. Project configuration → **Environment variables → Add a variable**: `BOOTH_KEY`, a long random
   value (for example `openssl rand -base64 32` in Terminal), scope Functions. Then **Deploys → Trigger
   deploy** once, so the function sees it. Give the same value to the card reader
   (`--talk-token`), and keep it to open `prediction/review.html`.
3. Check on the `….netlify.app` address: the survey sends, the wall shows the card,
   `…/talk/health` answers `{"ok": true, …}`.
4. **Domain management → Add a domain**: `talking.systems`, then `www.talking.systems`
   (Netlify offers it). Netlify shows the DNS records it wants.
5. At **Porkbun → DNS** for talking.systems: replace the GitHub Pages records (the four `A` records
   185.199.108–111.153 and the `www` CNAME to maksfredrikson.github.io) with exactly the records
   Netlify shows (usually an `ALIAS`/`A` for the bare domain and a `CNAME` for `www` to the
   `….netlify.app` name). Netlify then issues the HTTPS certificate by itself; wait until it says so.
6. GitHub → the repo → **Settings → Pages**: remove the custom domain and turn Pages off. Then the
   `CNAME` file can go (one commit, which is one deploy: do it with another change).
