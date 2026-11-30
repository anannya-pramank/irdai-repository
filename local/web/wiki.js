/* IRDAI Repository — Wikipedia-style front end.
   Data: window.IRDAI_DOCS (data/docs.generated.js, corpus metadata) and the
   local build in data/struct/ (structure.py): _docs.json (clean titles,
   counts, amendment links), _stats.json, _terms.json, _entities.json and one
   <slug>.json per instrument (text, provisions, annotations, pages).
   APIs (local/server.py): /api/search, /api/ask. */
'use strict';

const W = { docs: window.IRDAI_DOCS || {}, sum: {}, stats: null, terms: null, ents: null, struct: {}, s: null };
const NUMK = new Set(['num', 'dec', 'alpha', 'roman', 'cap']);
const TYPE_ORDER = ['Acts', 'Rules', 'Regulations', 'Notifications', 'Master Circulars', 'Circulars', 'Guidelines', 'Orders', 'Notices', 'Exposure Drafts', 'Reports', 'Forms'];
const TYPE_DESC = {
  'Acts': 'statutes enacted by Parliament', 'Rules': 'rules made by the Central Government',
  'Regulations': 'subordinate legislation made by IRDAI', 'Notifications': 'gazette notifications',
  'Master Circulars': 'consolidated circulars on a subject', 'Circulars': 'operational directions issued by IRDAI',
  'Guidelines': 'framework guidance issued by IRDAI', 'Orders': 'orders passed by IRDAI in individual matters, including enforcement and penalty orders (IRDAI listing “Warnings & Penalties”)',
  'Notices': 'administrative notices', 'Exposure Drafts': 'draft instruments published for public consultation',
  'Reports': 'reports of committees and working groups constituted by IRDAI', 'Forms': 'forms and formats prescribed by IRDAI'
};
const ENT_CATS = ['Regulators & government', 'Industry bodies', 'Regulated entities', 'Offices', 'Insurers'];
const REL_LABELS = { repeals: 'Repeals', repealedBy: 'Repealed by', amends: 'Amends', amendedBy: 'Amended by', crossRef: 'Refers to',
  crossRefBy: 'Referred to by', finalises: 'Finalises', finalisedAs: 'Finalised as', withdraws: 'Withdraws', withdrawnBy: 'Withdrawn by',
  modifies: 'Modifies', modifiedBy: 'Modified by', supersedes: 'Supersedes', supersededBy: 'Superseded by', invokes: 'Relies on',
  invokedBy: 'Relied on by', issuedUnder: 'Issued under', enables: 'Instruments issued under it', readWith: 'Read with' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ------------------------------------------------------------- helpers */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) { return null; } }
function fmtDate(iso, short) {
  if (!iso) return '';
  const p = String(iso).slice(0, 10).split('-');
  if (p.length < 3) return iso;
  const m = MONTHS[+p[1] - 1] || '';
  return `${+p[2]} ${short ? m.slice(0, 3) : m} ${p[0]}`;
}
function cleanTitle(t) {
  t = t || '';
  const parts = t.split(/\s+\/\s+|\s+_\s+/).filter(Boolean);
  if (parts.length > 1) t = parts.sort((a, b) => (b.match(/[A-Za-z]/g) || []).length - (a.match(/[A-Za-z]/g) || []).length)[0];
  t = t.replace(/\.pdf\s*(?:\d+(?:\.\d+)?\s*(?:KB|MB))?\s*$/i, '').replace(/\s*\d+(?:\.\d+)?\s*(?:KB|MB)\s*$/i, '');
  // Hindi run straight into the English title ("…के लिएConstitution of …")
  if (/[ऀ-ॿ]/.test(t) && /[A-Za-z]{3}/.test(t)) {
    const m = t.match(/[A-Za-z][^ऀ-ॿ]*$/);
    if (m && m[0].length > 12) t = m[0];
  }
  // old .doc file names stand "~" in for an apostrophe or a comma:
  // "insurer~s", "Regulations~2008", "Regulation~ 2002"; also "IRDA(Brokers)"
  t = t.replace(/(\w)~s\b/g, "$1s'").replace(/\s*~\s*(?=\d{4}\b)/g, ', ').replace(/~/g, "'")
    .replace(/\b(IRDAI?)\(/g, '$1 (').replace(/\)\(/g, ') (').replace(/\bInsurnace\b/g, 'Insurance');
  return t.trim() || 'Untitled';
}
function title(slug) { return cleanTitle((W.sum[slug] && W.sum[slug].title) || (W.docs[slug] && W.docs[slug].title)) || slug; }
function meta(slug) { return W.docs[slug] || {}; }
function docHref(slug, node, hl) {
  const q = [];
  if (node) q.push('n=' + enc(node));
  if (hl) q.push('hl=' + hl);
  return '#/doc/' + enc(slug) + (q.length ? '?' + q.join('&') : '');
}
function docLink(slug, text, node) {
  if (!slug) return esc(text || '');
  const known = W.docs[slug] || W.sum[slug];
  return `<a class="${known ? '' : 'new'}" href="${docHref(slug, node)}" data-pv="${node ? 'n' : 'd'}:${esc(slug)}${node ? '#' + esc(node) : ''}">${esc(text || title(slug))}</a>`;
}
function isDraft(slug) { const d = meta(slug); return d.type === 'Exposure Drafts' || /exposure\s+draft|\bdraft\b/i.test(d.title || ''); }
function typeNoun(t) {
  return { 'Acts': 'an Act of Parliament', 'Rules': 'a set of rules made by the Central Government',
    'Regulations': 'a set of regulations made by the Insurance Regulatory and Development Authority of India (IRDAI)',
    'Notifications': 'a notification published by IRDAI', 'Master Circulars': 'a master circular issued by IRDAI',
    'Circulars': 'a circular issued by IRDAI', 'Guidelines': 'a set of guidelines issued by IRDAI',
    'Orders': 'an order passed by IRDAI', 'Notices': 'a notice issued by IRDAI',
    'Exposure Drafts': 'an exposure draft published by IRDAI for public consultation',
    'Reports': 'a report of a committee or working group published by IRDAI', 'Forms': 'a form prescribed by IRDAI' }[t] || 'an instrument issued by IRDAI';
}
function unitWord(s) { return { 's.': 'sections', 'r.': 'rules', 'Reg.': 'regulations' }[s.prefix] || 'paragraphs'; }
function sentenceCase(h) {
  if (!h) return '';
  if (h === h.toUpperCase() && /[A-Z]{3}/.test(h)) {
    const low = h.toLowerCase();
    return low.charAt(0).toUpperCase() + low.slice(1).replace(/\b(india|irdai|irda|authority|act)\b/g, w => w === 'india' ? 'India' : w === 'irdai' ? 'IRDAI' : w === 'irda' ? 'IRDA' : w);
  }
  return h;
}
function getJSON(url) { return fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
function loadStruct(slug) {
  if (W.struct[slug]) return Promise.resolve(W.struct[slug]);
  return getJSON('data/struct/' + enc(slug) + '.json').then(s => {
    s.byId = {}; s.kids = {};
    s.nodes.forEach((n, i) => { n.i = i; s.byId[n.id] = n; (s.kids[n.p] = s.kids[n.p] || []).push(i); });
    s.headSet = new Set((s.heads || []).map(h => h[0]));
    W.struct[slug] = s;
    const keys = Object.keys(W.struct);
    if (keys.length > 40) delete W.struct[keys[0]];
    return s;
  });
}
function loadTerms() { return W.terms ? Promise.resolve(W.terms) : getJSON('data/struct/_terms.json').then(t => (W.terms = t)).catch(() => (W.terms = {})); }
function loadEnts() { return W.ents ? Promise.resolve(W.ents) : getJSON('data/struct/_entities.json').then(t => (W.ents = t)).catch(() => (W.ents = {})); }
function pageAt(s, off) {
  const P = s.pages || []; if (!P.length) return null;
  let lo = 0, hi = P.length - 1, a = 0;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (P[m][0] <= off) { a = m; lo = m + 1; } else hi = m - 1; }
  return P[a];
}
function pdfUrl(slug, s, att, pg) {
  const atts = (s && s.atts) || [];
  const a = atts.find(x => x.n === att && x.file) || atts.find(x => x.file);
  // the PDF cache is local only; the published copy links to irdai.gov.in
  if (a && a.file && !window.STATIC_SITE) return '/' + a.file.split('/').map(enc).join('/') + '#page=' + (pg || 1);
  const src = (meta(slug)._source || {}).pdf_links || [];
  const u = src[(att || 1) - 1] || src[0];
  return u ? u.replace(/[?&]download=true/, '') + (pg ? '#page=' + pg : '') : null;
}
function openPdf(url, label) {
  if (!url) return;
  // irdai.gov.in refuses to be framed: the published copy opens a new tab
  if (window.STATIC_SITE && !url.startsWith('/')) { window.open(url, '_blank', 'noopener'); return; }
  closeModal();
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'modal';
  m.innerHTML = `<div class="mbox" onclick="event.stopPropagation()"><div class="mbar"><b>${esc(label || 'Document')}</b>
    <a href="${esc(url)}" target="_blank" rel="noopener">Open in new tab ↗</a><a onclick="closeModal()">Close ✕</a></div>
    <iframe src="${esc(url)}"></iframe></div>`;
  m.onclick = closeModal;
  document.body.appendChild(m);
}
function closeModal() { const m = $('modal'); if (m) m.remove(); }
function copy(text, btn) {
  const done = () => { if (btn) { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => (btn.textContent = o), 1200); } };
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done).catch(() => prompt('Copy:', text));
}

/* ------------------------------------------------------------- page frame */
function page({ h1, tabsL = [], tabsR = [], tagline = '', body = '', toc = null, docTitle }) {
  document.title = (docTitle || h1.replace(/<[^>]+>/g, '')) + ' — IRDAI Repository';
  $('vpage').classList.toggle('notoc', !toc);
  $('vtoc').innerHTML = toc || '';
  $('tocReopen').style.display = 'none';
  const tab = t => `<a class="${t.sel ? 'sel' : ''}" ${t.href ? `href="${t.href}"` : ''} ${t.on ? `onclick="${t.on}"` : ''} ${t.id ? `id="${t.id}"` : ''}>${t.label}</a>`;
  $('vmain').innerHTML = `
    <div class="ttl"><h1>${h1}</h1>${toc ? '<button class="toc-show" id="tocMob" onclick="$(\'vtoc\').classList.toggle(\'mob-open\')">Contents</button>' : ''}</div>
    ${tabsL.length || tabsR.length ? `<div class="tabs"><nav>${tabsL.map(tab).join('')}</nav><nav>${tabsR.map(tab).join('')}</nav></div>` : ''}
    ${tagline ? `<div class="tagline">${tagline}</div>` : ''}
    <div class="vc" id="vc">${body}</div>`;
  window.scrollTo(0, 0);
}
function loading(msg) { $('vmain').innerHTML = `<p class="muted" style="margin-top:40px"><span class="spin"></span>${esc(msg || 'Loading…')}</p>`; }

