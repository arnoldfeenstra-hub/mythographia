import { buildIndex, shortestPath, tidyExtract, NODE_TYPES, FAMILIES, familyOf } from './model.js';
import { t, getLang, setLang, content, assignNames, applyStatic } from './i18n.js';
import { createGraphView } from './graph-view.js';
import { createTimelineView } from './timeline-view.js';

const $ = (s) => document.querySelector(s);
const statusEl = $('#status');

// ---- theme ----------------------------------------------------------------------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
const savedTheme = store.get('mythographia-theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
setLang(getLang());
applyStatic();

// ---- load -----------------------------------------------------------------------
let data;
try {
  const res = await fetch('/api/graph');
  if (!res.ok) throw new Error(t('status.answered', { status: res.status }));
  data = await res.json();
} catch (err) {
  statusEl.textContent = `${t('status.unreachable')} ${err.message}`;
  const retry = Object.assign(document.createElement('button'), { className: 'primary', textContent: t('status.retry') });
  retry.addEventListener('click', () => location.reload());
  statusEl.append(retry);
  statusEl.classList.add('error');
  throw err;
}
if (!data.nodes?.length) {
  statusEl.textContent = t('status.empty');
  throw new Error('empty graph');
}
const index = buildIndex(data);
assignNames(index.nodes);
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const subtype = (n) => t(`type.${n.type}`);
const relLabel = (step) => t(`rel.${step.rel}.${step.dir === 1 ? 'f' : 'b'}`);
const isStory = (n) => familyOf(n) === 'event';
const swatch = (n) => `<span class="swatch ${isStory(n) ? 'event' : ''}" style="--c: var(--${familyOf(n)})"></span>`;
const genLabel = (n) => (n.generation == null ? '' : ` · ${t('gen')} ${n.generation.toFixed(1)}`);

function renderStamp() {
  $('#data-stamp').textContent = t('stamp', { nodes: index.nodes.length, edges: index.edges.length })
    + (data.meta?.ingestedAt ? ` · ${t('fetched', { date: new Date(data.meta.ingestedAt).toISOString().slice(0, 10) })}` : '');
}
function renderFooter() {
  const a = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
  const links = {
    wp: a('https://en.wikipedia.org/', t('wp.name')),
    nlwp: a('https://nl.wikipedia.org/', t('nlwp.name')),
    cc: a('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'),
    commons: a('https://commons.wikimedia.org/', 'Wikimedia Commons'),
  };
  $('#foot-long').innerHTML = `<strong>${escapeHtml(t('foot.sources'))}</strong> ${t('foot.long', links)}`;
  $('#foot-short').innerHTML = t('foot.short', { ...links, wp: a('https://wikipedia.org/', t('wp.short')) });
}
renderStamp();
renderFooter();

// ---- state ----------------------------------------------------------------------
let view = 'graph';
let selected = null;

// ---- views ----------------------------------------------------------------------
const hover = $('#hovercard');
function showHover(id, x, y, host) {
  if (!id) { hover.hidden = true; return; }
  const n = index.byId.get(id);
  // The URL is already percent-encoded by Commons; only quotes could end url('…').
  const img = n.image?.thumb ? n.image.thumb.replace(/\/\d+px-/, '/330px-').replace(/'/g, '%27') : null;
  hover.innerHTML = `
    ${img ? `<div class="poster" style="background-image:url('${escapeHtml(img)}')"></div>` : ''}
    <div class="inner">
      <div class="kicker">${swatch(n)} ${escapeHtml(subtype(n))}${escapeHtml(genLabel(n))}</div>
      <h3>${escapeHtml(n.name)}</h3>
      ${content(n).description ? `<p>${escapeHtml(content(n).description)}</p>` : ''}
      <p class="meta">${escapeHtml(t('ties', { n: index.degree.get(id) }))}${n.image?.artist ? ` · ${escapeHtml(t('image'))}: ${escapeHtml(n.image.artist)}` : ''}</p>
    </div>`;
  hover.hidden = false;
  const stage = $('#stage').getBoundingClientRect();
  const hostRect = host.getBoundingClientRect();
  const w = 240;
  const h = hover.offsetHeight;
  let left = hostRect.left - stage.left + x + 18;
  let top = hostRect.top - stage.top + y - 20;
  if (left + w > stage.width - 12) left = left - w - 36;
  if (top + h > stage.height - 12) top = stage.height - h - 12;
  hover.style.left = `${Math.max(8, left)}px`;
  hover.style.top = `${Math.max(8, top)}px`;
}

const graph = createGraphView({
  canvas: $('#graph-canvas'),
  index,
  onHover: (id, x, y) => showHover(id, x, y, $('#graph-canvas')),
  onSelect: (id) => select(id),
  onExpand: (id) => {
    graph.expand(id);
    select(id, { fly: false });
  },
});
graph.showCore();
statusEl.classList.add('done');
setTimeout(() => graph.fitAll(1200), 900);

let timeline = null;
function ensureTimeline() {
  if (timeline) return timeline;
  timeline = createTimelineView({
    svgEl: $('#timeline-svg'), scrubEl: $('#scrub'), labelEl: $('#scrub-label'), playEl: $('#play'), index,
    onHover: (id, x, y) => showHover(id, x, y, $('#timeline-svg')),
    onSelect: (id) => select(id),
  });
  return timeline;
}

function setView(next, { push = true } = {}) {
  view = next;
  for (const b of document.querySelectorAll('.views button')) b.setAttribute('aria-pressed', String(b.dataset.view === next));
  $('#graph-view').hidden = next === 'timeline';
  $('#timeline-view').hidden = next !== 'timeline';
  $('#path-panel').hidden = next !== 'path';
  $('#legend').hidden = next !== 'graph';
  const wide = window.innerWidth > 760;
  graph.setInsetLeft(next === 'path' && wide ? $('#path-panel').offsetWidth + 24 : 0);
  if (next === 'path') graph.setInsetBottom(wide ? 0 : $('#stage').offsetHeight * 0.52);
  document.body.dataset.view = next;
  hover.hidden = true;
  if (next === 'timeline') {
    const t = ensureTimeline();
    requestAnimationFrame(() => {
      t.setInsetRight(selected && window.innerWidth > 760 ? detail.offsetWidth + 16 : 0);
      t.layout();
      t.select(selected);
    });
  } else {
    graph.setPath(null);
    // Not on touch screens: the keyboard would cover the panel straight away.
    if (next === 'path' && !pathEnds.from && window.matchMedia('(hover: hover)').matches) $('#path-from').focus();
  }
  if (push) writeHash();
}
for (const b of document.querySelectorAll('.views button')) b.addEventListener('click', () => setView(b.dataset.view));

// ---- detail panel ----------------------------------------------------------------
const detail = $('#detail');
const REL_GROUPS = [
  ['group.parents', (s) => s.rel === 'parent' && s.dir === -1],
  ['group.children', (s) => s.rel === 'parent' && s.dir === 1],
  ['group.consorts', (s) => s.rel === 'consort'],
  ['group.siblings', (s) => s.rel === 'sibling'],
  ['group.appears', (s) => s.rel === 'participant' && s.dir === 1],
  ['group.featuring', (s) => s.rel === 'participant' && s.dir === -1],
  ['group.linked', (s) => s.rel === 'associated'],
];

function renderDetail(id) {
  if (!id) { detail.hidden = true; graph.setInsetRight(0); graph.setInsetBottom(0); timeline?.setInsetRight(0); return; }
  const n = index.byId.get(id);
  const c = content(n);
  const paras = (c.extract || '').split(/\n+/).filter(Boolean).map(tidyExtract);
  const img = n.image;
  const steps = [...index.adj.get(id)].sort((a, b) => index.byId.get(a.id).name.localeCompare(index.byId.get(b.id).name, getLang()));
  const groups = REL_GROUPS.map(([label, test]) => {
    const seen = new Set();
    const items = steps.filter(test).filter((s) => !seen.has(s.id) && seen.add(s.id));
    if (!items.length) return '';
    return `<h4>${escapeHtml(t(label))}</h4><ul>${items.map((s) => {
      const m = index.byId.get(s.id);
      return `<li><button data-go="${escapeHtml(m.id)}">${swatch(m)}${escapeHtml(m.name)}</button></li>`;
    }).join('')}</ul>`;
  }).join('');
  const revUrl = c.revision ? `https://${c.lang}.wikipedia.org/w/index.php?oldid=${c.revision}` : c.url;
  const srcLink = `<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener" lang="${c.lang}">${escapeHtml(c.title)}</a>`;
  const rev = c.revision ? ` (<a href="${escapeHtml(revUrl)}" target="_blank" rel="noopener">${escapeHtml(t('revision', { n: c.revision }))}</a>)` : '';
  detail.innerHTML = `
    <button class="icon-btn close" aria-label="${escapeHtml(t('close'))}">×</button>
    ${img ? `<figure>
      <img src="${escapeHtml(img.thumb)}" alt="${escapeHtml(img.title || n.name)}" referrerpolicy="no-referrer" />
      <figcaption>${[img.title, img.artist, img.date].filter(Boolean).map(escapeHtml).join(' · ')}
        · <a href="${escapeHtml(img.page)}" target="_blank" rel="noopener">${escapeHtml(img.license || t('img.license'))}, Wikimedia Commons</a></figcaption>
    </figure>` : ''}
    <div class="body">
      <div class="kicker">${swatch(n)} ${escapeHtml(subtype(n))}${escapeHtml(genLabel(n))}</div>
      <h2 tabindex="-1">${escapeHtml(n.name)}</h2>
      ${c.fallback ? `<p class="fallback">${escapeHtml(t('fallback'))}</p>` : ''}
      ${c.description ? `<p class="desc" lang="${c.lang}">${escapeHtml(c.description)}</p>` : ''}
      <div class="extract" lang="${c.lang}">${paras.slice(0, 1).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
        <div class="rest" hidden>${paras.slice(1).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>
        ${paras.length > 1 ? `<button class="more">${escapeHtml(t('more'))}</button>` : ''}</div>
      ${c.funFact ? `<div class="fact" lang="${c.lang}"><h4>${escapeHtml(t('factFrom', { section: c.funFact.section }))}</h4><p>${escapeHtml(c.funFact.text)}</p></div>` : ''}
      <div class="rels">${groups}</div>
      <div class="actions">
        ${view !== 'timeline' ? `<button class="chip" data-act="expand"${graph.hiddenTies(id) ? '' : ' disabled'}>${escapeHtml(t('act.expand'))}${graph.hiddenTies(id) ? ` (+${graph.hiddenTies(id)})` : ''}</button>` : `<button class="chip" data-act="web">${escapeHtml(t('act.web'))}</button>`}
        ${view !== 'timeline' ? `<button class="chip" data-act="timeline">${escapeHtml(t('act.timeline'))}</button>` : ''}
        <button class="chip" data-act="from">${escapeHtml(t('act.from'))}</button>
      </div>
      <p class="src">${t('source', { link: srcLink, wiki: escapeHtml(t(`wiki.${c.lang}`)), rev })}</p>
    </div>`;
  // Wikimedia turns requests away when they come fast ("try again in 10 s").
  // Try twice more, unseen; a portrait that never loads takes its frame with it.
  const picture = detail.querySelector('figure img');
  const waits = [2500, 11000];
  picture?.addEventListener('error', () => {
    if (!waits.length) { picture.closest('figure').hidden = true; return; }
    picture.style.visibility = 'hidden';
    setTimeout(() => { picture.src = img.thumb; }, waits.shift());
  });
  picture?.addEventListener('load', () => { picture.style.visibility = ''; });
  detail.hidden = false;
  detail.scrollTop = 0;
  const wide = window.innerWidth > 760;
  graph.setInsetRight(wide ? detail.offsetWidth + 16 : 0);
  graph.setInsetBottom(wide ? 0 : detail.offsetHeight + 8);
  timeline?.setInsetRight(wide ? detail.offsetWidth + 16 : 0);
}

detail.addEventListener('click', (ev) => {
  const t = ev.target.closest('button');
  if (!t) return;
  if (t.classList.contains('close')) return select(null);
  if (t.classList.contains('more')) {
    detail.querySelector('.rest').hidden = false;
    t.remove();
    return;
  }
  if (t.dataset.go) return goTo(t.dataset.go);
  const act = t.dataset.act;
  if (act === 'expand') { graph.expand(selected); renderDetail(selected); graph.flyTo(selected, { k: 1.3 }); }
  if (act === 'timeline') setView('timeline');
  if (act === 'web') { setView('graph'); goTo(selected); }
  if (act === 'from') {
    pathEnds.from = selected;
    $('#path-from').value = index.byId.get(selected).name;
    setView('path');
    $('#path-to').focus();
  }
});

function select(id, { fly = true } = {}) {
  selected = id;
  graph.setFocus(id);
  renderDetail(id);
  timeline?.select(id);
  if (id && fly && view !== 'timeline') {
    if (!graph.onStage(id)) graph.expand(id);
    setTimeout(() => graph.flyTo(id), graph.onStage(id) ? 0 : 450);
  }
  writeHash();
}

// Arriving at a figure from anywhere but the canvas (search, a link in the panel,
// the address bar) brings its whole neighbourhood on stage.
function goTo(id) {
  const fromPanel = detail.contains(document.activeElement) || document.activeElement === $('#search');
  if (view === 'path') setView('graph');
  if (view === 'graph') {
    unhide([id]);
    graph.expand(id);
  }
  select(id);
  // The control that was used is gone now; keep the keyboard where the reader is.
  if (fromPanel) detail.querySelector('h2')?.focus({ preventScroll: true });
}

// ---- legend / filters ------------------------------------------------------------
const hidden = new Set();
function renderLegend() {
  const counts = new Map();
  for (const n of index.nodes) counts.set(familyOf(n), (counts.get(familyOf(n)) || 0) + 1);
  $('#legend').innerHTML = `<h3>${escapeHtml(t('legend.title'))}</h3><div class="fam">${Object.keys(FAMILIES).filter((key) => counts.get(key)).map((key) => `
    <button data-fam="${key}" aria-pressed="${!hidden.has(key)}" title="${escapeHtml(Object.entries(NODE_TYPES).filter(([, v]) => v.family === key).map(([k]) => t(`type.${k}`)).join(', '))}">
      <span class="swatch ${key === 'event' ? 'event' : ''}" style="--c: var(--${key})"></span>${escapeHtml(t(`family.${key}`))} <span style="color:var(--muted)">${counts.get(key) || 0}</span>
    </button>`).join('')}</div>
    <div class="edge-key"><span><i></i>${escapeHtml(t('edge.parentage'))}</span><span><i class="dash"></i>${escapeHtml(t('edge.appears'))}</span><span><i class="faint"></i>${escapeHtml(t('edge.linked'))}</span></div>`;
}
renderLegend();
// A filter must not swallow what the reader just asked to see.
function unhide(ids) {
  const before = hidden.size;
  for (const id of ids) hidden.delete(familyOf(index.byId.get(id)));
  if (hidden.size === before) return;
  graph.setHiddenFamilies(hidden);
  renderLegend();
}
$('#legend').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-fam]');
  if (!b) return;
  const f = b.dataset.fam;
  hidden.has(f) ? hidden.delete(f) : hidden.add(f);
  if (hidden.size === Object.keys(FAMILIES).length) hidden.delete(f);
  graph.setHiddenFamilies(hidden);
  renderLegend();
});

