/* IRDAI Repository — subject portals (Wikipedia "Portal:" pages).
   Data: data/struct/_subjects.json from local/subjects.py:
     { subjects: {key: {title, blurb, intro, count, primary, related}}, docs: {slug: [key, ...]}, order: [...] }
   Loaded after wiki.js; it reuses wiki.js globals (W, page, docLink, meta, title, esc, enc, fmtDate, isDraft,
   TYPE_ORDER, catList, gotoAnchor) and attaches to it by wrapping a few global functions instead of editing them:
     router      -> adds #/portal/<key>, #/portals and waits for the subject data
     viewMain    -> "Subject portals" grid on the Main Page
     infobox     -> "Subjects" row
     catlinks    -> portal bar + subject categories at the foot of an instrument
     viewAll     -> subject filter on Special:All pages
     viewSearch  -> portal suggestions above the results */
(function () {
  'use strict';
  const SJ = { data: null, p: null, idx: null };
  const DATE_SORTED = new Set(['Circulars', 'Orders', 'Exposure Drafts', 'Notices', 'Notifications', 'Master Circulars', 'Reports', 'Forms']);
  const PRINCIPAL = ['Acts', 'Rules', 'Regulations'];

  function load() {
    if (!SJ.p) SJ.p = fetch('data/struct/_subjects.json').then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => (SJ.data = d)).catch(() => (SJ.data = { subjects: {}, docs: {}, order: [] }));
    return SJ.p;
  }
  const subs = () => (SJ.data && SJ.data.subjects) || {};
  const order = () => ((SJ.data && SJ.data.order) || Object.keys(subs())).filter(k => subs()[k]);
  const keysOf = slug => ((SJ.data && SJ.data.docs) || {})[slug] || [];
  const pHref = k => '#/portal/' + enc(k);
  const pTitle = k => (subs()[k] || {}).title || k;
  const known = slug => !!(W.docs[slug] || W.sum[slug]);
  const dateOf = slug => meta(slug).dateIssued || '';
  const byDateDesc = (a, b) => dateOf(b.slug || b).localeCompare(dateOf(a.slug || a));

  /* slug lists per subject: [{slug, rank}] (rank 0 = principal subject), restricted to known documents */
  function index() {
    if (SJ.idx) return SJ.idx;
    const idx = {};
    order().forEach(k => (idx[k] = []));
    Object.keys((SJ.data && SJ.data.docs) || {}).forEach(slug => {
      if (!known(slug)) return;
      SJ.data.docs[slug].forEach((k, i) => { (idx[k] = idx[k] || []).push({ slug, rank: i }); });
    });
    return (SJ.idx = idx);
  }
  const countOf = k => (index()[k] || []).length;

  function isRepealed(slug) {
    const r = meta(slug).relations || {};
    return !!((r.repealedBy || []).length || (r.supersededBy || []).length || (r.withdrawnBy || []).length);
  }
  function isAmending(slug) {
    const d = meta(slug), sm = W.sum[slug] || {};
    if (sm.amends) return true;
    return d.type !== 'Acts' && /\bamendments?\b/i.test(title(slug)) && !/consolidated|updated|as amended/i.test(title(slug));
  }
  const pill = slug => (isDraft(slug) ? '<span class="pill draft">draft</span>' : '') + (isRepealed(slug) ? '<span class="pill">superseded</span>' : '');
  const row = slug => `<li>${docLink(slug)}${pill(slug)} <span class="muted small">— ${esc(meta(slug).type || '')}${dateOf(slug) ? ', ' + fmtDate(dateOf(slug), true) : ''}</span></li>`;
  const MORE = n => `<button class="showmore" onclick="this.previousElementSibling.querySelectorAll('.collapsed-more').forEach(x=>x.classList.remove('collapsed-more'));this.remove()">Show all ${n}</button>`;
  function limited(items, n, fmt) {
    const f = fmt || row;
    return `<ul>${items.map((s, i) => (i < n ? f(s) : f(s).replace('<li>', '<li class="collapsed-more">'))).join('')}</ul>${items.length > n ? MORE(items.length) : ''}`;
  }

  /* ------------------------------------------------------------ portal page */
  function principalRow(slug) {
    const sm = W.sum[slug] || {}, d = meta(slug);
    const bits = [esc(d.type || '')];
    if (dateOf(slug)) bits.push(String(dateOf(slug)).slice(0, 4));
    if (sm.amendedBy && sm.amendedBy.length) bits.push(`amended ${sm.amendedBy.length}×`);
    if (sm.citedBy) bits.push(`cited ${sm.citedBy}×`);
    return `<li>${docLink(slug)}${pill(slug)} <span class="muted small">— ${bits.join(' · ')}</span></li>`;
  }
  function typeList(type) {
    return ['Acts', 'Rules', 'Regulations', 'Notifications', 'Master Circulars', 'Circulars', 'Guidelines', 'Orders', 'Notices', 'Exposure Drafts'].indexOf(type);
  }

  function viewPortal(key, params) {
    const S = subs()[key];
    if (!S) { page({ h1: 'Portal not found', body: `<p>There is no subject portal <code>${esc(key)}</code>. <a href="#/portals">See all subject portals</a>.</p>` }); return; }
    const all = index()[key] || [];
    const scope = params.get('scope') === 'primary' ? 'primary' : 'all';
    const typeF = params.get('type') || '';
    const members = scope === 'primary' ? all.filter(m => m.rank === 0) : all;
    const nPrimary = all.filter(m => m.rank === 0).length;
    const base = pHref(key);
    const byType = {};
    members.forEach(m => { const t = meta(m.slug).type || 'Other'; (byType[t] = byType[t] || []).push(m.slug); });
    const types = Object.keys(byType).sort((a, b) => {
      const ia = (TYPE_ORDER || []).indexOf(a), ib = (TYPE_ORDER || []).indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
    const typeSlugs = t => byType[t].slice().sort(DATE_SORTED.has(t)
      ? (a, b) => dateOf(b).localeCompare(dateOf(a))
      : (a, b) => title(a).localeCompare(title(b)));

    // related portals: co-occurrence over the documents actually shown
    const co = {};
    all.forEach(m => keysOf(m.slug).forEach(k => { if (k !== key) co[k] = (co[k] || 0) + 1; }));
    const related = Object.keys(co).sort((a, b) => co[b] - co[a]).slice(0, 6);

    const ctrl = `<div class="cat-ctrl sp-ctrl"><span>Show: ${scope === 'all' ? `<b>All ${all.length}</b>` : `<a href="${base}${typeF ? '?type=' + enc(typeF) : ''}">All ${all.length}</a>`} · ${scope === 'primary' ? `<b>Principal subject only ${nPrimary}</b>` : `<a href="${base}?scope=primary${typeF ? '&type=' + enc(typeF) : ''}">Principal subject only ${nPrimary}</a>`}</span></div>`;
    const chips = types.map(t => `<a href="${base}?${scope === 'primary' ? 'scope=primary&' : ''}type=${enc(t)}" class="sp-chip${t === typeF ? ' on' : ''}">${esc(t)} <b>${byType[t].length}</b></a>`).join('');
    const lead = `<p class="lead"><b>Portal:${esc(S.title)}</b> — ${esc(S.intro || S.blurb)}</p>
      <p class="muted small">${all.length.toLocaleString('en-IN')} instruments are filed under this subject, ${nPrimary.toLocaleString('en-IN')} of them with it as their principal subject. Subjects are assigned automatically from titles, department codes, headings and text; one instrument can sit in up to three portals.</p>
      <div class="sp-chips">${chips}</div>${ctrl}`;

    // filtered to one type
    if (typeF) {
      const slugs = byType[typeF] ? typeSlugs(typeF) : [];
      page({ h1: 'Portal:' + esc(S.title), docTitle: 'Portal:' + S.title, tabsL: [{ label: 'Portal', sel: true, href: base }, { label: 'All portals', href: '#/portals' }],
        tagline: esc(S.blurb), body: `${lead}<h2 id="t-${esc(typeF)}">${esc(typeF)} <span class="hsub"><a href="${base}${scope === 'primary' ? '?scope=primary' : ''}">← back to the portal</a></span></h2>
          <p class="muted small">${slugs.length} ${esc(typeF.toLowerCase())} in this portal, ${DATE_SORTED.has(typeF) ? 'newest first' : 'A–Z'}.</p><div class="cols sp-cols">${slugs.length ? `<ul>${slugs.map(row).join('')}</ul>` : '<p class="muted">None.</p>'}</div>${navbox(key)}` });
      return;
    }

    // principal instruments
    const pr = members.filter(m => PRINCIPAL.includes(meta(m.slug).type) && m.rank <= 1).map(m => m.slug);
    const curP = pr.filter(s => !isDraft(s) && !isRepealed(s) && !isAmending(s));
    const otherP = pr.filter(s => !curP.includes(s));
    const cited = s => (W.sum[s] && W.sum[s].citedBy) || 0;
    const rankP = (a, b) => PRINCIPAL.indexOf(meta(a).type) - PRINCIPAL.indexOf(meta(b).type) || cited(b) - cited(a) || dateOf(b).localeCompare(dateOf(a));
    curP.sort(rankP); otherP.sort(rankP);
    const seen = new Set();   // the same instrument is often listed twice (PDF + consolidated copy)
    const uniq = a => a.filter(s => { const k = title(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    curP.splice(0, curP.length, ...uniq(curP)); otherP.splice(0, otherP.length, ...uniq(otherP));
    let principal = curP;
    let ptitle = 'Principal instruments';
    if (curP.length < 4) {   // no statute/rule/regulation backbone: lead with the main guidelines instead
      const g = members.filter(m => meta(m.slug).type === 'Guidelines' && m.rank <= 1 && !isDraft(m.slug) && !isRepealed(m.slug)).map(m => m.slug)
        .sort((a, b) => cited(b) - cited(a) || dateOf(b).localeCompare(dateOf(a))).slice(0, 8);
      principal = curP.concat(g);
    }
    const principalHtml = principal.length ? limited(principal, 10, principalRow) : '<p class="muted">No Acts, Rules or Regulations are filed principally under this subject.</p>';
    const otherHtml = otherP.length ? `<details class="sp-more"><summary>${otherP.length} draft, amending or superseded ${otherP.length > 1 ? 'instruments' : 'instrument'}</summary>${limited(otherP.slice().sort(byDateDesc), 12, principalRow)}</details>` : '';

    const masters = members.filter(m => meta(m.slug).type === 'Master Circulars' && m.rank <= 1).map(m => m.slug).sort(byDateDesc);
    const recent = members.filter(m => dateOf(m.slug)).map(m => m.slug).sort(byDateDesc).slice(0, 10);
    const sectionsHtml = types.map(t => {
      const sl = typeSlugs(t);
      return `<h2 id="t-${esc(t)}">${esc(t)} <span class="hsub"><a href="${base}?${scope === 'primary' ? 'scope=primary&' : ''}type=${enc(t)}">${sl.length} · open list</a></span></h2>${limited(sl, 12)}`;
    }).join('');
    const relHtml = related.length ? `<ul class="sp-rel">${related.map(k => `<li><a href="${pHref(k)}"><b>Portal:${esc(pTitle(k))}</b></a> <span class="muted small">— ${co[k]} shared instruments</span><div class="muted small">${esc((subs()[k] || {}).blurb || '')}</div></li>`).join('')}</ul>` : '<p class="muted">None.</p>';

    const toc = `<div class="vtoc-h"><span>Contents</span><a onclick="toggleToc()">hide</a></div><ul>
      <li><div class="ti"><button class="tg none">▸</button><a href="#" data-goto="__top">(Top)</a></div></li>
      ${[['principal', ptitle], masters.length ? ['masters', 'Master circulars'] : null, ['recent', 'Recent documents'], ['bytype', 'Documents by type'], ['related', 'Related portals']].filter(Boolean)
        .map(([id, l]) => `<li><div class="ti"><button class="tg none">▸</button><a href="#" data-anchor="${id}">${l}</a></div></li>`).join('')}</ul>`;

    page({ h1: 'Portal:' + esc(S.title), docTitle: 'Portal:' + S.title, tabsL: [{ label: 'Portal', sel: true, href: base }, { label: 'All portals', href: '#/portals' }],
      tabsR: [{ label: 'Browse all instruments', href: '#/special/all' }], tagline: esc(S.blurb), toc,
      body: `${lead}
        <div class="mp-grid sp-grid2"><div>
          <div class="mp-box" id="principal"><h2>${ptitle}</h2><div class="mb">${principalHtml}${otherHtml}</div></div>
          ${masters.length ? `<div class="mp-box" id="masters"><h2>Master circulars</h2><div class="mb">${limited(masters, 8)}</div></div>` : ''}
        </div><div>
          <div class="mp-box" id="recent"><h2>Recent documents</h2><div class="mb"><ul>${recent.map(row).join('')}</ul></div></div>
          <div class="mp-box" id="related"><h2>Related portals</h2><div class="mb">${relHtml}<p class="small" style="margin:6px 0 0"><a href="#/portals">All subject portals →</a></p></div></div>
        </div></div>
        <div id="bytype"></div>${sectionsHtml}${navbox(key)}` });
    $('vtoc').onclick = e => {
      const a = e.target.closest('a[data-goto],a[data-anchor]'); if (!a) return;
      e.preventDefault();
      if (a.dataset.goto === '__top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else gotoAnchor(a.dataset.anchor);
      $('vtoc').classList.remove('mob-open');
    };
    const bt = $('bytype'); if (bt) bt.outerHTML = `<h2 id="bytype" style="margin-top:1.4em">Documents by type</h2>`;
  }

  function navbox(cur) {
    return `<div class="navbox sp-nav"><div class="nb-t">Subject portals</div><table><tr><td>${order().map(k =>
      k === cur ? `<b>${esc(pTitle(k))}</b>` : `<a href="${pHref(k)}">${esc(pTitle(k))}</a>`).join('')}</td></tr></table></div>`;
  }

  /* ------------------------------------------------------------ index of portals */
  function viewPortals() {
    const rows = order().map(k => {
      const S = subs()[k], idx = index()[k] || [];
      const reg = idx.filter(m => PRINCIPAL.includes(meta(m.slug).type) && m.rank === 0).length;
      return `<a class="sp-card" href="${pHref(k)}"><b>Portal:${esc(S.title)}</b><span>${esc(S.blurb)}</span><small>${idx.length.toLocaleString('en-IN')} instruments · ${idx.filter(m => m.rank === 0).length} principal${reg ? ' · ' + reg + ' Acts, Rules and Regulations' : ''}</small></a>`;
    }).join('');
    page({ h1: 'Subject portals', docTitle: 'Subject portals', tabsL: [{ label: 'Portal index', sel: true, href: '#/portals' }],
      tagline: 'Browse the repository by subject',
      body: `<p class="lead">Every instrument in the repository is filed under one to three <b>subject portals</b>, the first being its principal subject. A portal gathers the principal Acts, Rules and Regulations on its subject, the master circulars, recent documents, and every other instrument by type.</p><div class="sp-grid">${rows}</div>` });
  }

  /* ------------------------------------------------------------ hooks into wiki.js */
  function installHooks() {
    // router: portal routes + make sure the subject data has arrived
    if (typeof window.router === 'function') {
      const orig = window.router;
      window.router = function () {
        const run = () => {
          const h = location.hash || '';
          const m = h.match(/^#\/portals?(?:\/([^?]*))?(?:\?(.*))?$/);
          if (m) {
            if (typeof hidePreview === 'function') hidePreview();
            if (typeof closeCite === 'function') closeCite();
            const key = decodeURIComponent(m[1] || '');
            if (!key) viewPortals(); else viewPortal(key, new URLSearchParams(m[2] || ''));
            return;
          }
          return orig();
        };
        return SJ.data ? run() : load().then(run);
      };
    }
    // main page: grid of subject portals under the banner
    if (typeof window.viewMain === 'function') {
      const orig = window.viewMain;
      window.viewMain = function () {
        orig();
        const banner = document.querySelector('.mp-banner');
        if (!banner || !order().length) return;
        const el = document.createElement('div');
        el.className = 'mp-box sp-main';
        el.innerHTML = `<h2>Subject portals <span class="hsub"><a href="#/portals">all portals</a></span></h2><div class="mb"><div class="sp-grid">${order().map(k =>
          `<a class="sp-card" href="${pHref(k)}"><b>${esc(pTitle(k))}</b><span>${esc(subs()[k].blurb)}</span><small>${countOf(k).toLocaleString('en-IN')} instruments</small></a>`).join('')}</div></div>`;
        banner.insertAdjacentElement('afterend', el);
      };
    }
    // infobox: Subjects row
    if (typeof window.infobox === 'function') {
      const orig = window.infobox;
      window.infobox = function (slug, s) {
        let h = orig(slug, s);
        const ks = keysOf(slug);
        if (!ks.length) return h;
        const r = `<tr><th>Subjects</th><td>${ks.map((k, i) => `<a href="${pHref(k)}">${i === 0 ? '<b>' + esc(pTitle(k)) + '</b>' : esc(pTitle(k))}</a>`).join('<br>')}</td></tr>`;
        const at = h.indexOf('<tr><th>Issued by</th>');
        return at >= 0 ? h.slice(0, at) + r + h.slice(at) : h.replace(/<\/table>\s*$/, r + '</table>');
      };
    }
    // foot of an instrument: portal bar + subject categories
    if (typeof window.catlinks === 'function') {
      const orig = window.catlinks;
      window.catlinks = function (slug) {
        let h = orig(slug);
        const ks = keysOf(slug);
        if (!ks.length) return h;
        h = h.replace(/<\/div>\s*$/, ks.map(k => `<a href="${pHref(k)}">Subject: ${esc(pTitle(k))}</a>`).join('') + '</div>');
        return `<div class="portalbar"><span class="pb-i">▤</span><span><b>Portals</b>: ${ks.map(k => `<a href="${pHref(k)}">Portal:${esc(pTitle(k))}</a>`).join('')}</span></div>${h}`;
      };
    }
    // Special:All — subject filter
    if (typeof window.viewAll === 'function') {
      const orig = window.viewAll;
      window.viewAll = function () {
        orig();
        const vc = $('vc'); if (!vc || !order().length) return;
        const cur = new URLSearchParams((location.hash.split('?')[1]) || '').get('subject') || '';
        const all = Object.keys(W.docs);
        const sel = document.createElement('div');
        sel.className = 'cat-ctrl';
        sel.innerHTML = `<label>Subject <select id="spFilter"><option value="">All subjects</option>${order().map(k => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(pTitle(k))} (${countOf(k)})</option>`).join('')}</select></label>
          <label><input type="checkbox" id="spPrim"> principal subject only</label>`;
        vc.insertBefore(sel, vc.firstChild);
        const apply = () => {
          const k = $('spFilter').value, prim = $('spPrim').checked;
          const slugs = k ? all.filter(s => { const ks = keysOf(s); return prim ? ks[0] === k : ks.includes(k); }) : all;
          const p = vc.querySelector('p'), cols = vc.querySelector('.cols');
          if (p) p.textContent = `${slugs.length} instruments${k ? ' in Portal:' + pTitle(k) : ''}, alphabetically.`;
          if (cols) cols.outerHTML = catList(slugs, 'az');
        };
        $('spFilter').onchange = apply; $('spPrim').onchange = apply;
        if (cur) apply();
      };
    }
    // search: portals that match the query
    if (typeof window.viewSearch === 'function') {
      const orig = window.viewSearch;
      window.viewSearch = function (q) {
        orig(q);
        const toks = (q || '').toLowerCase().match(/[a-z]{3,}/g) || [];
        const meta_ = document.querySelector('.sr-meta');
        if (!toks.length || !meta_) return;
        const hits = order().filter(k => { const t = (pTitle(k) + ' ' + subs()[k].blurb).toLowerCase(); return toks.some(x => t.includes(x)); }).slice(0, 4);
        if (hits.length) meta_.insertAdjacentHTML('afterend', `<p class="sr-meta sp-sr">Subject portals: ${hits.map(k => `<a href="${pHref(k)}">Portal:${esc(pTitle(k))}</a>`).join(' · ')}</p>`);
      };
    }
  }

  /* main-menu list (index.html has <div id="mmPortals">) */
  function menu() {
    const el = document.getElementById('mmPortals');
    if (!el || !order().length) return;
    el.innerHTML = order().map(k => `<a href="${pHref(k)}">${esc(pTitle(k))}</a>`).join('');
    el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => a.closest('.dropdown').classList.remove('open')));
  }

  installHooks();
  load().then(menu);
  window.SubjectPortals = { load, keysOf, viewPortal, viewPortals };
})();