/* ------------------------------------------------------------- router */
function router() {
  hidePreview(); closeCite();
  const h = location.hash || '#/';
  const [path, qs] = h.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const params = new URLSearchParams(qs || '');
  if (!parts.length) return viewMain();
  const [a, b, c] = parts;
  if (a === 'doc' && b) {
    if (c === 'links') return viewLinks(b);
    if (c === 'info') return viewInfo(b);
    return viewDoc(b, params);
  }
  if (a === 'type' && b) return viewCategory(b, params);
  if (a === 'year' && b) return viewYear(b);
  if (a === 'search') return viewSearch(params.get('q') || '');
  if (a === 'ask') return viewAsk(params.get('q') || '');
  if (a === 'entity' && b) return viewEntity(b);
  if (a === 'term' && b) return viewTerm(b);
  if (a === 'special') {
    if (b === 'random') { const ks = Object.keys(W.sum).filter(k => W.sum[k].chars > 800); location.replace(docHref(ks[Math.floor(Math.random() * ks.length)])); return; }
    if (b === 'all') return viewAll();
    if (b === 'stats') return viewStats();
    if (b === 'recent') return viewRecent();
  }
  viewMain();
}

/* ------------------------------------------------------------- main page */
function viewMain() {
  const st = W.stats || {};
  const recent = Object.keys(W.sum).filter(k => meta(k).dateIssued && !isDraft(k))
    .sort((x, y) => (meta(y).dateIssued || '').localeCompare(meta(x).dateIssued || '')).slice(0, 12);
  const counts = {};
  Object.keys(W.docs).forEach(k => { const t = W.docs[k].type; counts[t] = (counts[t] || 0) + 1; });
  const acts = Object.keys(W.sum).filter(k => meta(k).type === 'Acts' && W.sum[k].chars > 2000)
    .sort((x, y) => (meta(y).dateIssued || '').localeCompare(meta(x).dateIssued || ''));
  page({
    h1: 'Main Page', docTitle: 'IRDAI Repository',
    tabsL: [{ label: 'Main Page', sel: true, href: '#/' }], tabsR: [{ label: 'Ask a question', href: '#/ask' }],
    body: `
    <div class="mp-banner"><h1>Welcome to the IRDAI Repository</h1>
      <p>the insurance-regulation reference built from IRDAI's own instruments</p>
      <p class="small">${(st.docs || 0).toLocaleString('en-IN')} instruments · ${(st.provisions || 0).toLocaleString('en-IN')} citable provisions · ${(st.terms || 0).toLocaleString('en-IN')} defined terms · ${(st.citedBy || 0).toLocaleString('en-IN')} provision-level citations</p>
      <form class="mp-ask" onsubmit="event.preventDefault();location.hash='#/ask?q='+encodeURIComponent(this.q.value)">
        <input name="q" placeholder="Ask a question — answers cite the provisions they rely on"><button>Ask</button></form></div>
    <div class="mp-grid"><div>
      <div class="mp-box"><h2>Recently issued</h2><div class="mb"><ul>${recent.map(k => `<li>${docLink(k)} <span class="muted small">— ${esc(meta(k).type)}, ${fmtDate(meta(k).dateIssued)}</span></li>`).join('')}</ul>
        <p class="small" style="text-align:right;margin:6px 0 0"><a href="#/special/recent">More recent instruments →</a></p></div></div>
      <div class="mp-box"><h2>Most-cited provisions</h2><div class="mb"><ul>${(st.mostCited || []).filter(x => !/\(\d+\)$/.test(x.label) || x.label.includes('s. ') && !x.label.startsWith('s. (')).slice(0, 12).map(x =>
        `<li>${docLink(x.slug, x.label + ' of the ' + title(x.slug), x.node)} <span class="muted small">— cited ${x.count} times in ${x.docs} instruments</span></li>`).join('')}</ul></div></div>
    </div><div>
      <div class="mp-box"><h2>Browse</h2><div class="mb"><ul>${TYPE_ORDER.filter(t => counts[t]).map(t => `<li><a href="#/type/${enc(t)}">${t}</a> <span class="muted small">(${counts[t]})</span></li>`).join('')}</ul>
        <p class="small" style="margin:6px 0 0"><a href="#/special/all">All instruments A–Z</a> · <a href="#/special/random">Random instrument</a> · <a href="#/special/stats">Statistics</a></p></div></div>
      <div class="mp-box"><h2>Did you know…</h2><div class="mb" id="dyk"><span class="muted small">Loading…</span></div></div>
      <div class="mp-box"><h2>Statutes</h2><div class="mb"><ul>${acts.slice(0, 6).map(k => `<li>${docLink(k)}</li>`).join('')}</ul></div></div>
    </div></div>`
  });
  loadTerms().then(T => {
    const keys = Object.keys(T).filter(k => T[k].some(e => e[3] && e[3].length > 60 && e[3].length < 260 && !isDraft(e[0])));
    const pick = [];
    for (let i = 0; i < 5 && keys.length; i++) pick.push(keys.splice(Math.floor(Math.random() * keys.length), 1)[0]);
    const el = $('dyk'); if (!el) return;
    el.innerHTML = '<ul class="dyk">' + pick.map(k => {
      const e = T[k].find(x => x[3] && x[3].length > 60 && x[3].length < 260 && !isDraft(x[0]));
      const def = e[3].replace(/^[“"']?[^”"']{1,80}[”"']\s*/, '');
      return `<li>… that ${docLink(e[0], title(e[0]))} defines <a href="#/term/${enc(k)}"><b>${esc(k)}</b></a> ${esc(def.slice(0, 200))}${def.length > 200 ? '…' : ''}${T[k].length > 1 ? ` <span class="muted small">(${T[k].length} definitions)</span>` : ''}</li>`;
    }).join('') + '</ul>';
  });
}

/* ------------------------------------------------------------- instrument page */
function docTabs(slug, sel) {
  return {
    tabsL: [{ label: 'Instrument', href: docHref(slug), sel: sel === 'doc' }, { label: 'Links', href: '#/doc/' + enc(slug) + '/links', sel: sel === 'links' }],
    tabsR: [{ label: 'Read', href: docHref(slug), sel: sel === 'doc' }, { label: 'View PDF', on: `viewPdf('${esc(slug)}')` },
      { label: 'Cite', on: `openCite(event,'${esc(slug)}')` }, { label: 'Page information', href: '#/doc/' + enc(slug) + '/info', sel: sel === 'info' }]
  };
}
function viewPdf(slug, att, pg) { const s = W.struct[slug]; openPdf(pdfUrl(slug, s, att, pg), title(slug) + (pg ? ' — p. ' + pg : '')); }

function viewDoc(slug, params) {
  const d = meta(slug);
  if (!d.title && !W.sum[slug]) { page({ h1: 'Not found', body: `<p>No instrument with id <code>${esc(slug)}</code>. <a href="#/search?q=${enc(slug)}">Search for it</a>.</p>` }); return; }
  const same = W.s && W.s.slug === slug && $('ibody');
  const nid = params.get('n'), hl = (params.get('hl') || '').split('-').map(Number);
  const hlr = hl.length === 2 && hl[1] > hl[0] ? hl : null;
  if (same && !hlr) { if (nid) gotoNode(nid); return; }
  loading('Loading ' + title(slug) + '…');
  loadStruct(slug).then(s => {
    W.s = s;
    const r = renderInstrument(s, hlr);
    page({ h1: esc(title(slug)), ...docTabs(slug, 'doc'), tagline: 'From the IRDAI Repository · text extracted from the official instrument',
      toc: tocHTML(s, r.endSections), body: r.html });
    wireDoc(s);
    if (window.TL) TL.mount(s, params);   // timeline bar (local/web/timeline.js)
    if (hlr) { const m = document.querySelector('#ibody mark.hl'); if (m) setTimeout(() => m.scrollIntoView({ block: 'center' }), 50); }
    else if (nid) setTimeout(() => gotoNode(nid), 50);
  }).catch(() => {
    W.s = null;
    page({ h1: esc(title(slug)), ...docTabs(slug, 'doc'), tagline: 'From the IRDAI Repository',
      body: `${infobox(slug, null)}<p class="lead">${leadText(slug, null)}</p>
        <div class="ambox info"><span class="ai">ℹ</span><div>No English text is available for this instrument — it is either Hindi-only or not yet extracted. Use <a onclick="viewPdf('${esc(slug)}')">View PDF</a> to read the original.</div></div>
        ${externalLinks(slug, null)}${catlinks(slug)}` });
  });
}

function leadText(slug, s) {
  const d = meta(slug), sm = W.sum[slug] || {};
  let out = `The <b>${esc(title(slug))}</b> is ${typeNoun(d.type)}`;
  if (d.dateIssued) out += `, dated ${fmtDate(d.dateIssued)}`;
  if (d.refNo && cleanTitle(d.refNo) !== title(slug) && d.refNo.length < 90) out += ` (ref. ${esc(d.refNo)})`;
  out += '.';
  if (s) {
    const head = s.text.slice(0, 4000);
    const to = head.match(/\bTo,?\s+(All\s[^.\n]{5,140}?)(?=\s+(?:Madam|Sir|Dear|Sub|Re:|\d+\.)|\n|$)/i);
    const sub = head.match(/\bSub(?:ject)?\s*[:.\-–—]+\s*([^\n]{8,220}?)(?=\s+(?:To,|Dear|Ref)|\n|$)/i);
    if (to) out += ` It is addressed to ${esc(to[1].replace(/\s+/g, ' ').replace(/^All/, 'all'))}.`;
    if (sub && !title(slug).toLowerCase().includes(sub[1].slice(0, 25).toLowerCase())) out += ` Its subject is <i>${esc(sub[1].trim().replace(/\.$/, ''))}</i>.`;
    const outer = s.nodes.filter(n => NUMK.has(n.k) && !inArrange(s, n) && (n.p < 0 || !NUMK.has(s.nodes[n.p].k)));
    const conts = {};
    s.nodes.forEach(n => { if (!NUMK.has(n.k) && !inArrange(s, n) && n.k !== 'attachment') conts[n.k] = (conts[n.k] || 0) + 1; });
    const cp = [['part', 'Part'], ['chapter', 'Chapter'], ['schedule', 'Schedule'], ['annexure', 'Annexure'], ['form', 'Form']]
      .filter(([k]) => conts[k]).map(([k, w]) => `${conts[k]} ${w}${conts[k] > 1 ? 's' : ''}`);
    if (outer.length > 1) out += ` It contains ${outer.length} ${unitWord(s)}${cp.length ? ', arranged with ' + cp.join(', ') : ''}.`;
  }
  if (sm.amends) out += ` It amends the ${docLink(sm.amends)}.`;
  if (sm.amendedBy && sm.amendedBy.length) out += ` It has been amended by ${sm.amendedBy.length} instrument${sm.amendedBy.length > 1 ? 's' : ''} in the repository (see <a href="#amendment-history" onclick="event.preventDefault();gotoAnchor('amendment-history')">Amendment history</a>).`;
  if (sm.citedBy) out += ` Other instruments cite it ${sm.citedBy} time${sm.citedBy > 1 ? 's' : ''}.`;
  return out;
}

