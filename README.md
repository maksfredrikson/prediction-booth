# Prediction Booth

Where is technology taking the Netherlands? A visitor says how far ahead they predict, then marks
on four questions how they see the country today and where they think it is going. The site
turns the answer into a donation receipt: the marks, a short scenario text and what the
prediction costs.

A plain static site: HTML, CSS and JavaScript modules. No framework, no build step, no server
code. Nothing is sent anywhere; answers stay in the visitor's browser.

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
| Landing and Explore | `index.html`, `js/explore.js` | talking.systems/prediction: one scrolling page. On top: the invitation to the survey. Below: a row of feelings (1 worried to 5 hopeful) that filters everything under it, the field (a bar chart per question, today up and prediction down, with the group's average move), the roll (every card in order of arrival). Saving cards to a file and adding cards from a file are hidden from visitors: open `index.html#data`. |
| Talk | `talk/index.html`, `js/talk.js`, `talk/config.js` | talking.systems/prediction/talk/, reached from the first button of the project page (`https://talking.systems/`, the address printed on the cards). The old `talking.systems/talk/` sends visitors on to it. After a conversation the card started: what is kept, a photo of the card (the phone's own camera), "Is this your card?" with the dots the online reader found, then up to four taps (did it start a conversation, who with, whether a conversation moved the dots that moved, one optional line), then thanks and "Delete my reply". It sends to a small EU server run by the card reader (`POST /talk/look`, `POST /talk/reply`, `DELETE /talk/reply/<id>`); its address goes in `talk/config.js`. Empty means not connected: the page says so and sends nothing. `talk/?mock=1` (or `?mock=nomatch`, `?mock=unread`) tests the flow without a server. The contract is `s3/prototypes/card-reader/TALK-API.md`; tested on 6 Dec against `talk_server.py` run locally with the reader's fake phone photos. |
| Survey | `survey.html`, `js/survey.js` | Made for touch. It opens on the framing line ("Where is technology taking the Netherlands?", the `frame` field of the content file, which may change per event) with one short sentence (four questions, a prediction and not a wish), then four questions on a five-step scale, each on two lines labelled "Today" and "Prediction"; the meaning of a chosen step shows under its line. Then the feeling, "How do you feel about it?", five stops from worried to hopeful with words on the two ends only, tapped like the questions (since 6 Dec it replaces the years question, 5 to 30 years; the wording matches the paper card). Then one closing question, "Is this where you want it to go?" (yes, partly, no), kept with the card and printed on the receipt. Then one last step: consent (required), one line of reasoning and a "tip" of data (how long they have lived in the country, how much they work with digital technology), both optional. Then the receipt on its own screen. |
| Scenarios | `scenarios.html`, `js/scenarios.js` | The five ready-made predictions from the content file, chosen with a row of chips at the top: two scenarios from the zine, and the two edges and the middle of the scale. Each can be opened as an example receipt. |
| About | `about.html` | The project description as written for the ThingsCon website, then the three questions of the research as a table, the three rules behind the scenario text, and a data policy, a disclaimer and terms of use in plain words. |

## Look

A plain navigation column on the left (on top on a phone) with four sections and one wide working area. One kind
of information and one clear action per screen. Type and marks follow the receipt: one
monospace face, no colour, dark by default (the small half dot in the navigation switches to
light). Today is a big halftone dot, the prediction a small solid dot.

Quiet keyboard helpers on the Survey page: Enter = the main action, Esc = back, 1 to 5 = choose a step.

## Another country

The country, the question line and the four "already happening" lines sit together at the top of
`js/content.js`. Change them there and the survey, the receipt and the pages follow. Three places
still name the country by hand: the two page descriptions in the `<head>` of `index.html` and
`survey.html`, and the author's own project description on the About page.

## Where things live

- `js/content.js` is the single content source: the four questions, the 20 step descriptions (five steps per question), the
  price lines, the feeling question, the ready-made answers and the take-home questions. Site, receipt
  and paper card all read it. Edit text there and nowhere else.
- `js/compose.js` assembles the scenario text from the chosen steps by a fixed rule, and generates
  a card's name from the price of its biggest move. Nothing is generated while a visitor answers,
  and there is no network call.
- `js/receipt.js` builds the receipt: 32 characters per line, plain ASCII, for a 58 mm thermal
  printer. On screen it is one unbroken strip; it prints through the browser's print dialog.
- `js/scale.js` is the five-dot control for the questions and the feeling; `js/pattern.js` draws an answer as five labelled rows.
- `js/store.js` keeps answers in the browser (localStorage) and handles the JSON file.
- `js/invented.js` holds made-up cards so Explore is not empty before there are visitors. The
  page labels them as invented.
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