$('#show-all').addEventListener('click', (ev) => {
  const all = !graph.isShowingAll();
  all ? graph.showAll() : graph.showCore();
  ev.target.textContent = all ? t('fewer') : t('showAll');
  ev.target.setAttribute('aria-pressed', String(all));
  setTimeout(() => graph.fitAll(1100), 700);
});
$('#reset-view').addEventListener('click', () => { select(null); graph.fitAll(900); });

// ---- search --------------------------------------------------------------------
const titles = index.nodes.map((n) => ({
  n,
  keys: [...new Set([n.title, n.i18n?.nl?.title].filter(Boolean).map(fold))],
  desc: fold([n.description, n.i18n?.nl?.description].filter(Boolean).join(' ')),
}));
function search(q, { people = false } = {}) {
  const f = fold(q.trim());
  if (!f) return [];
  const out = [];
  for (const entry of titles) {
    if (people && isStory(entry.n)) continue;
    let s = 0;
    for (const key of entry.keys) {
      if (key.startsWith(f)) s = Math.max(s, 4);
      else if (key.split(/[\s(]+/).some((w) => w.startsWith(f))) s = Math.max(s, 3);
      else if (key.includes(f)) s = Math.max(s, 2);
    }
    if (!s && f.length > 3 && entry.desc.includes(f)) s = 1;
    if (s) out.push({ n: entry.n, s: s * 1000 + (index.degree.get(entry.n.id) || 0) });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.n);
}

function attachSearch(input, list, onPick, opts) {
  let items = [];
  let active = 0;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const render = () => {
    list.innerHTML = items.map((n, i) => `<li role="option" id="${list.id}-${i}" data-id="${escapeHtml(n.id)}" aria-selected="${i === active}">
      ${swatch(n)}<span class="name">${highlight(n.name, input.value)}</span><span class="sub">${escapeHtml(subtype(n))}</span></li>`).join('');
    list.hidden = !items.length;
    list.dataset.owner = input.id;
    input.setAttribute('aria-expanded', String(!list.hidden));
    if (items.length) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  input.addEventListener('input', () => { items = search(input.value, opts); active = 0; render(); });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); render(); ev.preventDefault(); }
    else if (ev.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); ev.preventDefault(); }
    else if (ev.key === 'Enter' && items[active]) { pick(items[active]); ev.preventDefault(); }
    else if (ev.key === 'Escape') { close(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(() => {
    if (list.dataset.owner === input.id && document.activeElement !== input) close();
  }, 150));
  list.addEventListener('pointerdown', (ev) => {
    const li = ev.target.closest('li');
    if (li && list.dataset.owner === input.id) { ev.preventDefault(); pick(index.byId.get(li.dataset.id)); }
  });
  function pick(n) {
    close();
    items = [];
    onPick(n, input);
  }
}
function highlight(title, q) {
  const f = fold(q.trim());
  const i = fold(title).indexOf(f);
  if (!f || i < 0) return escapeHtml(title);
  return `${escapeHtml(title.slice(0, i))}<mark>${escapeHtml(title.slice(i, i + f.length))}</mark>${escapeHtml(title.slice(i + f.length))}`;
}

