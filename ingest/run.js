// Wikipedia -> Neon ingest.
//
//   npm run ingest                 fetch everything, write to Postgres
//   npm run ingest -- --out f.json also (or with --no-db, only) write the graph JSON
//
// Nothing is generated: text, images, image metadata and relationships are
// all taken from en.wikipedia.org / commons.wikimedia.org responses.

import { writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { writeGraph } from '../lib/db-write.js';
import { queryTitles } from './wiki.js';
import {
  parseInfobox, familyFromInfobox, leadSection, stripRefs, extractLinks, infoboxImage, inlineImagesOf, isPicture,
  imageRecord, funFactFromWikitext, slugify, typeFromDescription, typeFromCategories, parentsFromCategories,
  isNameIndex, namesFigure, normalizeTitle,
} from './parse.js';
import { NOT_PICTURED, PICTURED, SEEDS, WRONG_LINKS } from './seeds.js';
import { computeChronology, familyOf } from '../public/js/model.js';
import { databaseUrl } from '../lib/env.js';
import { toApiGraph } from '../lib/graph.js';

const args = process.argv.slice(2);
const outPath = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const writeDb = !args.includes('--no-db');
const force = args.includes('--force'); // replace the database even if the graph shrank a lot
// A safety limit, not a selection: ties in rank are cut alphabetically, which once
// dropped Lachesis and Phobos but kept lesser names. Keep it above what is eligible.
const MAX_EXPANSION = 400;
// Wikipedias asked for a lead image when the English article has no free one.
const IMAGE_WIKIS = ['de', 'fr', 'it', 'es'];

const report = {
  missing: [], disambiguation: [], duplicates: [], redirected: [], nameIndexes: [], expanded: [], overCap: [],
  skippedExpansion: 0, linkedOneWay: [], isolated: [], noImage: [], imageOfSomeoneElse: [],
};
const log = (...a) => console.log(...a);

// 1. Resolve seed titles to canonical pages -------------------------------
log(`Resolving ${SEEDS.length} seed titles…`);
const seedTitles = SEEDS.map((s) => s.title);
const seedRes = await queryTitles(seedTitles, { prop: 'info|pageprops|description', ppprop: 'disambiguation' });
const nodes = new Map(); // canonical title -> node draft
for (const seed of SEEDS) {
  const canonical = seedRes.resolved.get(seed.title);
  const page = seedRes.pages.get(canonical);
  if (!page || page.missing || page.invalid) { report.missing.push(seed.title); continue; }
  if (page.pageprops && 'disambiguation' in page.pageprops) { report.disambiguation.push(seed.title); continue; }
  if (nodes.has(page.title)) { report.duplicates.push(seed.title); continue; }
  if (page.title !== seed.title) report.redirected.push(`${seed.title} -> ${page.title}`);
  nodes.set(page.title, { title: page.title, type: seed.type, type_source: 'seed', description: page.description ?? null });
}
log(`  ${nodes.size} resolved; missing ${report.missing.length}, disambiguation ${report.disambiguation.length}`);

// 2. Wikitext (infobox, lead links, image candidates) ---------------------
async function fetchWikitext(titles) {
  const { pages } = await queryTitles(titles, { prop: 'revisions', rvprop: 'content|ids', rvslots: 'main' });
  for (const p of pages.values()) {
    const n = nodes.get(p.title);
    const rev = p.revisions?.[0];
    if (n && rev) {
      n.wikitext = rev.slots?.main?.content ?? rev.content ?? '';
      n.revision_id = rev.revid;
    }
  }
}
log('Fetching wikitext…');
await fetchWikitext([...nodes.keys()]);
dropNameIndexes();

// A page about a name shared by several people is not a figure.
function dropNameIndexes() {
  for (const n of [...nodes.values()]) {
    if (!isNameIndex(n.wikitext, n.description)) continue;
    nodes.delete(n.title);
    report.nameIndexes.push(n.title);
  }
}

// 3. One-hop expansion via infobox family links ---------------------------
const mentions = new Map(); // linked title -> how many infoboxes name it
for (const n of nodes.values()) {
  for (const target of new Set(familyFromInfobox(parseInfobox(n.wikitext || '')).map((f) => f.target))) {
    mentions.set(target, (mentions.get(target) || 0) + 1);
  }
}
const unknown = [...mentions.keys()].filter((t) => !nodes.has(t));
log(`Expanding via ${unknown.length} infobox family links…`);
const expRes = await queryTitles(unknown, { prop: 'info|pageprops|description', ppprop: 'disambiguation' });
const eligible = new Map(); // canonical title -> { description, type, weight }
for (const t of unknown) {
  const page = expRes.pages.get(expRes.resolved.get(t));
  if (!page || page.missing || nodes.has(page.title)) continue;
  if (page.pageprops && 'disambiguation' in page.pageprops) continue;
  const type = typeFromDescription(page.description);
  if (!type) { report.skippedExpansion++; continue; }
  const prev = eligible.get(page.title);
  eligible.set(page.title, { description: page.description, type, weight: (prev?.weight || 0) + mentions.get(t) });
}
// Most-mentioned relatives first, so the cap drops the least connected ones.
const ranked = [...eligible].sort((a, b) => b[1].weight - a[1].weight || (a[0] < b[0] ? -1 : 1));
report.overCap = ranked.slice(MAX_EXPANSION).map(([title]) => title);
for (const [title, e] of ranked.slice(0, MAX_EXPANSION)) {
  nodes.set(title, { title, type: e.type, type_source: 'description', description: e.description });
}
await fetchWikitext(ranked.slice(0, MAX_EXPANSION).map(([title]) => title));
dropNameIndexes();
for (const [title] of ranked) {
  const n = nodes.get(title);
  if (!n) continue;
  if (n.type === 'figure') {
    const type = typeFromCategories(n.wikitext);
    if (type) Object.assign(n, { type, type_source: 'category' });
  }
  report.expanded.push(`${title} [${n.type}, ${n.type_source}] — "${n.description}"`);
}
log(`  added ${report.expanded.length}, over the cap ${report.overCap.length}, name indexes dropped ${report.nameIndexes.length}`);

// 4. Lead extracts + page images --------------------------------------------
log('Fetching lead extracts and page images…');
const titles = [...nodes.keys()];
const ex = await queryTitles(
  titles,
  { prop: 'extracts|pageimages|description', exintro: '1', explaintext: '1', exlimit: '20', piprop: 'name', pilimit: '20' },
  20,
);
for (const p of ex.pages.values()) {
  const n = nodes.get(p.title);
  if (!n) continue;
  n.extract = p.extract?.trim() || null;
  n.description = p.description ?? n.description ?? null;
  n.pageimage = p.pageimage ? `File:${normalizeTitle(p.pageimage)}` : null;
}

// 5. Fun facts: verbatim opening of a named section, read from the wikitext
//    already fetched (no extra requests; see funFactFromWikitext).
for (const n of nodes.values()) n.funFact = funFactFromWikitext(n.wikitext || '');
log(`  fun facts for ${[...nodes.values()].filter((n) => n.funFact).length}/${nodes.size} pages`);

// 6. Redirect aliases so links resolve to canonical titles -------------------
log('Resolving redirect aliases…');
const alias = new Map(titles.map((t) => [t, t]));
const rd = await queryTitles(titles, { prop: 'redirects', rdlimit: 'max', rdnamespace: '0', rdprop: 'title' });
for (const p of rd.pages.values()) for (const r of p.redirects || []) alias.set(r.title, p.title);
const resolve = (t) => alias.get(t) ?? null;

// 7. Edges -------------------------------------------------------------------
log('Building edges…');
const edgeMap = new Map();
const addEdge = (s, t, rel, provenance) => {
  if (!s || !t || s === t) return;
  if (WRONG_LINKS.some((pair) => pair.includes(s) && pair.includes(t))) return;
  // consort/sibling are symmetric: store once, ordered
  if (rel === 'consort' || rel === 'sibling' || rel === 'associated') [s, t] = s < t ? [s, t] : [t, s];
  const key = `${s}\u0000${t}\u0000${rel}`;
  if (!edgeMap.has(key)) edgeMap.set(key, { s, t, rel, provenance });
};
const isEvent = (title) => familyOf(nodes.get(title)) === 'event'; // events, bands and objects
const leadLinks = new Map();
for (const n of nodes.values()) {
  const text = n.wikitext || '';
  for (const f of familyFromInfobox(parseInfobox(text))) {
    const other = resolve(f.target);
    if (!other) continue;
    if (isEvent(n.title) || isEvent(other)) continue;
    const prov = `infobox:${f.param}@${n.title}`;
    if (f.rel === 'parent') f.dir === 'in' ? addEdge(other, n.title, 'parent', prov) : addEdge(n.title, other, 'parent', prov);
    else addEdge(n.title, other, f.rel, prov);
  }
  // No parents in an infobox: Wikipedia still files the page under "Children of X".
  if (!isEvent(n.title) && ![...edgeMap.values()].some((e) => e.rel === 'parent' && e.t === n.title)) {
    for (const p of parentsFromCategories(text)) {
      const parent = resolve(p);
      if (parent && !isEvent(parent)) addEdge(parent, n.title, 'parent', `category:Children of ${p}@${n.title}`);
    }
  }
  const links = new Set(extractLinks(leadSection(stripRefs(text))).map(resolve).filter(Boolean));
  links.delete(n.title);
  leadLinks.set(n.title, links);
}
// parent beats consort/sibling for the same pair (e.g. Gaia–Uranus is both);
// keep both, the UI draws one line per pair and lists all relations.
const familyPairs = new Set([...edgeMap.values()].map((e) => [e.s, e.t].sort().join('\u0000')));
for (const [title, links] of leadLinks) {
  for (const other of links) {
    const prov = `lead-link@${title}`;
    if (isEvent(title) && !isEvent(other)) addEdge(other, title, 'participant', prov);
    else if (!isEvent(title) && isEvent(other)) addEdge(title, other, 'participant', prov);
    else if (isEvent(title) && isEvent(other)) addEdge(title, other, 'associated', prov);
    else if (leadLinks.get(other)?.has(title) && !familyPairs.has([title, other].sort().join('\u0000'))) {
      addEdge(title, other, 'associated', `mutual-lead-link@${title}+${other}`);
    }
  }
}
// A figure nobody links back to would float alone. Use the links in its own lead.
const linked = new Set([...edgeMap.values()].flatMap((e) => [e.s, e.t]));
for (const [title, links] of leadLinks) {
  if (linked.has(title)) continue;
  for (const other of [...links].slice(0, 6)) addEdge(title, other, 'associated', `lead-link@${title}`);
  (links.size ? report.linkedOneWay : report.isolated).push(title);
}
log(`  ${edgeMap.size} edges; ${report.isolated.length} figures without any connection`);

// 8. Images: the article's lead image, then inline images that name the figure,
//    then the lead image other Wikipedias use, if it names the figure too: that
//    lead may well show a parent or an old manuscript. Public domain or CC0 only.
log('Checking image licences on Commons…');
const fileRecord = new Map(); // file -> record, or null when unusable
async function checkFiles(files) {
  const todo = [...new Set(files)].filter((f) => !fileRecord.has(f));
  const info = await queryTitles(todo, {
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size',
    iiurlwidth: '500',
    iiextmetadatafilter: 'License|LicenseShortName|Artist|DateTimeOriginal|Credit|ObjectName|ImageDescription',
  });
  for (const f of todo) {
    const rec = imageRecord(info.pages.get(info.resolved.get(f)));
    fileRecord.set(f, rec && rec.width >= 240 ? rec : null);
  }
}
const candidates = new Map([...nodes.values()].map((n) => [n.title, [...new Set(
  [isPicture(n.pageimage) ? n.pageimage : null, infoboxImage(n.wikitext || '')].filter(Boolean),
)]]));
await checkFiles([...candidates.values()].flat());
const pickImages = () => {
  for (const n of nodes.values()) n.image ??= fileRecord.get(candidates.get(n.title).find((c) => fileRecord.get(c))) ?? null;
  return titles.filter((t) => !nodes.get(t).image);
};
let without = pickImages();
for (const t of without) candidates.get(t).push(...inlineImagesOf(nodes.get(t).wikitext || '', t).slice(0, 8));
await checkFiles(without.flatMap((t) => candidates.get(t)));
without = pickImages();
log(`  ${titles.length - without.length}/${titles.length} from the English article`);
for (const wiki of IMAGE_WIKIS) {
  const links = await queryTitles(without, { prop: 'langlinks', lllang: wiki, lllimit: 'max' });
  const local = new Map(); // local title -> English title
  for (const p of links.pages.values()) if (p.langlinks?.[0]) local.set(p.langlinks[0].title, p.title);
  const leads = await queryTitles([...local.keys()], { prop: 'pageimages', piprop: 'name', pilimit: '50', pilicense: 'any' }, 50, wiki);
  const found = [];
  for (const [localTitle, english] of local) {
    const file = leads.pages.get(leads.resolved.get(localTitle))?.pageimage;
    const f = file ? `File:${normalizeTitle(file)}` : null;
    if (isPicture(f)) found.push({ f, english, names: [english, localTitle] });
  }
  await checkFiles(found.map((x) => x.f));
  for (const { f, english, names } of found) {
    const record = fileRecord.get(f);
    if (!record) continue;
    const shown = PICTURED[english]?.includes(f) || (!NOT_PICTURED[english]?.includes(f) && namesFigure(record.about, names));
    if (shown) candidates.get(english).push(f);
    else report.imageOfSomeoneElse.push(`${english}: ${f} (${wiki})`);
  }
  const before = without.length;
  without = pickImages();
  log(`  ${wiki}: +${before - without.length}`);
}
// Last pass for those still without: every other picture in the article that names
// the figure. (The first few on a long page can all be unfree photographs.)
for (const t of without) candidates.get(t).push(...inlineImagesOf(nodes.get(t).wikitext || '', t).slice(8, 48));
await checkFiles(without.flatMap((t) => candidates.get(t)));
without = pickImages();
report.noImage = without;
log(`  ${titles.length - without.length}/${titles.length} nodes have a public-domain image`);

// 8b. Dutch: the same article on nl.wikipedia, reached through the English
//     article's interlanguage link. Dutch text is Dutch Wikipedia's own text;
//     where no Dutch article exists the node simply has none (never translated).
log('Following language links to Dutch Wikipedia…');
const ll = await queryTitles(titles, { prop: 'langlinks', lllang: 'nl', lllimit: 'max' });
const nlOf = new Map();
for (const p of ll.pages.values()) {
  const link = p.langlinks?.find((l) => l.lang === 'nl');
  if (link && nodes.has(p.title)) nlOf.set(p.title, link.title);
}
const nlTitles = [...new Set(nlOf.values())];
const nlEx = await queryTitles(nlTitles, { prop: 'extracts|description', exintro: '1', explaintext: '1', exlimit: '20' }, 20, 'nl');
const nlWt = await queryTitles(nlTitles, { prop: 'revisions', rvprop: 'content|ids', rvslots: 'main' }, 50, 'nl');
for (const [enTitle, nlTitle] of nlOf) {
  const p = nlEx.pages.get(nlEx.resolved.get(nlTitle) ?? nlTitle);
  if (!p || p.missing) continue;
  const rev = nlWt.pages.get(nlWt.resolved.get(nlTitle) ?? nlTitle)?.revisions?.[0];
  nodes.get(enTitle).nl = {
    title: p.title,
    description: p.description ?? null,
    extract: p.extract?.trim() || null,
    funFact: funFactFromWikitext(rev?.slots?.main?.content ?? '', 300, 'nl'),
    revision_id: rev?.revid ?? null,
    wiki_url: `https://nl.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
  };
}
report.nlMissing = titles.filter((t) => !nodes.get(t).nl);
log(`  ${titles.length - report.nlMissing.length}/${titles.length} have a Dutch article`);

// 9. Relative chronology ----------------------------------------------------
const idOf = new Map(titles.map((t) => [t, slugify(t)]));
const edges = [...edgeMap.values()].map((e) => ({ ...e, s: idOf.get(e.s), t: idOf.get(e.t) }));
const chronoNodes = titles.map((t) => ({ id: idOf.get(t), type: nodes.get(t).type }));
const generation = computeChronology(chronoNodes, edges);

const graph = {
  nodes: titles.map((t) => {
    const n = nodes.get(t);
    return {
      id: idOf.get(t), title: t, type: n.type, type_source: n.type_source, description: n.description,
      extract: n.extract, fun_fact: n.funFact?.text ?? null, fun_fact_section: n.funFact?.section ?? null,
      generation: generation.get(idOf.get(t)),
      wiki_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`,
      revision_id: n.revision_id ?? null, image: n.image, nl: n.nl ?? null,
    };
  }),
  edges,
};
const dupIds = titles.length - new Set(idOf.values()).size;
if (dupIds) throw new Error(`${dupIds} slug collisions`);