function infobox(slug, s) {
  const d = meta(slug), sm = W.sum[slug] || {}, src = d._source || {};
  const rows = [];
  const row = (k, v) => { if (v) rows.push(`<tr><th>${k}</th><td>${v}</td></tr>`); };
  row('Type', `<a href="#/type/${enc(d.type || '')}">${esc(d.type || '—')}</a>`);
  row('Issued by', d.type === 'Acts' ? 'Parliament of India' : d.type === 'Rules' ? 'Central Government' : 'Insurance Regulatory and Development Authority of India');
  row('Date', d.dateIssued ? `<a href="#/year/${String(d.dateIssued).slice(0, 4)}">${fmtDate(d.dateIssued)}</a>` : '');
  if (d.refNo && d.refNo.length < 90 && cleanTitle(d.refNo) !== title(slug)) row('Reference', esc(d.refNo));
  row('Status', isDraft(slug) ? '<span class="pill draft">Draft — not in force</span>' : (sm.amendedBy && sm.amendedBy.length ? 'In force (as amended)' : 'Listed as existing'));
  if (sm.amends) row('Amends', docLink(sm.amends));
  if (sm.amendedBy && sm.amendedBy.length) row('Amended by', sm.amendedBy.slice(0, 5).map(x => docLink(x)).join('<br>') + (sm.amendedBy.length > 5 ? `<br><span class="muted">and ${sm.amendedBy.length - 5} more</span>` : ''));
  const rel = d.relations || {};
  ['issuedUnder', 'supersedes', 'supersededBy', 'repeals', 'repealedBy', 'withdrawnBy'].forEach(k => {
    if ((rel[k] || []).length) row(REL_LABELS[k], rel[k].slice(0, 4).map(t => docLink(t.split('#')[0])).join('<br>'));
  });
  if (s) {
    const real = s.nodes.filter(n => !n.toc).length;
    row('Provisions', real.toLocaleString('en-IN'));
    if (s.terms.length) row('Defined terms', `<a onclick="gotoAnchor('defined-terms')">${s.terms.length}</a>`);
    const pp = (s.atts || []).reduce((a, x) => a + (x.pages || 0), 0);
    if (pp) row('Pages', pp);
  }
  if (sm.citedBy) row('Cited by', `<a onclick="gotoAnchor('cited-by')">${sm.citedBy} citations</a>`);
  const pdf = `<a class="ib-btn" onclick="viewPdf('${esc(slug)}')">Original PDF</a>` + (src.detail_page ? ` · <a class="ib-btn" href="${esc(src.detail_page)}" target="_blank" rel="noopener">irdai.gov.in ↗</a>` : '');
  row('Source', pdf);
  return `<table class="infobox"><tr><th colspan="2" class="ib-cap">${esc(title(slug))}</th></tr><tr><td colspan="2" class="ib-type">${esc(d.type || '')}</td></tr>${rows.join('')}</table>`;
}

/* The arrangement of sections is one contiguous span at the start of an Act:
   everything from the first to the last tagged entry (including untagged
   lines the parser could not pair with a body provision) belongs to it. */
function arrangeRegion(s) {
  if (s._ar !== undefined) return s._ar;
  const tn = s.nodes.filter(n => n.toc);
  if (!tn.length) return (s._ar = null);
  const a = Math.min(...tn.map(n => n.s));
  let b = Math.max(...tn.map(n => n.e));
  // the arrangement often trails off in table rows ("|65.|[Omitted.]|") that
  // carry no nodes: run it on to the body's first real provision, or the
  // Part/Chapter heading just before it
  const oper = /\b(shall|may|means|must|includes)\b/i;
  const body = s.nodes.find(n => n.s >= b && NUMK.has(n.k) && ((s.kids[n.i] || []).length || oper.test(s.text.slice(n.s, n.oe))));
  if (body && body.s - b < 12000) {
    const head = s.nodes.filter(n => n.s >= b && n.s <= body.s && !NUMK.has(n.k) && n.k !== 'attachment').pop();
    b = head ? head.s : body.s;
  }
  return (s._ar = b - a < s.text.length * 0.5 ? [a, b] : null);
}
function inArrange(s, n) { const ar = arrangeRegion(s); return n.toc || (ar && n.s >= ar[0] && n.s < ar[1]); }

/* --- instrument body: provisions as headings / paragraphs, references as links */
function contTitle(n) {
  const h = sentenceCase(n.h || '');
  return esc(n.label) + (h ? ' — ' + esc(h) : '');
}
function renderInstrument(s, hl) {
  const slug = s.slug, t = s.text, ann = s.ann || [], nodes = s.nodes, pages = s.pages || [];
  const out = [];
  const seenTerm = new Set();
  let off = 0, ai = 0, ni = 0, pi = 0, table = [], arrange = null, skipText = null, section = -1;
  const open = [];
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.map(r => r.split('|').slice(1, -1).map(c => c.trim()));
    // header rows: leading rows with no bare-number cell ("S.No.|Name|…")
    const isHead = r => r.every(c => !/^\d+\.?$/.test(c)) && r.some(c => /[A-Za-z]/.test(c));
    let nHead = 0;
    while (nHead < Math.min(2, rows.length - 1) && isHead(rows[nHead])) nHead++;
    const html = rows.map((r, i) => {
      const filled = r.filter(c => c).length;
      const cells = [];
      for (let k = 0; k < r.length; k++) {
        let span = 1;
        // merge empty cells into the cell before them for full-width rows
        // (titles, footnotes) and inside header rows (spanning headings)
        if (r[k] && (filled === 1 || i < nHead)) while (k + span < r.length && !r[k + span]) span++;
        const tag = i < nHead ? 'th' : 'td';
        cells.push(`<${tag}${span > 1 ? ` colspan="${span}"` : ''}>${esc(r[k])}</${tag}>`);
        k += span - 1;
      }
      return '<tr>' + cells.join('') + '</tr>';
    }).join('');
    out.push('<table class="wikitable">' + html + '</table>');
    table = [];
  };
  const flushArrange = () => {
    if (!arrange) return;
    out.push(`<details class="arrange"><summary>Arrangement of ${unitWord(s)}</summary><div class="ar-b">${arrange.join('')}</div></details>`);
    arrange = null;
  };
  const span = (a, inner) => {
    const [st, en, kind, idx] = a;
    if (kind === 'x') {
      const x = s.xrefs[idx] || {};
      if (!x.slug && !x.node) return inner;
      const tgt = x.slug || slug;
      return `<a class="xr" href="${docHref(tgt, x.node)}" data-pv="${x.node ? 'n' : 'd'}:${esc(tgt)}${x.node ? '#' + esc(x.node) : ''}">${inner}</a>`;
    }
    if (kind === 'td') return `<b class="df" id="def-${idx}">${inner}</b>`;
    if (kind === 't') {
      const key = section + ':' + idx;
      const raw = t.slice(st, en);
      // first use per section only, and never inside a capitals heading
      if (seenTerm.has(key) || (raw === raw.toUpperCase() && raw !== (s.terms[idx] || {}).term)) return inner;
      seenTerm.add(key);
      const tm = s.terms[idx] || {};
      return `<a class="tm" href="${docHref(slug, tm.node)}" data-pv="t:${idx}">${inner}</a>`;
    }
    return inner;
  };
  const inline = (ls, le, lineAnn, anchors) => {
    const cuts = new Set([ls, le]);
    lineAnn.forEach(a => { cuts.add(Math.max(a[0], ls)); cuts.add(Math.min(a[1], le)); });
    anchors.forEach(n => cuts.add(n.s));
    if (hl) { if (hl[0] > ls && hl[0] < le) cuts.add(hl[0]); if (hl[1] > ls && hl[1] < le) cuts.add(hl[1]); }
    const pts = [...cuts].filter(x => x >= ls && x <= le).sort((a, b) => a - b);
    let html = '';
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k];
      for (const n of anchors) if (n.s === p) html += `<span id="n-${esc(n.id)}"></span>`;
      if (k === pts.length - 1) break;
      const q = pts[k + 1];
      if (q <= p) continue;
      let h = esc(t.slice(p, q));
      const a = lineAnn.find(a => a[0] <= p && a[1] >= q);
      if (a) h = span(a, h);
      if (hl && hl[0] <= p && hl[1] >= q) h = `<mark class="hl">${h}</mark>`;
      html += h;
    }
    return html;
  };
  const pgMark = pm => pm.length ? `<a class="pg" data-att="${pm[0][1]}" data-pg="${pm[0][2]}" title="Open the original PDF at page ${pm[0][2]}">p. ${pm[0][2]}</a>` : '';
  for (const line of t.split('\n')) {
    const ls = off, le = off + line.length;
    off = le + 1;
    while (open.length && open[open.length - 1].e <= ls) open.pop();
    const starting = [];
    while (ni < nodes.length && nodes[ni].s <= le) { if (nodes[ni].s >= ls) starting.push(nodes[ni]); ni++; }
    const lineAnn = [];
    while (ai < ann.length && ann[ai][0] < le) { if (ann[ai][1] > ls) lineAnn.push(ann[ai]); ai++; }
    const pm = [];
    while (pi < pages.length && pages[pi][0] <= le) { if (pages[pi][0] >= ls && pages[pi][0] > 0) pm.push(pages[pi]); pi++; }
    const atStart = starting.filter(n => n.s === ls), mid = starting.filter(n => n.s !== ls);
    atStart.forEach(n => open.push(n));
    const ar = arrangeRegion(s);
    const inToc = open.some(n => n.toc) || (ar && ls >= ar[0] && ls < ar[1]);
    if (!inToc && ar && ls < ar[0] && /^arrangement of (sections|regulations|rules|clauses)\.?$/i.test(line.trim())) continue;
    if (inToc) {
      flushTable();
      arrange = arrange || [];
      const ct = atStart.find(n => !NUMK.has(n.k));
      arrange.push(`<p class="${ct ? 'ar-c' : ''}">${esc(line)}</p>`);
      mid.forEach(n => open.push(n));
      continue;
    }
    flushArrange();
    if (skipText !== null) {
      const norm = line.trim().toLowerCase().replace(/[\s.:—–-]+$/, '');
      const sk = skipText; skipText = null;
      if (norm && sk && norm === sk && !atStart.length) continue;
    }
    if (line.startsWith('|') && line.endsWith('|')) { table.push(line); mid.forEach(n => open.push(n)); continue; }
    flushTable();
    if (!line.trim()) { mid.forEach(n => open.push(n)); continue; }     // separates two tables
    const cont = atStart.find(n => !NUMK.has(n.k));
    if (cont) {
      if (cont.p < 0 || !NUMK.has(nodes[cont.p] && nodes[cont.p].k)) section = cont.i;
      const rest = line.replace(new RegExp('^\\s*' + cont.k + '\\b', 'i'), '').trim();
      out.push(`<h2 id="n-${esc(cont.id)}">${pgMark(pm)}<span>${contTitle(cont)}</span></h2>`);
      const hnorm = (cont.h || '').trim().toLowerCase().replace(/[\s.:—–-]+$/, '');
      if (hnorm && !rest.toLowerCase().includes(hnorm.slice(0, 20))) skipText = hnorm;
      mid.forEach(n => open.push(n));
      continue;
    }
    const lead = atStart.filter(n => NUMK.has(n.k));
    const top = lead.find(n => n.p < 0 || !NUMK.has(nodes[n.p].k));
    const numDepth = open.filter(n => NUMK.has(n.k)).length;
    const indent = Math.max(0, Math.min(6, numDepth - 1)) * 1.6;
    if (top) section = top.i;
    // a top-level provision with a real heading becomes an h3 — a short
    // operative sentence ("2. The ED shall be the convener…") is not a heading
    const headingLike = top && top.h && !top.snip && !top.bad && top.h.length <= 170 &&
      (s.headSet.has(ls) || !/\b(shall|may|will|is|are|was|were|has|have|must|should)\b/i.test(top.h));
    if (headingLike) {
      const hi = line.indexOf(top.h.slice(0, 40));
      if (hi >= 0 && hi < 24) {
        let cut = hi + top.h.length;
        const after = line.slice(cut).match(/^[\s.:;,—–-]*/)[0].length;
        const headAnchors = lead.filter(n => n !== top);
        out.push(`<h3 id="n-${esc(top.id)}">${pgMark(pm)}<a class="sec" data-n="${esc(top.id)}" title="Cite or link this provision">§</a>${esc(line.slice(0, cut))}</h3>`);
        const rs = ls + cut + after;
        if (rs < le) {
          const anchors = mid.filter(n => n.s >= rs).concat(headAnchors.filter(n => n.s >= rs));
          const sub = anchors.some(n => n.s <= rs + 2);   // "—(1) …" continues as sub-section (1)
          out.push(`<p class="${sub ? 'sub' : 'pv'}" style="${sub ? 'margin-left:1.6em' : ''}">${inline(rs, le, lineAnn, anchors)}</p>`);
        }
        mid.forEach(n => open.push(n));
        continue;
      }
    }
    const first = lead[0];
    const idAttr = first ? ` id="n-${esc(first.id)}"` : '';
    const extra = lead.slice(1).map(n => `<span id="n-${esc(n.id)}"></span>`).join('');
    const sec = first ? `<a class="sec" data-n="${esc(first.id)}" title="Cite or link this provision">§</a>` : '';
    out.push(`<p${idAttr} class="${numDepth > 1 ? 'sub' : 'pv'}" style="${indent ? `margin-left:${indent}em` : ''}">${pgMark(pm)}${sec}${extra}${inline(ls, le, lineAnn, mid)}</p>`);
    mid.forEach(n => open.push(n));
  }
  flushTable(); flushArrange();
  const ends = endSections(s);
  const d = meta(slug), sm = W.sum[slug] || {};
  const notices = [];
  if (isDraft(slug)) notices.push('<div class="ambox"><span class="ai">⚠</span><div>This is an <b>exposure draft</b> published for consultation. It is not in force and may differ from the instrument finally notified.</div></div>');
  if (sm.amendedBy && sm.amendedBy.length) notices.push(`<div class="hatnote">This page shows the text as published. For later changes, see <a onclick="gotoAnchor('amendment-history')">§ Amendment history</a>.</div>`);
  const html = `${notices.join('')}${infobox(slug, s)}<p class="lead">${leadText(slug, s)}</p>
    <div class="ibody" id="ibody">${out.join('')}</div>${ends.html}`;
  return { html, endSections: ends.list };
}

