# Prediction Booth

Where is technology taking the Netherlands? A visitor marks on four questions how they see the
country today and where they think it is going, and how they feel about it. Since 6 Dec the booth
prints nothing: visitors put stickers on a paper card, the card reader scans it, the wall shows it,
and later the card's QR code leads to "Did this card start a conversation?". The site shows every
card in the wall's style, with the Rotterdam class pilot's photographed cards as the source, and
lets people without a card answer on screen.

A plain static site: HTML, CSS and JavaScript modules. No framework, no build step, no server
code. The only calls out go to the talk server whose address is in `prediction/talk/config.js`
(empty = not connected: the pages say so and send nothing).

Live: https://talking.systems/ (GitHub Pages serves the `main` branch, so every push to `main`
updates the public page). The `CNAME` file holds the domain; GitHub Pages also needs it set under
Settings → Pages, with "Enforce HTTPS" on. The old address, https://maksfredrikson.github.io/prediction-booth/,
redirects there. Every path in the site is relative, so it works at the root of the domain and in
a subfolder alike: keep it that way (no links, fetches or assets starting with `/`).

Since 6 Dec the root is the **project page** (`index.html`, the address printed on every card:
"no additional link. It's the project page."), and the Prediction Booth itself lives under
`prediction/` (talking.systems/prediction). All the booth's files below are in `prediction/`; paths
in this README are relative to it unless they start with `/`. The old addresses (`/survey.html`,
`/scenarios.html`, `/about.html`, `/explore.html`, `/talk/`, `/paper/card.html`, `/index.html#explore`
and `#data`) are small pages that send the visitor on, keeping `?…` and `#…`. The root `sw.js` only
removes the old whole-site offline cache from browsers that still have it.

## Run it

```bash
python3 -m http.server 8137
```

Then open http://localhost:8137 (the project page) or http://localhost:8137/prediction/ (the booth). (It needs a local server because browsers do not load
JavaScript modules from a double-clicked file.) After the first load it also works with the
network off.

## Pages

| Page | File | What it does |
|---|---|---|
| Project page | `/index.html` (the root) | talking.systems. First and biggest: "Holding a card? Did this card start a conversation?" with **Tell how it went** (the talk page). Then the Prediction Booth: its question, **Open the Prediction Booth**, and links to every card and to About. No script beyond the theme. |
| Landing and Explore | `index.html`, `js/explore.js`, `js/rows.js`, `cards/` | talking.systems/prediction: one scrolling page. On top: the invitation to the survey. Below, in the projected wall's style (`?look=poster`): one full-width line per question with five points and the poles' words under its ends; every card adds a big dot below the line (today, the big sticker) and a small one above it (where it is going, the small sticker), in its sticker's colour when scanned and in ink when answered on screen; a thick arrow is the room's shift; the feeling is a fifth row. A ● ○ line chooses the cards (All, Rotterdam, ThingsCon, Online), shown once there is more than one source. Then the cards themselves: the 8 Rotterdam class pilot cards (2 Dec 2026) as photos (`cards/rotterdam/card-N.jpg`, 480 px, from the card reader's `debug/flat-N.png`), each opening its read (`cards/rotterdam.json`, from `debug/reads.json`), the reader's doubts, and the text the booth makes of it. Scanned and online cards come from the talk server (`GET /talk/cards`) and are drawn from their dots. |
| Talk | `talk/index.html`, `js/talk.js`, `talk/config.js` | talking.systems/prediction/talk/, reached from the first button of the project page (`https://talking.systems/`, the address printed on the cards). The old `talking.systems/talk/` sends visitors on to it. After a conversation the card started: what is kept, a photo of the card (the phone's own camera), "Is this your card?" with the dots the online reader found, then up to four taps (did it start a conversation, who with, whether a conversation moved the dots that moved, one optional line), then thanks and "Delete my reply". It sends to a small EU server run by the card reader (`POST /talk/look`, `POST /talk/reply`, `DELETE /talk/reply/<id>`); its address goes in `talk/config.js`. Empty means not connected: the page says so and sends nothing. `talk/?mock=1` (or `?mock=nomatch`, `?mock=unread`) tests the flow without a server. The contract is `s3/prototypes/card-reader/TALK-API.md`; tested on 6 Dec against `talk_server.py` run locally with the reader's fake phone photos. |
| Survey | `survey.html`, `js/survey.js` | Made for touch. It opens on the framing line ("Where is technology taking the Netherlands?", the `frame` field of the content file, which may change per event) with one short sentence (four questions, a prediction and not a wish), then four questions on a five-step scale, each on two lines labelled "Today" and "Prediction"; the meaning of a chosen step shows under its line. Then the feeling, "How do you feel about it?", five stops from worried to hopeful with words on the two ends only, tapped like the questions (since 6 Dec it replaces the years question, 5 to 30 years; the wording matches the paper card). Then one closing question, "Is this where you want it to go?" (yes, partly, no), kept with the card. Then one last step: consent (required), one line of reasoning and a "tip" of data (how long they have lived in the country, how much they work with digital technology), both optional, then **Add my card**. The end screen shows the card drawn as on the wall, the text the booth makes of it, and where the answer went: sent to the talk server (`POST /talk/online`, with **Delete my card**: `DELETE /talk/online/<id>`, the id kept on the device only), or, while not connected, "nothing is sent, so this card does not count yet". A 429 (the server's flood guard) says "try again in a minute" with a Try again button. A consent "No" answer counts but is left out of `GET /talk/cards`; Explore adds the server's `withheld` count as "N more online answers counted but not shown". Tested 6 Dec against card-reader's `talk_server.py` on :4440 (send, consent no, Explore, delete). A copy stays in the browser either way. No receipt and no printing since 6 Dec. |
| Scenarios | `scenarios.html`, `js/scenarios.js` | The five ready-made predictions from the content file, chosen with a row of chips at the top: two scenarios from the zine, and the two edges and the middle of the scale. Each is drawn as a card and can be opened as an example card with its text. |
| About | `about.html` | The project description as written for the ThingsCon website, then the three questions of the research as a table, the three rules behind the scenario text, and a data policy, a disclaimer and terms of use in plain words. |

## Look

A plain navigation column on the left (on top on a phone) with four sections and one wide working area. One kind
of information and one clear action per screen. Type and marks follow the projected wall
(`css/wall.css`, `js/wall.js`, owned by the projection-page session): one monospace face, dark by
default (the small half dot in the navigation switches to light), colour only for the stickers of
scanned cards. Today is a big dot (halftone in ink), the prediction a small solid dot.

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
- `js/rows.js` draws cards as on the wall: many cards in piles (Explore), or one card (the card
  view, the survey's end, the talk page, scenarios). Its piling follows `js/wall.js`.
- `js/scale.js` is the five-dot control for the questions and the feeling.
- `js/store.js` keeps answers in the browser (localStorage) and handles the JSON file.
- `cards/rotterdam.json` and `cards/rotterdam/` are the class pilot's cards: the reader's values
  per card, its doubts (`unsure`), the sticker colours and the photo.
- `paper/card.html` is the printable paper card (A6, four per A4). Open it through the local
  server: http://localhost:8137/prediction/paper/card.html
- `sw.js` is the booth's offline cache (scope `prediction/`). When you add a file, add it to the list there.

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