attachSearch($('#search'), $('#search-results'), (n, input) => {
  input.value = '';
  goTo(n.id);
  input.blur();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === '/' && document.activeElement.tagName !== 'INPUT') { ev.preventDefault(); $('#search').focus(); }
  if (ev.key === 'Escape' && document.activeElement.tagName !== 'INPUT') select(null);
});

// ---- six degrees ---------------------------------------------------------------
const pathEnds = { from: null, to: null };
let pathTimers = [];
for (const key of ['from', 'to']) {
  const input = $(`#path-${key}`);
  attachSearch(input, $('#path-suggest'), (n) => {
    pathEnds[key] = n.id;
    input.value = n.name;
    if (key === 'from' && !pathEnds.to) $('#path-to').focus();
    else if (pathEnds.from && pathEnds.to) runPath();
  }, { people: true });
  input.addEventListener('input', () => (pathEnds[key] = null));
  input.addEventListener('focus', () => {
    const list = $('#path-suggest');
    list.style.top = `${input.offsetTop + input.offsetHeight + 4}px`;
  });
}
$('#path-go').addEventListener('click', runPath);
$('#path-random').addEventListener('click', () => {
  const pool = index.nodes.filter((n) => !isStory(n) && index.degree.get(n.id) >= 2);
  for (let tries = 0; tries < 50; tries++) {
    const a = pool[Math.floor(Math.random() * pool.length)];
    const b = pool[Math.floor(Math.random() * pool.length)];
    const p = a !== b && shortestPath(index, a.id, b.id, pathOpts());
    if (p && p.length >= 4) {
      pathEnds.from = a.id;
      pathEnds.to = b.id;
      $('#path-from').value = a.name;
      $('#path-to').value = b.name;
      return runPath();
    }
  }
});
const pathOpts = () => ($('#family-only').checked ? { exclude: new Set(['participant', 'associated']) } : {});