function endSections(s) {
  const slug = s.slug, list = [], parts = [];
  const sec = (id, label, body) => { list.push([id, label]); parts.push(`<h2 id="${id}"><span>${label}</span></h2>${body}`); };
  // amendment history
  const evNodes = s.nodes.filter(n => n.ev && n.ev.length);
  if ((s.amendments || []).length || evNodes.length) {
    let b = '';
    if ((s.amendments || []).length) b += `<table class="wikitable"><tr><th>Date</th><th>Amending instrument</th><th>Instructions applied</th></tr>${s.amendments.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(a =>
      `<tr><td>${fmtDate(a.date, true)}</td><td>${docLink(a.doc)}</td><td>${a.applied ?? '—'}/${a.edges ?? '—'}</td></tr>`).join('')}</table>`;
    if (evNodes.length) b += `<p>Provisions affected:</p><ul>${evNodes.map(n => `<li><a onclick="gotoNode('${esc(n.id)}')">${esc(n.label)}</a> — ${n.ev.map(e => `${esc(e.action)}${e.date ? ' (' + fmtDate(e.date, true) + ')' : ''} by ${docLink(e.doc, e.title ? cleanTitle(e.title) : title(e.doc))}${e.detail && e.detail.length < 120 ? ': <span class="muted">' + esc(e.detail) + '</span>' : ''}`).join('; ')}</li>`).join('')}</ul>`;
    b += '<p class="muted small">Parsed automatically from the amending instruments; verify against the gazette.</p>';
    sec('amendment-history', 'Amendment history', b);
  }
  // defined terms
  if (s.terms.length) {
    const ts = s.terms.map((t, i) => ({ t, i })).sort((a, b) => a.t.term.localeCompare(b.t.term));
    const item = ({ t, i }, k) => `<div class="${k >= 12 ? 'collapsed-more' : ''}"><dt><a onclick="gotoAnchor('def-${i}')">${esc(t.term)}</a> <span class="muted small">(${t.node && s.byId[t.node] ? esc(s.byId[t.node].label) : ''}${t.uses ? ` · used ${t.uses}×` : ''})</span> <a class="small" href="#/term/${enc(t.term.toLowerCase().replace(/^the\s+/, ''))}">other definitions</a></dt><dd>${esc(t.def.slice(0, 260))}${t.def.length > 260 ? '…' : ''}</dd></div>`;
    sec('defined-terms', 'Defined terms', `<dl class="gloss">${ts.map(item).join('')}</dl>${ts.length > 12 ? `<button class="showmore" onclick="this.previousElementSibling.querySelectorAll('.collapsed-more').forEach(x=>x.classList.remove('collapsed-more'));this.remove()">Show all ${ts.length} terms</button>` : ''}`);
  }
  // cited by
  const rows = [];
  Object.entries(s.citedBy || {}).forEach(([nid, srcs]) => srcs.forEach(r => rows.push([nid, ...r])));
  if (rows.length) {
    rows.sort((a, b) => b[4] - a[4] || title(a[1]).localeCompare(title(b[1])));
    const tr = (r, k) => `<tr class="${k >= 15 ? 'collapsed-more' : ''}"><td>${r[0] ? `<a onclick="gotoNode('${esc(r[0])}')">${esc(s.byId[r[0]] ? s.byId[r[0]].label : r[0])}</a>` : '<span class="muted">whole instrument</span>'}</td><td>${docLink(r[1], null, r[2] || null)}${r[3] ? ` <span class="muted small">(${esc(r[3])})</span>` : ''}</td><td>${r[4]}</td></tr>`;
    sec('cited-by', 'Cited by', `<p>${rows.reduce((a, r) => a + r[4], 0)} references from ${new Set(rows.map(r => r[1])).size} other instruments in the repository.</p>
      <table class="wikitable full"><tr><th>Provision</th><th>Cited in</th><th>Times</th></tr>${rows.map(tr).join('')}</table>
      ${rows.length > 15 ? `<button class="showmore" onclick="this.previousElementSibling.querySelectorAll('.collapsed-more').forEach(x=>x.classList.remove('collapsed-more'));this.remove()">Show all ${rows.length}</button>` : ''}`);
  }
  // references (instruments this one cites)
  const refs = new Map();
  (s.xrefs || []).forEach(x => {
    const key = x.slug || (x.cite ? 'ext:' + x.text.toLowerCase() : null);
    if (!key || (!x.slug && x.cite === 'refno')) return;
    if (!refs.has(key)) refs.set(key, { slug: x.slug, text: x.text, n: 0, labels: new Set() });
    const r = refs.get(key); r.n++;
    if (x.label) r.labels.add(x.label);
  });
  if (refs.size) {
    const items = [...refs.values()].sort((a, b) => b.n - a.n);
    sec('references', 'References', `<p class="muted small">Instruments referred to in the text, most-referenced first.</p><div class="reflist"><ol>${items.map(r =>
      `<li>${r.slug ? docLink(r.slug) : esc(r.text) + ' <span class="muted small">(not in the repository)</span>'} <span class="rq small">— ${r.n} reference${r.n > 1 ? 's' : ''}${r.labels.size ? ': ' + [...r.labels].slice(0, 6).map(esc).join(', ') + (r.labels.size > 6 ? '…' : '') : ''}</span></li>`).join('')}</ol></div>`);
  }
  // see also (watcher relations)
  const rel = meta(slug).relations || {};
  const seeAlso = Object.entries(rel).filter(([k, v]) => v && v.length && REL_LABELS[k] && !['amendedBy', 'amends'].includes(k));
  if (seeAlso.length) sec('see-also', 'See also', `<ul>${seeAlso.map(([k, v]) => `<li>${REL_LABELS[k]}: ${v.slice(0, 8).map(t => docLink(t.split('#')[0])).join(', ')}</li>`).join('')}</ul>`);
  sec('external-links', 'External links', externalLinks(slug, s));
  // entities navbox
  const ents = s.ents || {};
  const cats = ENT_CATS.filter(c => (ents[c] || []).length);
  let nav = '';
  if (cats.length) nav = `<div class="navbox"><div class="nb-t">Mentioned in this instrument</div><table>${cats.map(c =>
    `<tr><th>${esc(c)}</th><td>${ents[c].map(([name, n]) => `<a href="#/entity/${enc(name)}" title="${n} mention${n > 1 ? 's' : ''}">${esc(name)}</a>`).join('')}</td></tr>`).join('')}</table></div>`;
  return { html: parts.join('') + nav + catlinks(slug), list };
}
function externalLinks(slug, s) {
  const src = meta(slug)._source || {};
  const items = [];
  ((s && s.atts) || []).filter(a => a.file).forEach(a => items.push(`<li><a onclick="viewPdf('${esc(slug)}',${a.n},1)">${esc(a.name || 'Original PDF')}</a> <span class="muted small">(${a.pages || '?'} pages, local copy)</span></li>`));
  if (!items.length && (src.pdf_links || []).length) items.push(`<li><a onclick="viewPdf('${esc(slug)}')">Original PDF</a></li>`);
  if (src.detail_page) items.push(`<li><a href="${esc(src.detail_page)}" target="_blank" rel="noopener">Document page on irdai.gov.in ↗</a></li>`);
  if (src.source_page) items.push(`<li><a href="${esc(src.source_page)}" target="_blank" rel="noopener">IRDAI listing: ${esc(meta(slug).sourceCategory || 'source')} ↗</a></li>`);
  return `<ul>${items.join('')}</ul>`;
}
function catlinks(slug) {
  const d = meta(slug), sm = W.sum[slug] || {};
  const c = [`<a href="#/type/${enc(d.type || '')}">${esc(d.type || 'Uncategorised')}</a>`];
  if (d.dateIssued) c.push(`<a href="#/year/${String(d.dateIssued).slice(0, 4)}">Instruments of ${String(d.dateIssued).slice(0, 4)}</a>`);
  if (sm.amendedBy && sm.amendedBy.length) c.push('<a href="#/search?q=amended">Amended instruments</a>');
  if (sm.amends) c.push('<a href="#/search?q=amendment">Amending instruments</a>');
  return `<div class="catlinks"><b>Categories</b>: ${c.join('')}</div>`;
}

