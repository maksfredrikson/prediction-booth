// Invented cards, so Explore is not empty before the booth has visitors.
// They are made up, not answers from real people, and the page labels them as invented.
// Marks are on the five-step scale; the third number is the stop on the years slider (1 = 5 years, 6 = 30 years).
const rows = [
  [[2, 3, 2, 4], [4, 4, 4, 4], 3, "every service I use moved online"],
  [[3, 4, 3, 4], [4, 4, 4, 5], 4, "budgets already follow the numbers"],
  [[4, 4, 4, 4], [4, 4, 4, 4], 1, "the country is slower than its plans"],
  [[2, 2, 3, 3], [2, 2, 3, 2], 4, "people around me started sharing tools and childcare"],
  [[4, 4, 4, 4], [4, 5, 4, 5], 2, "an account already decides most things"],
  [[3, 3, 4, 4], [2, 2, 4, 3], 5, "people fall back on what they share"],
  [[2, 2, 2, 2], [4, 4, 4, 4], 6, "the village I know is already half paperwork"],
  [[4, 4, 4, 4], [3, 4, 4, 4], 4, "waiting lists make people call a neighbour"],
  [[3, 3, 3, 3], [3, 4, 3, 3], 3, "everything I need is done by someone I never meet"],
  [[4, 3, 4, 4], [4, 3, 5, 5], 4, "I sign more than I talk"],
  [[2, 4, 3, 3], [2, 4, 3, 4], 2, "city councils already buy forecasts"],
  [[4, 4, 3, 4], [2, 4, 3, 4], 5, "institutions cannot find staff"],
  [[3, 2, 2, 3], [4, 3, 4, 4], 4, "change here is always small and steady"],
  [[4, 4, 4, 5], [5, 5, 5, 5], 3, "there is no brake left"],
  [[4, 4, 4, 4], [2, 2, 2, 2], 6, "trust in systems breaks faster than they can mend it"],
  [[3, 4, 2, 4], [3, 4, 4, 4], 4, "platform work turns every relation into terms"],
  [[2, 3, 3, 2], [3, 3, 3, 4], 3, "even the community garden has a spreadsheet"],
  [[4, 4, 4, 4], [4, 3, 4, 4], 2, "people keep to their own habits more"],
  [[3, 3, 4, 4], [4, 3, 4, 5], 2, "it is not a prediction, it is next year"],
  [[2, 3, 2, 3], [2, 4, 2, 3], 4, "my street still helps, and it got more mixed"],
  [[4, 4, 4, 4], [4, 4, 4, 4], 1, "this country likes things arranged"],
  [[3, 4, 4, 3], [2, 4, 4, 2], 4, "people stop believing the models after each miss"],
  [[4, 4, 4, 4], [4, 4, 4, 4], 1, "coalitions cancel each other out"],
  [[2, 2, 2, 2], [3, 4, 4, 4], 6, "the young move to cities and take contracts with them"]
];

export const INVENTED = rows.map(([today, prediction, years, because], i) => ({
  id: "invented-" + String(i + 1).padStart(2, "0"), invented: true, no: null, at: null,
  today, prediction, years, because
}));