function runPath() {
  const out = $('#path-result');
  pathTimers.forEach(clearTimeout);
  pathTimers = [];
  if (!pathEnds.from || !pathEnds.to) {
    out.innerHTML = `<li class="on note">${escapeHtml(t('path.choose'))}</li>`;
    return;
  }
  const p = shortestPath(index, pathEnds.from, pathEnds.to, pathOpts());
  if (!p) {
    out.innerHTML = `<li class="on note">${escapeHtml(t($('#family-only').checked ? 'path.noneFamily' : 'path.none'))}</li>`;
    graph.setPath(null);
    writeHash();
    return;
  }
  const ids = p.map((s) => s.id);
  select(null);
  if (view !== 'path') setView('path', { push: false });
  unhide(ids);
  const added = graph.reveal(ids, ids[0]);
  const deg = ids.length - 1;
  out.innerHTML = p.map((s, i) => `
    ${i ? `<li class="rel" data-i="${i}">${escapeHtml(relLabel(s.via))}</li>` : ''}
    <li data-i="${i}"><button class="node" data-go="${escapeHtml(s.id)}">${swatch(index.byId.get(s.id))} ${escapeHtml(index.byId.get(s.id).name)}</button></li>`).join('')
    + `<li class="note" data-i="${deg}">${escapeHtml(deg === 1 ? t('path.degree') : t('path.degrees', { n: deg }))}</li>`;
  const start = () => {
    // the detail panel's insets are gone by now; a phone keeps the docked panel's
    if (window.innerWidth <= 760) graph.setInsetBottom($('#path-panel').offsetHeight + 8);
    graph.fitTo(ids, { duration: 900, pad: window.innerWidth <= 760 ? 44 : 80 });
    pathTimers.push(setTimeout(() => {
      graph.setPath(ids);
      const hop = graph.pathDuration([0, 1]);
      for (const li of out.querySelectorAll('li')) {
        const i = Number(li.dataset.i);
        pathTimers.push(setTimeout(() => li.classList.add('on'), Math.max(0, i - (li.classList.contains('rel') ? 0.5 : 0)) * hop));
      }
    }, 950));
  };
  pathTimers.push(setTimeout(start, added ? 700 : 0));
  writeHash();
}
$('#path-result').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-go]');
  if (b) { setView('graph'); goTo(b.dataset.go); }
});

