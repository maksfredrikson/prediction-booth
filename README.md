# talking.systems · Prediction Booth

Where is technology taking the Netherlands? A visitor marks on four questions how they see the
country today and where they think it is going, and how they feel about it. Since 6 Dec the booth
prints nothing: visitors put stickers on a paper card, the card reader scans it, the wall shows it,
and later the card's QR code leads to "Did this card start a conversation?". The site shows every
card on the wall (the projected wall's own drawing), with the photographed paper cards as the
source, and lets people without a card answer on screen.

## The journey, from paper card to website (7 Dec)

At the booth (ThingsCon, Amsterdam, 11 Dec 2026):
1. A visitor puts stickers on the paper card (`paper/card.html`): big = today, small = where it is going, then the feeling.
2. The card goes under the camera. The card reader (`s3/prototypes/card-reader`, `server.py`, scan page on
   http://127.0.0.1:4420) reads it; **Send** saves it to `scans.jsonl` and its feed `/scans.json`.
3. The projected wall (`prediction/wall.html`, served on port 4430, see "The wall") reads that feed every
   2 s: the card's stickers join the piles in their own colours and pulse for ten seconds.
4. The visitor keeps the card. It says talking.systems.

Online:
5. talking.systems is the project page: the question, one spot with **Start survey** and **Feedback**,
   and the wall with every card.
6. **Start survey** (`survey.html`): no card needed. The end screen shows the card and sends it
   (`POST /talk/online`); **See it on the wall** opens the wall with that card pulsing (`wall.html?mine=<id>`).
   On the wall, online cards are drawn in ink (no stickers) and have their own place, Online.
7. **Feedback** (`talk/`): did the card start a conversation? A photo of the card, a few taps. If the
   visitor moved stickers afterwards, the wall rings that card's dots and draws a dotted line to where
   they are now; the wall's detail line counts the conversations reported. Its end screen links to the wall.
8. The wall on the site (`wall.html`) shows Rotterdam (the class pilot's photographed cards, the source),
   Amsterdam (the booth's scans) and Online, together or one place at a time, then the cards themselves.

What joins the two:
- Booth cards reach the website in one of two ways. While the talk server is not hosted: after the
  event, `python3 tools/export-booth.py` writes the booth's scans into `prediction/cards/thingscon.json`
  (see "From the booth to the site"), then commit and push. Once it is hosted: `server.py --talk-url`
  pushes each scan as it is saved, and the site reads them from `GET /talk/cards` (the server wins over
  the file for the same card).
- Online answers and feedback reach the projector with `wall.html?talk=<talk server>`.
- Not connected yet: the talk server is not hosted (Maks's call; `api.talking.systems` recommended in
  TALK-API.md). Until it is, `talk/config.js` is empty: the survey keeps answers on the device and says
  so, Feedback says it is not connected, and the site's wall shows Rotterdam plus whatever was exported.

A plain static site: HTML, CSS and JavaScript modules. No framework, no build step, no server
code. The only calls out go to the talk server whose address is in `prediction/talk/config.js`
(empty = not connected: the pages say so and send nothing).

Live: https://talking.systems/ (GitHub Pages serves the `main` branch, so every push to `main`
updates the public page). The `CNAME` file holds the domain; GitHub Pages also needs it set under
Settings → Pages, with "Enforce HTTPS" on. The old address, https://maksfredrikson.github.io/prediction-booth/,
redirects there. Every path in the site is relative, so it works at the root of the domain and in
a subfolder alike: keep it that way (no links, fetches or assets starting with `/`).

Since 6 Dec the root is the **project page** (`index.html`, the address printed on every card:
"no additional link. It's the project page."), and the Prediction Booth's pages live under
`prediction/`. Since 7 Dec `prediction/` itself (the booth's old first page) sends visitors to the
project page, and its Explore part is the wall (`prediction/wall.html`). All the booth's files below are in `prediction/`; paths
in this README are relative to it unless they start with `/`. The old addresses (`/survey.html`,
`/scenarios.html`, `/about.html`, `/explore.html`, `/talk/`, `/paper/card.html`, `/index.html#explore`
and `#data`, `prediction/index.html`, `prediction/explore.html`) are small pages that send the visitor
on, keeping `?…` and `#…`. Since 7 Dec there is one offline cache for the whole site, the root
`sw.js` (registered by `js/chrome.js` from every page); `prediction/sw.js` only removes the booth's
old one from browsers that still have it.

## Run it

```bash
python3 -m http.server 8137
```

Then open http://localhost:8137 (the project page) or http://localhost:8137/prediction/wall.html (the wall). (It needs a local server because browsers do not load
JavaScript modules from a double-clicked file.) After the first load it also works with the
network off.

## Pages

| Page | File | What it does |
|---|---|---|
| Project page | `/index.html` (the root) | talking.systems. The question, then one spot with two buttons: **Start survey** (the survey) and **Feedback** (the talk page, "Did this card start a conversation?"), each with one line on who it is for. Then the wall with every card (`js/cards.js`, `js/rows.js`), links to the full wall and the cards themselves, and "How it goes": the loop from paper card to wall to conversation, in five lines. |
| The wall | `wall.html`, `js/wallsite.js` (website), `js/wall.js` + `css/wall.css` (projector), `js/piles.js`, `js/cards.js`, `cards/` | Replaces Explore (7 Dec). One page, opened two ways (see "The wall"). On the website: the projected wall's drawing in the site's frame. One full-width line per question with five points and the poles' words under its ends; every card adds a big dot below the line (today, the big sticker) and a small one above it (where it is going, the small sticker), in its sticker's colour when scanned and in ink when answered online; a thick arrow is the room's shift; the feeling is a fifth row. A ● ○ line chooses the cards (All, Rotterdam, Amsterdam, Online), shown once there is more than one place. The detail line names the places and counts the cards, the online answers kept out of the publication (`withheld`) and the conversations reported. Then the cards themselves: the 8 Rotterdam class pilot cards (2 Dec 2026) as photos (`cards/rotterdam/card-N.jpg`, 480 px, from the card reader's `debug/flat-N.png`), each opening its read (`cards/rotterdam.json`), the reader's doubts, and the text the booth makes of it; booth cards (`cards/thingscon.json`, photos only if exported with `--photos`) and online cards are drawn from their dots. |
| Talk | `talk/index.html`, `js/talk.js`, `talk/config.js` | talking.systems/prediction/talk/, reached from the first button of the project page (`https://talking.systems/`, the address printed on the cards). The old `talking.systems/talk/` sends visitors on to it. After a conversation the card started: what is kept, a photo of the card (the phone's own camera), "Is this your card?" with the dots the online reader found, then up to four taps (did it start a conversation, who with, whether a conversation moved the dots that moved, one optional line), then thanks and "Delete my reply". It sends to a small EU server run by the card reader (`POST /talk/look`, `POST /talk/reply`, `DELETE /talk/reply/<id>`); its address goes in `talk/config.js`. Empty means not connected: the page says so and sends nothing. `talk/?mock=1` (or `?mock=nomatch`, `?mock=unread`) tests the flow without a server. The contract is `s3/prototypes/card-reader/TALK-API.md`; tested on 6 Dec against `talk_server.py` run locally with the reader's fake phone photos. |
| Survey | `survey.html`, `js/survey.js` | Made for touch. It opens on the framing line ("Where is technology taking the Netherlands?", the `frame` field of the content file, which may change per event) with one short sentence (four questions, a prediction and not a wish), then four questions on a five-step scale, each on two lines labelled "Today" and "Prediction"; the meaning of a chosen step shows under its line. Then the feeling, "How do you feel about it?", five stops from worried to hopeful with words on the two ends only, tapped like the questions (since 6 Dec it replaces the years question, 5 to 30 years; the wording matches the paper card). Then one closing question, "Is this where you want it to go?" (yes, partly, no), kept with the card. Then one last step: consent (required), one line of reasoning and a "tip" of data (how long they have lived in the country, how much they work with digital technology), both optional, then **Add my card**. The end screen shows the card drawn as on the wall, the text the booth makes of it, and where the answer went: sent to the talk server (`POST /talk/online`, with **Delete my card**: `DELETE /talk/online/<id>`, the id kept on the device only), or, while not connected, "nothing is sent, so this card does not count yet". A 429 (the server's flood guard) says "try again in a minute" with a Try again button. A consent "No" answer counts but is left out of `GET /talk/cards`; the wall adds the server's `withheld` count as "N more online answers counted but not shown". Once sent, **See it on the wall** opens `wall.html?mine=<id>`, where the card pulses among the Online ones. Tested 6 Dec against card-reader's `talk_server.py` on :4440 (send, consent no, the wall, delete). A copy stays in the browser either way. No receipt and no printing since 6 Dec. |
| Scenarios | `scenarios.html`, `js/scenarios.js` | The five ready-made predictions from the content file, chosen with a row of chips at the top: two scenarios from the zine, and the two edges and the middle of the scale. Each is drawn as a card and can be opened as an example card with its text. |
| About | `about.html` | The project description as written for the ThingsCon website, then the three questions of the research as a table, the three rules behind the scenario text, and a data policy, a disclaimer and terms of use in plain words. |

## The wall

`wall.html` opens as the **projector** (one 16:9 screen, no scrolling, live from the card reader) when it
is served on port 4430, the booth's wall server:

```bash
python3 -m http.server 4430 --bind 127.0.0.1    # from the repository's root, on the booth MacBook
```

then http://127.0.0.1:4430/prediction/wall.html?look=poster. It also opens as the projector anywhere when the
address carries `?booth` or any projector option: `?look=poster` (the minimal look Maks chose, 6 Dec),
`?labels=1` (the poster with its words), `?layout=rows`, `?demo=1` (the pilot cards only), `?show=nl|rotterdam|here|last|online`
(keys 1-5; the ⋯ menu on the poster), `?src=<scans.json>`, `?every=2`, `?dots=stack`, `?colours=0`, `?theme=light`,
`?place=…&date=…`, `?mark=wish`, `?talk=<talk server>` (conversation counter, rings on moved cards, and
the online answers as their own place). Anywhere else (talking.systems) it opens as the **website's wall**;
`?site` forces that locally. The inline script in `wall.html`'s head decides, and loads `css/wall.css`
+ `js/wall.js` or `css/site.css` + `js/wallsite.js`.

Both draw with **`js/piles.js`**, the one drawing of the cards: the line and its points, the piles
(each sticker at the free place nearest its point along a spiral seeded by the card's id, so a card
keeps its place as others arrive), the room's shift arrow, the feeling row, and the rings and dotted
lines after a conversation. `js/wall.js` sets its sizes for the projector (viewBox units, poster or
columns), `js/rows.js` for a web page (CSS pixels, redrawn when the width changes).

## From the booth to the site

The card reader's records are already in the wall's format (`today[4]`, `prediction[4]`, `feel` 1-5,
`wish`, `colours` {today, prediction, feel}, `layout`, `no`, `id`, `at`, `updated`), so nothing changes on
its side. After the event, on the booth MacBook:

```bash
python3 tools/export-booth.py
```

It reads `~/PredictionBooth/data/scans.jsonl` (or `--data <folder>`, or `--url http://127.0.0.1:4420/scans.json`
while the reader runs) and writes `prediction/cards/thingscon.json` in the same feed format, keeping only
the dots, the feeling, the wish, the colours, the reader's doubts (`unsure`) and the times. `--photos` also
copies each card's flattened photo (480 px) to `prediction/cards/thingscon/`, so booth cards show as photos
like the Rotterdam ones: only with the visitors' agreement to publish a photo of their card. Check the wall
locally (`?site`), then commit and push.

## Look

A plain navigation column on the left (on top on a phone): talking.systems, then Survey, Wall,
Feedback, Scenarios, About; one wide working area. One kind of information and one clear action per
screen. Type and marks are the projected wall's (`css/wall.css`): one monospace face, the same ink,
ground and line colours, dark by default (the small half dot in the navigation switches to light),
colour only for the stickers of scanned cards. Today is a big dot (halftone in ink), the prediction a
small solid dot; the sticker colours are `piles.js` `STICKER`, the same on the wall and the site.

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
- `js/piles.js` is the one drawing of the cards, shared by the projector (`js/wall.js`) and the site
  (`js/rows.js`: the wall page and the project page with many cards; the card view, the survey's end,
  the talk page and scenarios with one).
- `js/cards.js` loads every card the site knows, by place: Rotterdam, Amsterdam (the booth), Online.
- `js/scale.js` is the five-dot control for the questions and the feeling.
- `js/store.js` keeps answers in the browser (localStorage) and handles the JSON file.
- `cards/rotterdam.json` and `cards/rotterdam/` are the class pilot's cards: the reader's values
  per card, its doubts (`unsure`), the sticker colours, the photo, and the wish as asked in the room.
  The projector shows the same file as its sample (`?demo`).
- `cards/thingscon.json` holds the booth's cards once exported (`tools/export-booth.py`); empty until then.
- `paper/card.html` is the printable paper card (A6, four per A4). Open it through the local
  server: http://localhost:8137/prediction/paper/card.html
- `/sw.js` (the root) is the site's offline cache. When you add a file, add it to the list there.

## Links that open an answer

- `survey.html?m=232344532` opens an answer without saving it: four digits for today, four for
  the prediction (each 1 to 5), one for the feeling (1 = worried to 5 = hopeful).
- `survey.html?preset=3` opens a ready-made answer (0 to 4).

## What is kept

Marks, the feeling, the consent answer, and what a visitor chooses to add: one line of
reasoning and a tip of data (how long they have lived in the Netherlands). Never a name.
An optional email address is kept as a list of its own, never attached to a card. Right now it
stays on the device it was typed on, like the cards: nothing sends it anywhere yet.
Cards carry their scale; cards from the earlier seven-step version are never mixed in.