function i18nRows(list) {
  return list.filter((n) => n.nl).map((n) => ({
    node_id: n.id, lang: 'nl', title: n.nl.title, description: n.nl.description, extract: n.nl.extract,
    fun_fact: n.nl.funFact?.text ?? null, fun_fact_section: n.nl.funFact?.section ?? null,
    wiki_url: n.nl.wiki_url, revision_id: n.nl.revision_id,
  }));
}

if (outPath) {
  const rows = graph.nodes.map((n) => ({ ...n, ...(n.image || {}) }));
  const edgeRows = graph.edges.map((e) => ({ source: e.s, target: e.t, rel: e.rel, provenance: e.provenance }));
  writeFileSync(outPath, JSON.stringify(toApiGraph(rows, edgeRows, new Date().toISOString(), i18nRows(graph.nodes))));
  log(`Wrote ${outPath}`);
}

// 10. Write to Postgres in one transaction (Neon HTTPS driver) ---------------
if (writeDb) {
  log('Writing to Postgres…');
  await writeGraph(neon(databaseUrl()), graph, i18nRows(graph.nodes), report, SEEDS.length, { force });
  log('  committed');
}

writeFileSync(new URL('./last-report.json', import.meta.url), JSON.stringify(report, null, 2));
log(`Done: ${graph.nodes.length} nodes, ${graph.edges.length} edges. Report: ingest/last-report.json`);