// ---- theme toggle ----------------------------------------------------------------
$('#theme-toggle').addEventListener('click', () => {
  const dark = getComputedStyle(document.documentElement).getPropertyValue('color-scheme').trim() === 'dark';
  const next = dark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('mythographia-theme', next);
  graph.refreshTheme();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => graph.refreshTheme());

// ---- language toggle -------------------------------------------------------------
function renderLangToggle() {
  for (const b of document.querySelectorAll('.lang-toggle button')) b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
}
renderLangToggle();
for (const b of document.querySelectorAll('.lang-toggle button')) {
  b.addEventListener('click', () => {
    if (b.dataset.lang === getLang()) return;
    setLang(b.dataset.lang);
    assignNames(index.nodes);
    applyStatic();
    renderLangToggle();
    renderLegend();
    renderStamp();
    renderFooter();
    $('#show-all').textContent = graph.isShowingAll() ? t('fewer') : t('showAll');
    for (const k of ['from', 'to']) if (pathEnds[k]) $(`#path-${k}`).value = index.byId.get(pathEnds[k]).name;
    if (selected) renderDetail(selected);
    graph.refreshLabels();
    timeline?.refreshText();
    if (view === 'path' && pathEnds.from && pathEnds.to && $('#path-result').children.length) runPath();
    hover.hidden = true;
  });
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (!selected || view === 'timeline') return;
    renderDetail(selected);
    graph.flyTo(selected, { duration: 500 });
  }, 250);
});

