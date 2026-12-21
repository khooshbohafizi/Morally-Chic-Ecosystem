# The Morally Chic Ecosystem

**What’s the Y Combinator for moral ambition?** This is a public, crowd-sourced map of fellowships, residencies, accelerators and incubators, funding, career programmes and communities for people who want to work on the world’s most important problems. It is by Khooshbo Hafizi (Morally Chic) and is meant to be shared on LinkedIn.

It is separate from the [Ecosystem Atlas](https://khooshbohafizi.github.io/Impact-First-Atlas/). It reuses the Atlas's code, brand and many of its organisations, but nothing in the Atlas folder was changed.

## What's in the folder

```
index.html              page structure
assets/styles.css       brand styling (copied from the Atlas, with additions at the end)
assets/app.js           map, list, search, filters and details panel (vanilla JS)
assets/words.svg        headline words in the brand fonts, drawn as pictures (no font files on the site)
assets/logos/           logos, stored with the site
data/opportunities.json the entries: the single source of truth
data/site.json          type colours, type definitions, author and links
tools/fetch_logos.py    downloads logos for new entries
tools/make_words.swift  redraws assets/words.svg from the font files (kept privately, never upload them)
```

## How the map works

- The map shows six "worlds", one for each type of opportunity: Fellowships, Residencies & hubs, Accelerators & incubators, Funding, Career programmes and Communities. Each world is a floating island with its own castle-style building, holding the logos of its organisations. The floating pauses while you are zoomed in, and switches off on slow devices or when someone's device asks for less motion. Drag to explore, zoom with + / − or pinch, click an island (or pick it under "I'm looking for") to fly in, and click a logo for details. The List view shows everything as plain cards.
- Each entry sits in its **main** `type`. The `also` field lists other types it offers. The "I'm looking for" filters include both, so filtering by Funding also shows, for example, fellowships that come with money.
- A **?** marks an entry where something still needs checking (`evidence_status` is not "Public source reviewed").
- Map / List toggle, location chips, search, and deep links (for example `…/#mc-101`).

## Data rules (the same as the Atlas)

- Every entry has an `about`: a short plain-English summary shown at the top of its details panel.
- Nothing is invented. Every entry links to the public `source` it was checked against, with `checked_on`.
- `who` (eligibility) and `timing` (dates) are filled in only when the source states them. Dates are true as of `checked_on`.
- Only impact-focused opportunities are included: nothing in defence and no general B2B software.
- Entries reused from the Atlas keep their Atlas `id` (`org-0xx`). New entries use `mc-1xx`.

### Adding an entry

Add an object to `organisations` in `data/opportunities.json` with at least `id, name, type, region, geography_evidence, offering, about, source, checked_on, evidence_status`. `region` is one of `London`, `UK`, `Europe`, `International` or `Unverified location`. Then fetch its logo:

```bash
python3 -I tools/fetch_logos.py
```

## Preview locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly from disk won't load the data.

## Live site

https://khooshbohafizi.github.io/Morally-Chic-Ecosystem/

Dates go out of date quickly: update or remove `timing` when a round closes.

## Credits

The map-and-index format is inspired by Lorenzo's [Effective Giving Map](https://experimenzo.github.io/effective-giving-map/). This is an independent implementation with its own data and design.


## Link preview

`assets/share.png` (1200 × 630) is the picture LinkedIn shows with the link.


## Screening rule

No organisation with direct ties to militaries, weapons or defence companies: check owners, main funders, named partners and portfolio before adding one.