/* --- contents sidebar */
function tocHTML(s, ends) {
  const item = (n, depth) => {
    const kids = depth < 1 ? (s.kids[n.i] || []).map(i => s.nodes[i]).filter(k => !inArrange(s, k) && (!NUMK.has(k.k) || !NUMK.has(n.k))) : [];
    const subs = kids.filter(k => !NUMK.has(k.k) || (k.h && !k.snip) || !NUMK.has(n.k));
    const isC = !NUMK.has(n.k);
    const cut = (x, k) => x.length > k ? x.slice(0, k).replace(/\s+\S*$/, '') + '…' : x;
    const hh = n.bad ? '' : (n.h || '');
    const lab = isC ? `${esc(n.label)}${hh ? ' <span class="muted">' + esc(cut(sentenceCase(hh), 60)) + '</span>' : ''}`
      : `<span class="tn">${esc(n.ref)}</span>${esc(cut(hh, 70))}`;
    return `<li><div class="ti"><button class="tg ${subs.length ? '' : 'none'}" data-t>▸</button><a href="#" data-goto="${esc(n.id)}" title="${esc(n.label)}">${lab}</a></div>${subs.length ? `<ul class="closed">${subs.slice(0, 400).map(k => item(k, depth + 1)).join('')}</ul>` : ''}</li>`;
  };
  const tops = (s.kids[-1] || []).map(i => s.nodes[i]).filter(n => !inArrange(s, n));
  // a document with one attachment container: list its children instead
  let first = tops;
  if (tops.length === 1 && !NUMK.has(tops[0].k)) first = (s.kids[tops[0].i] || []).map(i => s.nodes[i]).filter(n => !inArrange(s, n));
  const shown = first.filter(n => !NUMK.has(n.k) || n.h);
  return `<div class="vtoc-h"><span>Contents</span><a onclick="toggleToc()">hide</a></div><ul>
    <li><div class="ti"><button class="tg none">▸</button><a href="#" data-goto="__top">(Top)</a></div></li>
    ${shown.slice(0, 600).map(n => item(n, 0)).join('')}
    ${ends.map(([id, l]) => `<li><div class="ti"><button class="tg none">▸</button><a href="#" data-anchor="${id}">${l}</a></div></li>`).join('')}</ul>`;
}
function toggleToc() { $('vpage').classList.add('notoc'); $('tocReopen').style.display = ''; }

function gotoNode(id) {
  const el = document.getElementById('n-' + id);
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const p = el.tagName === 'SPAN' ? el.parentElement : el;
  p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash');
}
function gotoAnchor(id) { const el = document.getElementById(id); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } }

function wireDoc(s) {
  const body = $('ibody');
  body.addEventListener('click', e => {
    const pg = e.target.closest('.pg'); if (pg) { e.preventDefault(); viewPdf(s.slug, +pg.dataset.att, +pg.dataset.pg); return; }
    const sc = e.target.closest('.sec'); if (sc) { e.preventDefault(); openCite(e, s.slug, sc.dataset.n); return; }
    const a = e.target.closest('a[href^="#/doc/"]');
    if (a && a.getAttribute('href').startsWith('#/doc/' + enc(s.slug) + '?')) {
      e.preventDefault();
      const n = new URLSearchParams(a.getAttribute('href').split('?')[1]).get('n');
      if (n) { history.pushState(null, '', a.getAttribute('href')); gotoNode(n); }
    }
  });
  $('vc').addEventListener('click', e => {
    const a = e.target.closest('a[href^="#/doc/' + enc(s.slug) + '?"]');
    if (a && !body.contains(a)) { e.preventDefault(); const n = new URLSearchParams(a.getAttribute('href').split('?')[1]).get('n'); if (n) gotoNode(n); }
  });
  const toc = $('vtoc');
  toc.onclick = e => {
    const tg = e.target.closest('[data-t]');
    if (tg) { const ul = tg.closest('li').querySelector(':scope > ul'); if (ul) { ul.classList.toggle('closed'); tg.textContent = ul.classList.contains('closed') ? '▸' : '▾'; } return; }
    const a = e.target.closest('a[data-goto],a[data-anchor]'); if (!a) return;
    e.preventDefault();
    if (a.dataset.goto === '__top') window.scrollTo({ top: 0, behavior: 'smooth' });
    else if (a.dataset.goto) gotoNode(a.dataset.goto);
    else gotoAnchor(a.dataset.anchor);
    $('vtoc').classList.remove('mob-open');
  };
  toc.querySelectorAll('[data-t]').forEach(b => { if (!b.classList.contains('none')) b.textContent = '▸'; });
  tocObserve();
}
/* sticky Contents highlight follows the scroll; re-run after the body or the
   contents list is re-rendered (timeline.js does so after each state change) */
function tocObserve() {
  const toc = $('vtoc');
  if (W.tocIO) { W.tocIO.disconnect(); W.tocIO = null; }
  if (!window.IntersectionObserver || !toc) return;
  const links = new Map();
  toc.querySelectorAll('a[data-goto]').forEach(a => links.set('n-' + a.dataset.goto, a));
  toc.querySelectorAll('a[data-anchor]').forEach(a => links.set(a.dataset.anchor, a));
  const io = W.tocIO = new IntersectionObserver(es => {
    const v = es.filter(x => x.isIntersecting).map(x => x.target.id).find(id => links.has(id));
    if (!v) return;
    toc.querySelectorAll('a.cur').forEach(x => x.classList.remove('cur'));
    const a = links.get(v); a.classList.add('cur');
    const ul = a.closest('ul.closed'); if (ul) { ul.classList.remove('closed'); const tg = ul.parentElement.querySelector('[data-t]'); if (tg) tg.textContent = '▾'; }
  }, { rootMargin: '-60px 0px -70% 0px' });
  links.forEach((a, id) => { const el = document.getElementById(id); if (el && (el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'P')) io.observe(el); });
}

/* --- cite popover */
function citeStrings(slug, nid) {
  const s = W.struct[slug], d = meta(slug);
  const n = nid && s ? s.byId[nid] : null;
  const pg = n ? n.pg : null;
  const t = title(slug);
  const link = location.origin + location.pathname + docHref(slug, nid);
  return [
    ['Short', n ? `${n.label}, ${t}` : t],
    ['Full', `${t}${d.refNo && d.refNo.length < 90 && cleanTitle(d.refNo) !== t ? ' (' + d.refNo + ')' : ''}${d.dateIssued ? ', ' + fmtDate(d.dateIssued) : ''}${n ? ', ' + n.label : ''}${pg ? ', p. ' + pg : ''}`],
    ['Link', link]];
}
function openCite(ev, slug, nid) {
  ev.stopPropagation(); closeCite();
  const box = document.createElement('div');
  box.className = 'citebox'; box.id = 'citebox';
  const n = nid && W.struct[slug] ? W.struct[slug].byId[nid] : null;
  box.innerHTML = `<b>${n ? 'Cite ' + esc(n.label) : 'Cite this instrument'}</b>` + citeStrings(slug, nid).map(([k, v]) =>
    `<div class="cr"><small style="width:36px">${k}</small><span>${esc(v)}</span><button onclick="copy(this.previousElementSibling.textContent,this)">Copy</button></div>`).join('') +
    (n && n.pg ? `<div style="margin-top:6px"><a onclick="viewPdf('${esc(slug)}',null,${n.pg})">Open page ${n.pg} of the PDF</a></div>` : '');
  document.body.appendChild(box);
  const r = ev.target.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.left + scrollX, scrollX + innerWidth - box.offsetWidth - 12)) + 'px';
  box.style.top = (r.bottom + scrollY + 6) + 'px';
}
function closeCite() { const b = $('citebox'); if (b) b.remove(); }
document.addEventListener('click', e => { if (!e.target.closest('#citebox')) closeCite(); });

