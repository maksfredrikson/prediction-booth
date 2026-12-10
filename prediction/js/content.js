// The single content source for the site and the paper card (paper/card.html).
// Five steps on every scale.
// Since 8 Dec (Maks: "find the statements card wording in the print set, and apply to site's
// pages") the site uses the STATEMENTS card's wording, from the print set
// (s3/prototypes/thingscon-card/statements.js): each question is a statement, answered on one
// five-level scale, Disagree to Agree, printed once. Each statement names the old right pole, so a
// dot further right means the same thing as before and no stored answer is remapped.
// Per question: q = the statement, l / r = the scale's ends, steps = the five level words (what
// a step says when it is read back). The question wording of 26 Nov is kept under `was` (the
// Rotterdam pilot answered it on 2 Dec); its step sentences no longer print, because they do not
// all read right next to a statement.

// ---- The local edition: everything that names the country, in one place --------------
// To run the booth for another country, change these three things and nothing else.
const PLACE = "the Netherlands";
// The question line under the title. Also the first line read when the survey starts.
// 10 Dec (Maks): "Where is technology taking society?", no longer the country by name
const QUESTION = "Where is technology taking society?";
// One line per question of what is already happening in this country (drafts).
const ALREADY = [
  "Some GP practices now sort your request with an app before a person reads it.",
  "Groceries and meals now arrive by app, packed and delivered by people you never meet.",
  "In the childcare benefits scandal, a risk model scored parents by nationality.",
  "A building permit can depend on what the national nitrogen model calculates."
];

// the statements card (print set, statements.js): the scale's ends and its five levels
const SCALE = { l: "Disagree", r: "Agree" };
const LEVELS = ["disagree", "somewhat disagree", "neutral", "somewhat agree", "agree"];
const STATEMENT = { help: "People ask an app before a person.", together: "We depend on people we never meet.",
  place: "Contracts count more than background.", decide: "Numbers settle public decisions." };