// ---- routing -------------------------------------------------------------------
// Every place you can stand has an address, so Back retraces a wander and a link
// can be shared. Several changes in one gesture make one history entry.
let restoring = false;
let hashQueued = false;
function currentHash() {
  if (view === 'path' && pathEnds.from && pathEnds.to) return `#path/${pathEnds.from}/${pathEnds.to}`;
  return selected ? `#${view}/${selected}` : `#${view}`;
}
function writeHash() {
  if (hashQueued) return;
  hashQueued = true;
  const replace = restoring;
  queueMicrotask(() => {
    hashQueued = false;
    const h = currentHash();
    document.title = selected ? `${index.byId.get(selected).name} · Mythographia` : 'Mythographia';
    if (location.hash === h || (!location.hash && h === '#graph')) return;
    history[replace ? 'replaceState' : 'pushState'](null, '', h);
  });
}
function readHash(settle) {
  const [v, a, b] = location.hash.slice(1).split('/').map(decodeURIComponent);
  const next = ['timeline', 'path'].includes(v) ? v : 'graph';
  restoring = true;
  if (next === 'path' && index.byId.has(a) && index.byId.has(b)) {
    pathEnds.from = a;
    pathEnds.to = b;
    $('#path-from').value = index.byId.get(a).name;
    $('#path-to').value = index.byId.get(b).name;
    setView('path', { push: false });
    setTimeout(runPath, settle);
  } else {
    if (next !== view) setView(next, { push: false });
    if (index.byId.has(a)) setTimeout(() => { restoring = true; goTo(a); restoring = false; }, settle);
    else if (selected) select(null);
  }
  restoring = false;
}
window.addEventListener('popstate', () => readHash(0));
readHash(1300);

// Hooks for the Playwright QA script (read-only views of state).
window.__myth = {
  index,
  graph,
  get timeline() { return timeline; },
  shortestPath: (a, b, o) => shortestPath(index, a, b, o),
  familyOf,
  posterOf(id) {
    showHover(id, 0, 0, $('#graph-canvas'));
    const url = hover.querySelector('.poster')?.style.backgroundImage ?? '';
    hover.hidden = true;
    return url;
  },
  state: () => ({ view, selected, lang: getLang(), pathEnds: { ...pathEnds } }),
};
