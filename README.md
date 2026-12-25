# Mythographia

**Live:** https://mythographia-sigma.vercel.app

An explorable atlas of Greek myth: gods, mortals, monsters and the events that bind them,
as a force-directed web, a scrubbable timeline and a "six degrees" pathfinder.

The site deploys to Vercel. The **ingest-deploy-qa** GitHub Actions workflow (manual trigger)
runs the full pipeline: Wikipedia → Neon → Vercel → Playwright QA against the live URL.

## Where the content comes from

Every bio, image, date, relationship and fun fact comes from **English Wikipedia** and
**Wikimedia Commons**. Nothing is written or drawn by AI.

| Field | Source |
|---|---|
| Bio | Lead section of the article, plain text (`prop=extracts&exintro`) |
| Short description | Wikipedia's short description |
| Fun fact | The opening sentences of a named section (Etymology, Epithets, Iconography, …), read from the article's wikitext. Links and markup are converted to their visible text; a sentence containing any other template is skipped rather than patched. Credited to its section. |
| Image | First **public-domain or CC0** picture among: the article's lead or infobox image, inline images whose caption or file name names the figure, and the lead image on the German, French, Italian or Spanish Wikipedia. Maps, charts and family trees are skipped. Artist, date and file page from Commons `extmetadata`; a photo's timestamp is not shown as an artwork's date. |
| Parent / consort / sibling | Infobox parameters (`parents`, `children`, `consort`, `siblings`, …). Without parents in an infobox, the article's "Children of X" categories. |
| Appears in | An event's lead section links to the figure, or the figure's lead links to the event |
| Linked with | Two articles whose lead sections link to each other. A figure with no other tie uses the links in its own lead. |
| Generation (timeline) | *Derived*: a least-squares fit of the parent (+1 generation), consort/sibling (same generation) and event links above. Myth has no calendar, so the axis is relative. Figures outside the main family network stay **unplaced**; nothing is guessed. |

**English / Dutch.** The EN/NL toggle switches the interface language. Dutch *content* is Dutch
Wikipedia's own article on the same subject, reached through the English article's interlanguage
link and stored in `node_i18n`. Nothing is machine-translated. Where no Dutch article exists, the card
says so and shows the English text. Only the interface strings in `public/js/i18n.js` are
hand-translated.

The curated seed list (`ingest/seeds.js`) holds only article titles and a curatorial group.
One-hop expansion adds the infobox family members named most often, typed from Wikipedia's own short
description, or its categories when the description does not say. If neither does, the figure is shown
as *Unclassified*. Pages about a name shared by several people, Roman counterparts, and authors are left out.
Every node stores its revision ID, and the detail card links to that exact revision
(CC BY-SA 4.0 attribution).

**Colour:** 8 hues cannot be told apart once they're scattered across a graph. The palette was
validated all-pairs for colour-vision deficiency, and only 3 hues pass. So colour carries the
family (Gods, Mortals, Monsters), stories (events, bands and famous objects) are ink diamonds, and the subtype (Titan, Olympian,
Hero, …) is always shown in text.

## Setup

```sh
npm install
npm run build              # vendors d3 + self-hosted fonts into public/vendor
```

Put the Neon connection string in `.env.local` as
`DATABASE_URL=…`. It is gitignored and never printed.

```sh
npm run db:schema          # create tables
npm run ingest             # fetch from Wikipedia + Commons, write to Neon (an hour or more when Wikipedia throttles; it resumes from a cache)
npm run ingest -- --out graph.json   # also write the graph JSON
npm run dev                # http://localhost:4173, reads /api/graph from Neon
```

The ingester needs outbound HTTPS to `en.wikipedia.org` and `nl.wikipedia.org`. Behind an HTTP
proxy, run it with `NODE_USE_ENV_PROXY=1` so Node's `fetch` uses `HTTPS_PROXY`. Responses are cached in
`ingest/.cache/` (gitignored), so an interrupted run resumes without re-fetching. Requests are paced
and honour `Retry-After`. Image files load in the browser
from `upload.wikimedia.org`. `ingest/last-report.json` lists seed titles that were missing or
turned out to be disambiguation pages, the pages added by expansion, and pages without a
public-domain image.

## Deploy

```sh
vercel --prod
```

The database is Neon, attached through Vercel's Neon integration (`vercel integration add neon`), which
sets `DATABASE_URL` on the project. All database access, including the ingest's write and
`db:schema`, goes over Neon's HTTPS driver (`@neondatabase/serverless`), so it works where port
5432 is closed. The ingest replaces the previous snapshot in a single transaction. For the workflow, add the
repository secrets `MYTHGRAPH_DATABASE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. `api/graph.js` reads Neon
over HTTP (`@neondatabase/serverless`) and is cached at the edge for a day. A deploy clears that
cache, so redeploy after an ingest to show new data at once.

## Tests and QA

```sh
npm test                   # parser, licence filter, pathfinding and chronology unit tests
npm run qa:fixture         # synthetic stress graph (520 nodes, labelled "Synthetic figure 017")
GRAPH_JSON=qa/fixture-graph.json npm run dev &
npm run qa                 # Playwright: search, hover, expand, frame times, six degrees vs an
                           # independent BFS, timeline scrub/thread/play, dark mode, phone width
QA_URL=https://<deployment>/ npm run qa   # the same checks against a live deployment
```

The fixture is for layout and performance testing only. It is never deployed or stored.