/* ------------------------------------------------------------- page previews */
let pvTimer = null, pvEl = null, pvFor = null;
function hidePreview() { clearTimeout(pvTimer); if (pvEl) pvEl.style.display = 'none'; pvFor = null; }
document.addEventListener('mouseover', e => {
  const a = e.target.closest('[data-pv]');
  if (pvEl && pvEl.contains(e.target)) { clearTimeout(pvTimer); return; }
  if (!a) { if (pvFor) { clearTimeout(pvTimer); pvTimer = setTimeout(hidePreview, 250); } return; }
  if (a === pvFor) { clearTimeout(pvTimer); return; }
  clearTimeout(pvTimer);
  pvTimer = setTimeout(() => showPreview(a), 450);
});
function nodeText(s, n, max) {
  let t = s.text.slice(n.s, Math.min(n.e, n.s + (max || 700))).replace(/\n+/g, ' ');
  return t + (n.e - n.s > (max || 700) ? '…' : '');
}
async function previewContent(spec) {
  const [kind, rest] = [spec[0], spec.slice(2)];
  if (kind === 't') {
    const s = W.s; const t = s && s.terms[+rest]; if (!t) return null;
    const n = t.node && s.byId[t.node];
    return { h: t.term, k: 'Defined term' + (n ? ' · ' + n.label : ''), b: esc(t.def), f: `<a href="#/term/${enc(t.term.toLowerCase().replace(/^the\s+/, ''))}">Other definitions in the repository →</a>` };
  }
  const [slug, node] = rest.split('#');
  const d = meta(slug);
  if (kind === 'd' || !node) {
    let b = '';
    try { const s = await loadStruct(slug); b = leadText(slug, s).replace(/<a [^>]*>|<\/a>/g, ''); }
    catch (_) { b = esc(typeNoun(d.type)); }
    return { h: title(slug), k: [d.type, fmtDate(d.dateIssued)].filter(Boolean).join(' · '), b, f: isDraft(slug) ? '<span class="pill draft">Draft</span>' : '' };
  }
  try {
    const s = await loadStruct(slug);
    const n = s.byId[node]; if (!n) return null;
    const body = n.bad
      ? `<span class="muted">The extracted text of this provision is unreliable (scanned or bilingual source). ${n.pg ? `Read it in the original PDF at <a onclick="viewPdf('${esc(slug)}',null,${n.pg})">page ${n.pg}</a>.` : 'Read it in the original PDF.'}</span>`
      : esc(nodeText(s, n));
    return { h: n.label + (n.h && !n.snip && !n.bad ? ' — ' + n.h : ''), k: title(slug) + (n.pg ? ' · p. ' + n.pg : ''), b: body,
      f: (isDraft(slug) ? '<span class="pill draft">Draft — not in force</span>' : '<span></span>') + `<a href="${docHref(slug, node)}">Open ${esc(n.label)} →</a>` };
  } catch (_) { return null; }
}
async function showPreview(a) {
  pvFor = a;
  const c = await previewContent(a.dataset.pv);
  if (pvFor !== a || !c) return;
  if (!pvEl) { pvEl = document.createElement('div'); pvEl.className = 'pvw'; document.body.appendChild(pvEl); pvEl.addEventListener('mouseleave', () => { pvTimer = setTimeout(hidePreview, 250); }); }
  pvEl.innerHTML = `<div class="pv-h">${esc(c.h)}</div><div class="pv-k">${esc(c.k)}</div><div class="pv-b">${c.b}</div>${c.f ? `<div class="pv-f">${c.f}</div>` : ''}`;
  pvEl.style.display = 'block';
  const r = a.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left + scrollX, scrollX + innerWidth - pvEl.offsetWidth - 12));
  let top = r.bottom + scrollY + 6;
  if (r.bottom + pvEl.offsetHeight + 12 > innerHeight) top = r.top + scrollY - pvEl.offsetHeight - 6;
  pvEl.style.left = left + 'px'; pvEl.style.top = top + 'px';
}

/* ------------------------------------------------------------- links + info tabs */
function viewLinks(slug) {
  loading();
  loadStruct(slug).catch(() => null).then(s => {
    const rows = [];
    Object.entries((s && s.citedBy) || {}).forEach(([nid, srcs]) => srcs.forEach(r => rows.push([nid, ...r])));
    const byDoc = new Map();
    rows.forEach(r => { if (!byDoc.has(r[1])) byDoc.set(r[1], []); byDoc.get(r[1]).push(r); });
    const back = {};
    Object.entries(W.docs).forEach(([oid, d]) => Object.entries(d.relations || {}).forEach(([k, ts]) => (ts || []).forEach(t => {
      if (t.split('#')[0] === slug && oid !== slug) (back[k] = back[k] || new Set()).add(oid);
    })));
    const sm = W.sum[slug] || {};
    const amendedBy = sm.amendedBy || [];
    const items = [...byDoc.entries()].sort((a, b) => title(a[0]).localeCompare(title(b[0])));
    page({ h1: 'Pages that link to “' + esc(title(slug)) + '”', docTitle: 'What links here', ...docTabs(slug, 'links'),
      body: `<p>The following instruments link to ${docLink(slug)}:</p>
        ${amendedBy.length ? `<h2>Amendments</h2><ul>${amendedBy.map(x => `<li>${docLink(x)} <span class="muted small">(amends this instrument)</span></li>`).join('')}</ul>` : ''}
        ${items.length ? `<h2>Citations in other instruments</h2><ul>${items.map(([src, rs]) => {
          const det = rs.filter(r => r[0] && s.byId[r[0]]).map(r => `${r[2] ? `<a href="${docHref(src, r[2])}">${esc(r[3] || r[2])}</a> → ` : ''}<a href="${docHref(slug, r[0])}">${esc(s.byId[r[0]].label)}</a>`);
          return `<li>${docLink(src)}${det.length ? ` <span class="muted small">— ${det.join('; ')}</span>` : ''}</li>`;
        }).join('')}</ul>` : ''}
        ${Object.keys(back).length ? `<h2>Recorded relations</h2><ul>${Object.entries(back).map(([k, set]) => [...set].map(o => `<li>${docLink(o)} <span class="muted small">(${esc((REL_LABELS[k] || k).toLowerCase())} this)</span></li>`).join('')).join('')}</ul>` : ''}
        ${!items.length && !amendedBy.length && !Object.keys(back).length ? '<p class="muted">No instrument in the repository links here.</p>' : ''}` });
  });
}
function viewInfo(slug) {
  loading();
  loadStruct(slug).catch(() => null).then(s => {
    const d = meta(slug), sm = W.sum[slug] || {}, src = d._source || {};
    const tr = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    const body = `<h2>Basic information</h2><table class="wikitable">
      ${tr('Display title', esc(title(slug)))}${tr('Title as listed by IRDAI', esc(d.title || ''))}${tr('Page id', `<code>${esc(slug)}</code>`)}
      ${tr('Type', esc(d.type || ''))}${tr('IRDAI listing', esc(d.sourceCategory || ''))}${tr('Date', fmtDate(d.dateIssued))}
      ${tr('First seen by the watcher', fmtDate(src.first_seen))}${tr('Last verified on irdai.gov.in', fmtDate(src.last_seen))}</table>
      ${s ? `<h2>Extraction</h2><table class="wikitable">
      ${tr('Text source', s.source === 'pymupdf-pages' ? 'Plain PDF text layer (fallback)' : 'pymupdf4llm layout extraction')}
      ${tr('Reading text', s.text.length.toLocaleString('en-IN') + ' characters (Hindi and page furniture removed)')}
      ${tr('Provisions', s.nodes.filter(n => !n.toc).length + (s.nodes.some(n => n.toc) ? ` (+${s.nodes.filter(n => n.toc).length} in the arrangement of sections)` : ''))}
      ${tr('Citable chunks', s.chunks.length)}${tr('PDF pages anchored', `${new Set((s.pages || []).map(p => p[1] + ':' + p[2])).size} of ${(s.atts || []).reduce((a, x) => a + (x.pages || 0), 0)}`)}
      ${tr('Defined terms', s.terms.length)}${tr('Cross-references', `${(s.xrefs || []).length} (${(s.xrefs || []).filter(x => x.node).length} to a specific provision)`)}
      ${tr('Attachments', (s.atts || []).map(a => `${esc(a.name || 'attachment ' + a.n)}${a.dup ? ' <span class="muted">(duplicate of ' + a.dup + ')</span>' : ''}${a.file ? ' — <code>' + esc(a.file) + '</code>' : ''}`).join('<br>'))}</table>
      <h2>Chunks as indexed for search</h2><p class="muted small">Each chunk is aligned to provisions and carries its page; these are the passages the Ask feature retrieves and cites.</p>
      <table class="wikitable full"><tr><th>#</th><th>Provisions</th><th>Page</th><th>Text</th></tr>${s.chunks.slice(0, 60).map(c => `<tr><td>${c.i}</td><td>${(c.n || []).slice(0, 4).map(id => esc(s.byId[id] ? s.byId[id].label : id)).join(', ')}${(c.n || []).length > 4 ? '…' : ''}</td><td>${c.pg || ''}</td><td class="small">${esc(s.text.slice(c.s, Math.min(c.e, c.s + 220)))}…</td></tr>`).join('')}</table>
      ${s.chunks.length > 60 ? `<p class="muted small">Showing 60 of ${s.chunks.length}.</p>` : ''}` : '<p class="muted">No extracted text.</p>'}`;
    page({ h1: 'Information for “' + esc(title(slug)) + '”', docTitle: 'Page information', ...docTabs(slug, 'info'), body });
  });
}

