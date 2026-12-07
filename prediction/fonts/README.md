# The site's typefaces (7 Dec 2026)

**Geist with Geist Mono** (Maks, 7 Dec 2026). Two files, both served from this folder; no page asks
a font server for anything. In use on the website's wall (`wall.html`), the first page in the new
look; the families are named in `../css/tokens.css`.

Both are under the SIL Open Font License 1.1: free to use, embed and self-host. The licence text
travels with the files (`licences/`).

| File | Family | Version | Weights | Size | From |
|---|---|---|---|---|---|
| `geist-latin-wght.woff2` | Geist (variable) | 1.800 | 300 to 700 | 34,224 B | github.com/google/fonts, `ofl/geist` |
| `geist-mono-latin-wght.woff2` | Geist Mono (variable) | 1.701 | 400 to 600 | 26,640 B | github.com/google/fonts, `ofl/geistmono` |

## What was done to them

Both are subsets made on 7 Dec 2026 from the upstream TTF files with `subset-font` 2.10.0
(harfbuzz), written as woff2, hinting dropped. Kept: Basic Latin, Latin-1, Latin Extended-A, the
dashes and quotes (U+2010 to 2027, 2030 to 203A), the arrows (U+2190 to 2199), the minus (2212), the
euro (20AC), the bullet (2022) and the two dots the site uses (25CB, 25CF). No italics.

The Google and Fontsource "latin" subsets leave out the arrow (U+2192), which the site uses on its
buttons; that is why these were cut from the full files.

Both files are in the offline list (`/sw.js`).