export const BOOTH = {
  title: "Prediction Booth",
  variant: "statements",
  scale: SCALE,
  levels: LEVELS,
  gut: "No right answers. Go with your gut.",
  line: QUESTION,
  place: PLACE,
  // The frame: read once, when the survey starts. It is not a question to answer.
  frame: QUESTION,
  steps: 5,
  axes: [
    {
      id: "help", zine: "Community → Society",
      q: "When someone needs help, who answers?",
      l: "People you know: family, neighbours, friends", r: "Systems: services, apps, machines",
      already: ALREADY[0],
      steps: [
        "help comes from people you know",
        "people you know come first, and services fill the gaps",
        "people you know and systems answer equally",
        "systems come first, and people you know fill the gaps",
        "help comes from systems: services, apps, machines"
      ],
      toLeft: "Care becomes personal again, and so does being left out: whoever has no family has nobody.",
      toRight: "Nobody depends on a neighbour's goodwill, and nobody needs to know their neighbour."
    },
    {
      // New on 26 Nov: it replaces "What makes someone belong here?".
      id: "together",
      q: "What holds people together here?",
      l: "Shared rituals", r: "Relying on each other's work",
      already: ALREADY[1],
      steps: [
        "people are held together by shared rituals: the same holidays, habits and stories",
        "shared rituals count most, each other's work a little",
        "shared rituals and relying on each other's work count equally",
        "relying on each other's work leads, and shared rituals count less",
        "people are held together by relying on each other's different work"
      ],
      toLeft: "Less room for people who live differently.",
      toRight: "You depend on people you never meet."
    },
    {
      id: "place", zine: "Status → Contract",
      q: "What decides how you are treated?",
      l: "Who you are and where you come from", r: "What you have signed: contracts, terms, accounts",
      already: ALREADY[2],
      steps: [
        "who you are decides how you are treated",
        "background counts most, agreements a little",
        "background and agreements count the same",
        "agreements count more than background",
        "what you have signed decides how you are treated"
      ],
      toLeft: "People are known, and people are fixed in place.",
      toRight: "Everyone is held to the same terms, and whoever cannot read the terms loses."
    },
    {
      id: "decide", zine: "Tradition → Rationality",
      q: "What settles a public decision?",
      l: "Local experience: how it has always been done here", r: "Models and measurements",
      already: ALREADY[3],
      steps: [
        "things are done as they always were",
        "experience leads, and numbers can adjust it",
        "experience and numbers are weighed equally",
        "numbers lead, and experience is consulted",
        "models and measurements decide everything"
      ],
      toLeft: "Decisions feel like ours, and evidence cannot correct them.",
      toRight: "Decisions can be checked, and nobody who was measured was asked."
    }
  ],
  // The years (5 to 30) are no longer asked on the site since 6 Dec: the feeling question below
  // takes their place. axes5.js has them commented out; here they stay only because the projection
  // wall (js/wall.js) and paper/card.html still read them. Remove once those switch to `feel`.
  time: {
    q: "How soon will it get there?",
    // the site asks the time frame first, before the questions, so it needs its own wording there
    ask: "How far ahead would you like to predict?",
    unit: "years",
    l: "5 years", r: "30 years",
    labels: ["5", "10", "15", "20", "25", "30"],
    phrases: ["in about five years", "in about ten years", "in about fifteen years", "in about twenty years", "in about twenty-five years", "in about thirty years"],
    // the prediction sentence for each stop; {where} is replaced by the chosen steps
    sentences: [
      "You predict that in about five years it will be a country where {where}.",
      "You predict that in about ten years it will be a country where {where}.",
      "You predict that in about fifteen years it will be a country where {where}.",
      "You predict that in about twenty years it will be a country where {where}.",
      "You predict that in about twenty-five years it will be a country where {where}.",
      "You predict that in about thirty years it will be a country where {where}."
    ]
  },
  // Asked after the four questions, where the years were asked until 6 Dec. Five stops, dots only:
  // only the two ends have words. The same as the paper card (axes5.js, `feel`).
  feel: {
    q: "How do you feel about it?",
    stops: 5,
    l: "worried", r: "hopeful"
  },
  // The prediction sentence of a card's text; {where} is replaced by the chosen steps.
  predict: "You predict that it will be a country where {where}.",
  // Asked once, after the prediction: the gap between what a visitor predicts and what they
  // want. Kept with the card. [value kept, label shown]
  wish: {
    q: "Is this where you want it to go?",
    options: [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]]
  },
  // Presets on the 1-5 scale. B and C are the zine's scenarios, their positions rescaled to
  // five steps (on the second question: B = 2, C = 4).
  presets: [
    { name: "Left edge", pred: [1, 1, 1, 1] },
    { name: "Middle", pred: [3, 3, 3, 3] },
    { name: "Right edge", pred: [5, 5, 5, 5] },
    { name: "B · Cooperative society", pred: [1, 2, 2, 2], src: "zine",
      text: "Identity is seasonal. Knowledge as flood. Colour as abundance. Genealogy measured in contribution, not bloodline." },
    { name: "C · Federated agentic state", pred: [4, 4, 4, 4], src: "zine",
      text: "Identity is scalable. The ornament as civic infrastructure. Meaning as a menu item. The world when participation becomes extraction." }
  ],
  // Optional extras on the site ("tip your data"). [value kept with the card, label shown]
  lived: {
    q: "I live in " + PLACE,
    options: [
      ["no", "Not living here"],
      ["lt1", "Less than 1 year"],
      ["1to5", "1 to 5 years"],
      ["gt5", "More than 5 years"],
      ["born", "Born and living here"]
    ]
  },
  tech: {
    q: "How much do you work with digital technology?",
    options: [["daily", "Daily"], ["sometimes", "Sometimes"], ["rarely", "Rarely"]]
  },
  talk: [
    "Who helped you last: a person or a system?",
    "Whose work did you rely on today without meeting them?",
    "Which terms did you accept this year without reading them?",
    "Which decision should never be left to a model?"
  ]
};

// ---- the statements card (8 Dec) -----------------------------------------------------------
// Every question becomes its statement on the one Disagree-Agree scale. The wording of 26 Nov
// stays under `was`, for the record and for the Rotterdam pilot's note.
// lead "" : a step read back on the wall is its level word ("Somewhat agree."), not "A country where ...".
BOOTH.axes.forEach(ax => {
  ax.was = { q: ax.q, l: ax.l, r: ax.r, steps: ax.steps };
  Object.assign(ax, { q: STATEMENT[ax.id], l: SCALE.l, r: SCALE.r, steps: LEVELS, lead: "" });
});
// the fifth row is a statement on the same scale; agree = hopeful, the same direction as the
// feeling row it replaces (worried to hopeful), so the feeling colours keep their meaning
BOOTH.feel.was = { q: BOOTH.feel.q, l: BOOTH.feel.l, r: BOOTH.feel.r };
// the prediction sentence (js/compose.js): the small sticker is "your prediction, where you feel it is going"
BOOTH.predict = "Where it is going, you would {where}.";
Object.assign(BOOTH.feel, { q: "I'm hopeful about where this is going.", l: SCALE.l, r: SCALE.r,
  // what a dot's colour means, in the keys of the walls
  key: "I'm hopeful about where this is going: disagree to agree" });
// a level said back in a sentence, after "you" or "you would": "agree that ...", "neither agree nor disagree that ..."
export const level = (v, statement) => {
  const s = statement.replace(/\.$/, "");
  const said = /^I'm /.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
  return (v === 3 ? "neither agree nor disagree" : LEVELS[v - 1]) + " that " + said;
};