/* ------------------------------------------------------------- categories */
function catList(slugs, sortBy) {
  if (sortBy === 'date') {
    const by = {};
    slugs.forEach(k => { const y = String(meta(k).dateIssued || '').slice(0, 4) || 'Undated'; (by[y] = by[y] || []).push(k); });
    return Object.keys(by).sort().reverse().map(y => `<h3>${y}</h3><ul>${by[y].sort((a, b) => (meta(b).dateIssued || '').localeCompare(meta(a).dateIssued || '')).map(k => `<li>${docLink(k)} <span class="muted small">${fmtDate(meta(k).dateIssued, true)}</span></li>`).join('')}</ul>`).join('');
  }
  const by = {};
  slugs.forEach(k => { const L = (title(k).replace(/^(the|insurance regulatory and development authority( of india)?)\s+/i, '').match(/[A-Za-z0-9]/) || ['#'])[0].toUpperCase(); (by[L] = by[L] || []).push(k); });
  return `<div class="cols">${Object.keys(by).sort().map(L => `<h3>${L}</h3><ul>${by[L].sort((a, b) => title(a).localeCompare(title(b))).map(k => `<li>${docLink(k)}</li>`).join('')}</ul>`).join('')}</div>`;
}
function viewCategory(type, params) {
  const sortBy = params.get('sort') || (['Circulars', 'Orders', 'Exposure Drafts', 'Notices', 'Notifications'].includes(type) ? 'date' : 'az');
  const year = params.get('year') || '';
  const src = params.get('src') || '';   // IRDAI listing (e.g. Orders: "Orders" vs "Warnings & Penalties")
  let slugs = Object.keys(W.docs).filter(k => W.docs[k].type === type);
  const srcs = [...new Set(slugs.map(k => meta(k).sourceCategory).filter(Boolean))].sort();
  if (src) slugs = slugs.filter(k => meta(k).sourceCategory === src);
  const years = [...new Set(slugs.map(k => String(meta(k).dateIssued || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  if (year) slugs = slugs.filter(k => String(meta(k).dateIssued || '').startsWith(year));
  const base = '#/type/' + enc(type);
  const sq = src ? '&src=' + enc(src) : '';
  page({ h1: 'Category:' + esc(type), tabsL: [{ label: 'Category', sel: true, href: base }],
    body: `<p>This category contains ${TYPE_DESC[type] || 'instruments'}.</p>
      <div class="cat-ctrl"><span>Sort: ${sortBy === 'az' ? '<b>A–Z</b>' : `<a href="${base}?sort=az${year ? '&year=' + year : ''}${sq}">A–Z</a>`} · ${sortBy === 'date' ? '<b>Newest</b>' : `<a href="${base}?sort=date${year ? '&year=' + year : ''}${sq}">Newest</a>`}</span>
        <label>Year <select onchange="location.hash='${base}?sort=${sortBy}${sq}'+(this.value?'&year='+this.value:'')"><option value="">All</option>${years.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
        ${srcs.length > 1 ? `<label>IRDAI listing <select onchange="location.hash='${base}?sort=${sortBy}${year ? '&year=' + year : ''}'+(this.value?'&src='+encodeURIComponent(this.value):'')"><option value="">All</option>${srcs.map(s => `<option value="${esc(s)}" ${s === src ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : ''}</div>
      <h2>Pages in category “${esc(type)}”</h2><p class="muted small">The following ${slugs.length} pages are in this category${year ? ' for ' + year : ''}${src ? ' from the IRDAI listing “' + esc(src) + '”' : ''}.</p>${catList(slugs, sortBy)}` });
}
function viewYear(y) {
  const slugs = Object.keys(W.docs).filter(k => String(meta(k).dateIssued || '').startsWith(y));
  const by = {};
  slugs.forEach(k => { const t = meta(k).type; (by[t] = by[t] || []).push(k); });
  page({ h1: 'Category:Instruments of ' + esc(y), tabsL: [{ label: 'Category', sel: true, href: '#/year/' + y }],
    body: `<p>${slugs.length} instruments dated ${esc(y)}. <a href="#/year/${+y - 1}">← ${+y - 1}</a> · <a href="#/year/${+y + 1}">${+y + 1} →</a></p>` +
      TYPE_ORDER.filter(t => by[t]).map(t => `<h2>${t} <span class="hsub">${by[t].length}</span></h2><ul>${by[t].sort((a, b) => (meta(a).dateIssued || '').localeCompare(meta(b).dateIssued || '')).map(k => `<li>${docLink(k)} <span class="muted small">${fmtDate(meta(k).dateIssued, true)}</span></li>`).join('')}</ul>`).join('') });
}
function viewAll() {
  page({ h1: 'All instruments', tabsL: [{ label: 'Special page', sel: true, href: '#/special/all' }],
    body: `<p>${Object.keys(W.docs).length} instruments, alphabetically.</p>${catList(Object.keys(W.docs), 'az')}` });
}
function viewRecent() {
  const ks = Object.keys(W.docs).filter(k => meta(k).dateIssued).sort((a, b) => (meta(b).dateIssued || '').localeCompare(meta(a).dateIssued || '')).slice(0, 120);
  page({ h1: 'Recently issued instruments', tabsL: [{ label: 'Special page', sel: true, href: '#/special/recent' }],
    body: `<table class="wikitable full"><tr><th>Date</th><th>Instrument</th><th>Type</th></tr>${ks.map(k => `<tr><td>${fmtDate(meta(k).dateIssued, true)}</td><td>${docLink(k)}${isDraft(k) ? '<span class="pill draft">draft</span>' : ''}</td><td><a href="#/type/${enc(meta(k).type)}">${esc(meta(k).type)}</a></td></tr>`).join('')}</table>` });
}
function viewStats() {
  const st = W.stats || {};
  const counts = {};
  Object.keys(W.docs).forEach(k => { const t = W.docs[k].type; counts[t] = (counts[t] || 0) + 1; });
  page({ h1: 'Statistics', tabsL: [{ label: 'Special page', sel: true, href: '#/special/stats' }],
    body: `<table class="wikitable"><tr><th>Instruments listed</th><td>${Object.keys(W.docs).length}</td></tr><tr><th>With extracted English text</th><td>${st.docs}</td></tr>
      <tr><th>Citable provisions</th><td>${(st.provisions || 0).toLocaleString('en-IN')}</td></tr><tr><th>Search chunks</th><td>${(st.chunks || 0).toLocaleString('en-IN')}</td></tr>
      <tr><th>Defined terms</th><td>${(st.terms || 0).toLocaleString('en-IN')}</td></tr><tr><th>Provision-level citations</th><td>${(st.citedBy || 0).toLocaleString('en-IN')}</td></tr><tr><th>Built</th><td>${esc(st.built || '')}</td></tr></table>
      <h2>By type</h2><table class="wikitable">${TYPE_ORDER.filter(t => counts[t]).map(t => `<tr><th><a href="#/type/${enc(t)}">${t}</a></th><td>${counts[t]}</td></tr>`).join('')}</table>
      <h2>Most-cited instruments</h2><ol>${(st.mostCitedDocs || []).map(x => `<li>${docLink(x.slug)} — ${x.count}</li>`).join('')}</ol>` });
}

/* ------------------------------------------------------------- entity + term pages */
function viewEntity(name) {
  loading();
  loadEnts().then(E => {
    const e = E[name];
    if (!e) { page({ h1: esc(name), body: '<p class="muted">Not mentioned in any instrument.</p>' }); return; }
    page({ h1: esc(name), tabsL: [{ label: 'Entity', sel: true, href: '#/entity/' + enc(name) }], tagline: esc(e.cat),
      body: `<p class="lead"><b>${esc(name)}</b> is mentioned ${e.total.toLocaleString('en-IN')} times across ${e.docs.length}${e.docs.length >= 60 ? '+' : ''} instruments in the repository. The instruments mentioning it most often:</p>
        <table class="wikitable full"><tr><th>Instrument</th><th>Type</th><th>Date</th><th>Mentions</th></tr>${e.docs.map(([k, n]) => `<tr><td>${docLink(k)}${isDraft(k) ? '<span class="pill draft">draft</span>' : ''}</td><td>${esc(meta(k).type || '')}</td><td>${fmtDate(meta(k).dateIssued, true)}</td><td>${n}</td></tr>`).join('')}</table>` });
  });
}
function viewTerm(key) {
  loading();
  loadTerms().then(T => {
    const es = (T[key.toLowerCase()] || []).slice().sort((a, b) => (meta(b[0]).dateIssued || '').localeCompare(meta(a[0]).dateIssued || ''));
    page({ h1: esc(key.charAt(0).toUpperCase() + key.slice(1)), tabsL: [{ label: 'Defined term', sel: true, href: '#/term/' + enc(key) }], tagline: 'Definitions across the repository',
      body: es.length ? `<p class="lead"><b>${esc(key)}</b> is defined in ${es.length} instrument${es.length > 1 ? 's' : ''}, newest first:</p>
        ${es.map(([k, node, label, def]) => `<h3>${docLink(k)}${isDraft(k) ? '<span class="pill draft">draft</span>' : ''}</h3><p class="muted small">${label ? `<a href="${docHref(k, node)}">${esc(label)}</a> · ` : ''}${esc(meta(k).type || '')}, ${fmtDate(meta(k).dateIssued)}</p><blockquote style="margin:.2em 0 1em 1.4em;border-left:3px solid var(--border-light);padding-left:12px">${esc(def)}</blockquote>`).join('')}`
        : `<p class="muted">No instrument defines “${esc(key)}”. <a href="#/search?q=${enc(key)}">Search the text</a>.</p>` });
  });
}

/* ------------------------------------------------------------- search */
function titleMatches(q) {
  const toks = q.toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!toks.length) return [];
  return Object.keys(W.docs).map(k => {
    const t = title(k).toLowerCase() + ' ' + (meta(k).refNo || '').toLowerCase();
    const hit = toks.filter(x => t.includes(x)).length;
    return [k, hit / toks.length + (t.startsWith(toks.join(' ')) ? .5 : 0)];
  }).filter(x => x[1] >= .99).sort((a, b) => b[1] - a[1] || (meta(b[0]).dateIssued || '').localeCompare(meta(a[0]).dateIssued || '')).slice(0, 12).map(x => x[0]);
}
function viewSearch(q) {
  const tm = titleMatches(q);
  page({ h1: 'Search results', tabsL: [{ label: 'Special page', sel: true, href: '#/search?q=' + enc(q) }],
    body: `<form class="sr-box" onsubmit="event.preventDefault();location.hash='#/search?q='+encodeURIComponent(this.q.value)"><input name="q" value="${esc(q)}"><button>Search</button></form>
      <p class="sr-meta">${q && !window.STATIC_SITE ? `<a href="#/ask?q=${enc(q)}">Ask “${esc(q)}” as a question</a> — get a cited answer instead.` : ''}</p>
      ${tm.length ? `<h2>Instrument titles</h2>${tm.map(k => `<div class="sr"><div class="st">${docLink(k)}${isDraft(k) ? '<span class="pill draft">draft</span>' : ''}</div><div class="sm">${esc(meta(k).type || '')} · ${fmtDate(meta(k).dateIssued)}</div></div>`).join('')}` : ''}
      <h2>Provisions</h2><div id="psg"><p class="muted"><span class="spin"></span>Searching the text of every instrument…</p></div>` });
  if (!q) { $('psg').innerHTML = ''; return; }
  (window.STATIC_SITE ? staticSearch(q, 20) : getJSON('/api/search?k=20&q=' + enc(q))).then(r => {
    const el = $('psg'); if (!el) return;
    const terms = (q.toLowerCase().match(/[a-z0-9]{3,}/g) || []).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const bold = s => terms.length ? s.replace(new RegExp('\\b(' + terms.join('|') + ')', 'gi'), '<b class="q">$1</b>') : s;
    el.innerHTML = `<p class="sr-meta">${r.results.length} matching provisions (${r.took_s}s)</p>` + r.results.map(x =>
      `<div class="sr"><div class="st"><a href="${docHref(x.slug, (x.nodes || [])[0], x.s + '-' + x.e)}" data-pv="${(x.nodes || [])[0] ? 'n:' + esc(x.slug) + '#' + esc(x.nodes[0]) : 'd:' + esc(x.slug)}">${esc(x.label ? x.label + ' — ' : '')}${esc(title(x.slug))}</a>${(x.flags || []).includes('draft') ? '<span class="pill draft">draft</span>' : ''}</div>
        <div class="ss">${bold(esc(x.text.slice(0, 300)))}${x.text.length > 300 ? '…' : ''}</div><div class="sm">${esc(x.type)} · ${fmtDate(x.date)}${x.pg ? ' · p. ' + x.pg : ''}</div></div>`).join('');
  }).catch(() => { const el = $('psg'); if (el) el.innerHTML = '<p class="muted">Full-text search needs the local server: <code>python local/server.py</code>.</p>'; });
}

/* ------------------------------------------------------------- ask */
const EXAMPLES = ['Within how many hours must an insurer report a cyber incident to IRDAI?', 'What is the free look period for a life insurance policy?',
  'Can an insurer repudiate a life policy for misstatement after three years?', 'How many insurers can a corporate agent tie up with?',
  'What is the timeline for settling a health insurance claim?', 'Who can be appointed as an Appointed Actuary?'];
const ASK = {};
function viewAsk(q) {
  page({ h1: 'Ask the repository', tabsL: [{ label: 'Special page', sel: true, href: '#/ask' }],
    tagline: 'Answers are written only from retrieved provisions. Every statement carries a reference; quotations are checked word for word against the instrument.',
    body: `<form class="sr-box" onsubmit="event.preventDefault();location.hash='#/ask?q='+encodeURIComponent(this.q.value)"><textarea name="q" placeholder="Ask a question about IRDAI law…" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();this.form.requestSubmit();}">${esc(q)}</textarea><button>Ask</button></form>
      ${q ? '' : `<div class="examples">${EXAMPLES.map(x => `<a href="#/ask?q=${enc(x)}">${esc(x)}</a>`).join('')}</div>`}<div id="askOut"></div>` });
  if (window.STATIC_SITE) {
    // the published copy has no model behind it: Ask stays a stub
    $('askOut').innerHTML = `<div class="ambox"><span class="ai">ℹ</span><div><b>Ask is not available on this public copy.</b> Cited answers are drafted by a language model that runs only in the local version of the repository.${q ? ` Meanwhile, <a href="#/search?q=${enc(q)}">search the provisions for “${esc(q)}”</a>.` : ''}</div></div>`;
    return;
  }
  if (!q) return;
  const out = $('askOut');
  out.innerHTML = '<p class="muted"><span class="spin"></span>Retrieving provisions and drafting a referenced answer (about 15–30 seconds)…</p>';
  fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) })
    .then(r => r.json()).catch(() => ({ error: 'The local server is not reachable. Start it with python local/server.py and open http://127.0.0.1:8770/.' }))
    .then(r => { const el = $('askOut'); if (!el) return; if (r.error) { el.innerHTML = `<div class="ambox warn"><span class="ai">⚠</span><div>${esc(r.error)}</div></div>`; return; } ASK.r = r; el.innerHTML = answerHTML(r); });
}
function answerHTML(r) {
  // number references in order of first use, like Wikipedia footnotes
  const order = [];
  const use = e => { if (!order.includes(e)) order.push(e); return order.indexOf(e) + 1; };
  const by = {}; r.evidence.forEach(e => (by[e.eid] = e));
  const sup = c => by[c] ? `<sup class="ref"><a href="#ref-${use(c)}" onclick="event.preventDefault();gotoAnchor('ref-${use(c)}')">[${use(c)}]</a></sup>` : '';
  const shortRefs = (r.short_cites || []).map(sup).join('');
  const body = r.sentences.map(s => {
    let t = esc(s.text) + s.cites.filter(c => by[c]).map(sup).join('');
    if (s.status === 'unsupported') t += ' <span class="cn">[citation needed]</span>';
    if (s.status === 'quote-mismatch') t += ' <span class="cn">[quotation not verified]</span>';
    return t;
  }).join(' ');
  const quotesFor = eid => r.sentences.flatMap(s => s.quotes.filter(q => q.e === eid && (q.ok === 'exact' || q.ok === 'loose')));
  const refItem = (eid, k) => {
    const e = by[eid];
    const qs = quotesFor(eid);
    const hl = qs[0] && qs[0].loc ? qs[0].loc.join('-') : e.s + '-' + e.e;
    return `<li id="ref-${k}"><a href="${docHref(e.slug, (e.nodes || [])[0], hl)}" data-pv="${(e.nodes || [])[0] ? 'n:' + esc(e.slug) + '#' + esc(e.nodes[0]) : 'd:' + esc(e.slug)}">${esc(e.label || 'Text')}</a>, <i>${esc(title(e.slug))}</i>${e.pg ? `, <a onclick="loadStruct('${esc(e.slug)}').then(s=>openPdf(pdfUrl('${esc(e.slug)}',s,${e.att || 'null'},${e.pg}),'p. ${e.pg}'))">p. ${e.pg}</a>` : ''}.${(e.flags || []).includes('draft') ? ' <span class="pill draft">draft</span>' : ''}
      ${qs.slice(0, 2).map(q => ` <span class="q">“${esc(q.q)}”</span>`).join('')}</li>`;
  };
  const unused = r.evidence.filter(e => !order.includes(e.eid));
  const c = r.check || {};
  return `<div class="ans"><p class="short"><b>${esc(r.short_answer || '')}</b>${shortRefs}</p><p>${body}</p>
      ${r.gaps ? `<p class="muted small"><b>Not settled by the sources:</b> ${esc(r.gaps)}</p>` : ''}</div>
    <h2>References</h2><div class="reflist"><ol>${order.map((eid, i) => refItem(eid, i + 1)).join('')}</ol></div>
    ${unused.length ? `<details style="margin-top:10px"><summary class="small">Other retrieved passages (${unused.length})</summary><ul class="small">${unused.map(e => `<li><a href="${docHref(e.slug, (e.nodes || [])[0], e.s + '-' + e.e)}">${esc(e.label || 'Text')}</a>, <i>${esc(title(e.slug))}</i>${e.pg ? ', p. ' + e.pg : ''}</li>`).join('')}</ul></details>` : ''}
    <p class="ans-foot">${c.verified || 0} of ${c.sentences || 0} statements verified word for word against the cited text · ${esc(r.engine || '')}${r.engine_error ? ' (fallback: ' + esc(r.engine_error) + ')' : ''} · ${r.timing.retrieve_s + r.timing.answer_s | 0}s. Research aid — confirm against the official instrument.</p>`;
}

/* ------------------------------------------------------------- header: search, menus, appearance */
function wireHeader() {
  const inp = $('q'), box = $('sugg');
  let sel = -1, items = [];
  const render = () => {
    const q = inp.value.trim();
    if (q.length < 2) { box.style.display = 'none'; return; }
    items = titleMatches(q).slice(0, 8);
    box.innerHTML = items.map((k, i) => `<a href="${docHref(k)}" class="${i === sel ? 'on' : ''}">${esc(title(k))}<small>${esc(meta(k).type || '')} · ${fmtDate(meta(k).dateIssued, true)}</small></a>`).join('') +
      `<a class="more ${sel === items.length ? 'on' : ''}" href="#/search?q=${enc(q)}">Search for pages containing <b>${esc(q)}</b></a>`;
    box.style.display = 'block';
  };
  inp.addEventListener('input', () => { sel = -1; render(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, -1); render(); e.preventDefault(); }
    else if (e.key === 'Escape') box.style.display = 'none';
  });
  $('sform').addEventListener('submit', e => {
    e.preventDefault();
    const q = inp.value.trim(); if (!q) return;
    box.style.display = 'none';
    if (sel >= 0 && sel < items.length) location.hash = docHref(items[sel]);
    else location.hash = '#/search?q=' + enc(q);
    inp.blur();
  });
  inp.addEventListener('blur', () => setTimeout(() => (box.style.display = 'none'), 180));
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('click', () => { box.style.display = 'none'; inp.value = ''; });
  const types = {};
  Object.keys(W.docs).forEach(k => { types[W.docs[k].type] = (types[W.docs[k].type] || 0) + 1; });
  $('mmTypes').innerHTML = TYPE_ORDER.filter(t => types[t]).map(t => `<a href="#/type/${enc(t)}">${t}</a>`).join('');
  const toggle = (btn, menu) => $(btn).addEventListener('click', e => { e.stopPropagation(); const m = $(menu); const o = !m.classList.contains('open'); document.querySelectorAll('.dropdown.open').forEach(x => x.classList.remove('open')); m.classList.toggle('open', o); });
  toggle('mmBtn', 'mainMenu'); toggle('apBtn', 'apMenu');
  document.addEventListener('click', e => { if (!e.target.closest('.dropdown')) document.querySelectorAll('.dropdown.open').forEach(x => x.classList.remove('open')); });
  document.querySelectorAll('.dropdown a').forEach(a => a.addEventListener('click', () => a.closest('.dropdown').classList.remove('open')));
  // appearance
  const ap = { fs: store('ap.fs') || 'standard', w: store('ap.w') || 'standard', c: store('ap.c') || 'auto' };
  const apply = () => {
    const h = document.documentElement;
    h.classList.toggle('fs-small', ap.fs === 'small'); h.classList.toggle('fs-large', ap.fs === 'large');
    h.classList.toggle('wide', ap.w === 'wide');
    h.classList.toggle('dark', ap.c === 'dark' || (ap.c === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches));
    document.querySelectorAll('#apMenu input').forEach(i => (i.checked = ap[i.name] === i.value));
  };
  document.querySelectorAll('#apMenu input').forEach(i => i.addEventListener('change', () => { ap[i.name] = i.value; store('ap.' + i.name, i.value); apply(); }));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
  apply();
}

/* ------------------------------------------------------------- boot */
Promise.all([
  getJSON('data/struct/_docs.json').then(x => (W.sum = x)).catch(() => {}),
  getJSON('data/struct/_stats.json').then(x => (W.stats = x)).catch(() => {}),
]).then(() => {
  wireHeader();
  window.addEventListener('hashchange', router);
  router();
});
