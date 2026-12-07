// Where the survey answers and the talk replies go: the site's own Netlify functions
// (netlify/functions/talk.mjs, since 7 Dec), on the same address as the page, so nothing crosses to
// another server. Empty means not connected: the pages say so and send nothing. That is the case on
// GitHub Pages (no functions) and on a plain local server such as python3 -m http.server.
//   talking.systems, www.talking.systems, *.netlify.app: connected
//   localhost:8888 (netlify dev): connected, with local test data
const h = location.hostname;
const NETLIFY = /^(www\.)?talking\.systems$/.test(h) || h.endsWith(".netlify.app")
  || ((h === "localhost" || h === "127.0.0.1") && location.port === "8888");
export const API = NETLIFY ? location.origin : "";
