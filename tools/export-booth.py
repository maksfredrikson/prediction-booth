#!/usr/bin/env python3
"""From the booth to the site, offline: write the cards scanned at the booth into the site's data file.

Since 7 Dec the booth's cards normally reach the site live: the card reader pushes each saved card to the
site's Netlify function (server.py --talk-url https://talking.systems --talk-token <BOOTH_KEY>). This
script is the fallback, for when the push did not run (no wifi, no key): the file is what the site shows
when the live feed does not answer, and the feed wins for the same card.

    python3 tools/export-booth.py                      # from ~/PredictionBooth/data/scans.jsonl
    python3 tools/export-booth.py --data <folder>      # another data folder of the card reader
    python3 tools/export-booth.py --url http://127.0.0.1:4420/scans.json   # from the running reader

Writes prediction/cards/thingscon.json in the card reader's own feed format ({updated, count, cards[]},
the same as http://127.0.0.1:4420/scans.json that the projected wall reads), keeping only what the
wall shows: the dots, the feeling, the wish and when the card was scanned.
Left out: the sticker colours (since 7 Dec they are each card's private key on talking.systems/connect:
"We show where your stickers went, never which colours you picked"), the card photos, hand-fix notes,
the reader's notes, the card's signature and image paths. Nothing personal is on a card or in a scan
record (no names, no free text).

Then look at the site locally (README), and commit and push as usual. Standard library only.
"""
import argparse, json, os, sys, urllib.request
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "prediction", "cards", "thingscon.json")


def from_log(folder):
    """scans.jsonl is append-only: a later line with the same id replaces the earlier one;
    {"id": ..., "deleted": true} removes the card."""
    cards = {}
    with open(os.path.join(folder, "scans.jsonl")) as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            if r.get("deleted"):
                cards.pop(r["id"], None)
            else:
                cards[r["id"]] = r
    return list(cards.values())


def from_url(url):
    with urllib.request.urlopen(url, timeout=10) as r:
        return [c for c in json.load(r).get("cards", []) if not c.get("deleted")]


def ok_steps(v, n=5):
    return isinstance(v, list) and len(v) == 4 and all(x is None or (isinstance(x, int) and 1 <= x <= n) for x in v)


def clean(r):
    unsure = []
    for c in r.get("check", []):
        q = str(c).split(".")[0]
        if q.startswith("Q") and q not in unsure:
            unsure.append(q)
    feel = r.get("feel")
    return {
        "id": r["id"], "no": r.get("no"), "source": "booth", "at": r.get("at"), "updated": r.get("updated"),
        "layout": r.get("layout", "feel"),
        "today": r["today"], "prediction": r["prediction"],
        "feel": feel if isinstance(feel, int) and 1 <= feel <= 5 else None,
        "wish": r.get("wish") if r.get("wish") in ("yes", "partly", "no") else None,
        "unsure": unsure,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=os.path.expanduser("~/PredictionBooth/data"), help="the card reader's data folder")
    ap.add_argument("--url", help="read the running reader's feed instead, e.g. http://127.0.0.1:4420/scans.json")
    ap.add_argument("--out", default=OUT, help="where to write (default: the site's prediction/cards/thingscon.json)")
    a = ap.parse_args()

    raw = from_url(a.url) if a.url else from_log(a.data)
    cards, skipped = [], 0
    for r in sorted(raw, key=lambda r: (r.get("no") or 0)):
        if not (ok_steps(r.get("today")) and ok_steps(r.get("prediction"))):
            skipped += 1
            continue
        cards.append(clean(r))

    try:
        with open(OUT) as f:
            head = {k: v for k, v in json.load(f).items() if k not in ("cards", "count", "updated")}
    except (OSError, ValueError):
        head = {"place": "ThingsCon, Amsterdam", "date": "11 Dec 2026"}
    head["what"] = "The cards scanned at the booth at ThingsCon, Amsterdam, 11 Dec 2026, written from the booth's scans by tools/export-booth.py."
    out = {**head, "updated": max([c["updated"] or "" for c in cards] + [""]) or datetime.now().astimezone().isoformat(timespec="seconds"),
           "count": len(cards), "cards": cards}
    with open(a.out, "w") as f:
        f.write(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(f"{len(cards)} cards written to {os.path.relpath(a.out, ROOT)}" + (f" ({skipped} without four answers left out)" if skipped else ""))


if __name__ == "__main__":
    sys.exit(main())
