/* IRDAI Repository — point-in-time slider.
   Data: data/struct/_timeline.json (local/timeline.py): docs[slug] = {f, ed, role, k,
   E (per-amendment edit lists mapped to that doc's node ids), U (unparsed lines), dup,
   notext}; families[f] = {events[], editions[{name, date, orig, docs, am}]}.

   The bar under the title is a slider on a linear date scale (family start → today),
   divided into segments, one per state of the text (an edition as made, then as
   amended by each amendment). For the chosen date the body shows the text in force:
     – the best base version with machine-readable text (latest version of that
       edition whose k — amendments already incorporated — is ≤ the amendments in
       force), fetched and rendered with wiki.js renderInstrument when it is not
       this page's own document;
     – plus the remaining amendments' parsed edits applied in place (inserted text
       marked, replaced / omitted text struck and expandable, badges to the source);
     – a "Changes at this point" panel, and "Later amended" markers on provisions
       that later amendments touch.
   Dates before this instrument was made show the predecessor in force then; dates
   after supersession show the successor. Only when no text exists for a period is
   the body dimmed with a note.
   Mounted from wiki.js viewDoc() via TL.mount(s, params); the date is linkable as
   &at=YYYY-MM-DD in the hash. Uses wiki.js globals (esc, enc, fmtDate, title, docHref,
   docLink, meta, loadStruct, renderInstrument, tocHTML, tocObserve, gotoNode,
   openCite, viewPdf, W, $). */
(function () {
  'use strict';
  const TL = window.TL = { data: null, cur: null };
  let loading = null;
  const DAY = 864e5;
  const VERB = { sub: 'Substituted', omit: 'Omitted', ins: 'Inserted', wsub: 'Words substituted', womit: 'Words omitted',
    wins: 'Words inserted', heading: 'Heading substituted', amend: 'Amended', renum: 'Renumbered' };
  const LATER = { sub: 'substituted', omit: 'omitted', ins: 'provision inserted', wsub: 'words substituted', womit: 'words omitted',
    wins: 'words inserted', heading: 'heading substituted', amend: 'amended', renum: 'renumbered' };
  const ABBR = { sub: 'subs.', omit: 'omitted', ins: 'ins.', wsub: 'am.', womit: 'am.', wins: 'am.', heading: 'heading subs.', amend: 'am.', renum: 'renum.' };
  const KIND = { orig: 'Made', amend: 'Amendment', cons: 'Version published', repeal: 'Repeal', draft: 'Exposure draft — not law' };
  const ORDER = r => ({ sub: 0, omit: 1, heading: 2, amend: 2, renum: 2, ins: 3, wsub: 4, womit: 4, wins: 4 }[r.op] ?? 5);
  const BASES = new Map();     // slug -> {slug, S, tpl}  (rendered body of a base version)
  const RENDERS = new Map();   // state key -> {tpl, meta} (body with edits applied)

  const D = s => (s ? Date.parse(String(s).slice(0, 10) + 'T00:00:00Z') : NaN);
  const ISO = t => new Date(t).toISOString().slice(0, 10);
  const FD = t => fmtDate(ISO(t), true);
  const FDL = t => fmtDate(ISO(t));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const short = slug => { try { return title(slug); } catch (_) { return slug; } };
  const todayT = () => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); };
  const atHref = (slug, t) => docHref(slug) + '?at=' + ISO(t);
  const plural = (n, w, ws) => `${n} ${n === 1 ? w : (ws || w + 's')}`;
  function lru(map, key, val, max) { map.delete(key); map.set(key, val); while (map.size > max) map.delete(map.keys().next().value); }
  function fail(err) { console.error('timeline:', err); document.documentElement.dataset.tlerr = String(err && err.stack || err).slice(0, 400); }

  function load() {
    if (TL.data) return Promise.resolve(TL.data);
    const get = () => fetch('data/struct/_timeline.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    // a rebuild may be rewriting the file, or the server may drop a request: retry, and never cache a failure
    return loading = loading || get().catch(() => new Promise(r => setTimeout(r, 700)).then(get))
      .then(d => (TL.data = d), () => { loading = null; return { docs: {}, families: {} }; });
  }

  /* ------------------------------------------------------------ model */
  function model(data, slug) {
    const entry = data.docs[slug]; if (!entry) return null;
    const fam = data.families[entry.f]; if (!fam) return null;
    const evs = fam.events.filter(e => e.d && !isNaN(D(e.d)));
    const amEv = {};
    evs.forEach(e => { if (e.k === 'amend' && e.s) amEv[e.s] = e; });
    const edT = fam.editions.map((ed, i) => {
      let t = D(ed.date);
      if (isNaN(t)) { const e = evs.find(x => x.ed === i && x.k !== 'draft'); t = e ? D(e.d) : NaN; }
      return t;
    });
    const states = [];
    fam.editions.forEach((ed, ei) => {
      const t0 = edT[ei]; if (isNaN(t0)) return;
      let end = Infinity;
      edT.forEach((t, k) => { if (k !== ei && !isNaN(t) && t > t0 && t < end) end = t; });
      const rep = evs.filter(e => e.k === 'repeal' && e.ed === ei && D(e.d) > t0 && D(e.d) < end).sort((a, b) => D(a.d) - D(b.d))[0];
      const stop = rep ? D(rep.d) : end;
      const list = [{ ed: ei, p: 0, start: t0, ams: [] }];
      (ed.am || []).forEach((a, j) => {
        const last = list[list.length - 1];
        const t = Math.max(amEv[a] ? D(amEv[a].d) : last.start, last.start);
        if (t >= stop) return;               // dated after this edition ended
        if (t === last.start) { last.p = j + 1; last.ams.push(j); }
        else list.push({ ed: ei, p: j + 1, start: t, ams: [j] });
      });
      list.forEach(x => states.push(x));
      if (rep) states.push({ ed: ei, p: list[list.length - 1].p, start: D(rep.d), ams: [], repeal: rep });
    });
    states.sort((a, b) => a.start - b.start || a.ed - b.ed);
    const S = [];
    states.forEach(x => { if (S.length && S[S.length - 1].start === x.start) S[S.length - 1] = x; else S.push(x); });
    if (!S.length) return null;
    const t1 = Math.max(todayT(), ...evs.filter(e => e.k !== 'draft').map(e => D(e.d)), S[S.length - 1].start + 30 * DAY);
    S.forEach((x, i) => { x.i = i; x.end = i + 1 < S.length ? S[i + 1].start : t1; x.key = entry.f + ':' + x.ed + ':' + x.p + (x.repeal ? 'r' : ''); });
    const m = { slug, entry, fam, evs, amEv, edT, states: S, t0: S[0].start, t1, tracked: false };
    m.isBase = (entry.role === 'orig' || entry.role === 'cons') && Array.isArray(entry.E) && !entry.notext;
    const own = evs.find(e => e.s === slug) || (entry.dup && evs.find(e => e.s === entry.dup));
    let def = null;
    if ((entry.role === 'orig' || entry.role === 'cons') && entry.ed != null) {
      const k = entry.k || 0;
      def = S.find(x => x.ed === entry.ed && !x.repeal && x.p >= k) || S.filter(x => x.ed === entry.ed).pop();
    } else if (entry.role === 'amend' && entry.ed != null) {
      def = S.find(x => x.ed === entry.ed && !x.repeal && x.p >= (entry.ai || 0));
    }
    let defT = own ? D(own.d) : NaN;
    if (!def) def = isNaN(defT) ? S[S.length - 1] : stateAt(m, defT);
    if (isNaN(defT) || defT < def.start || defT >= def.end) defT = def.start;
    m.def = def; m.defT = defT;
    return m;
  }
  function stateAt(m, t) {
    let best = m.states[0];
    for (const x of m.states) if (x.start <= t) best = x;
    return best;
  }
  const stopT = (m, x) => (x === m.def ? m.defT : x.start);
  const edTitle = (m, ei) => { const ed = m.fam.editions[ei] || {}; return ed.orig || (ed.docs || [])[0] ? short(ed.orig || ed.docs[0]) : (ed.name || ''); };
  const amShort = (m, a) => (m.amEv[a] && m.amEv[a].l) || short(a);
  const amDate = (m, a) => (m.amEv[a] ? m.amEv[a].d : null);
  function cands(m, x, tracked) {
    if (x.repeal) return [];
    const docs = TL.data.docs, ed = m.fam.editions[x.ed] || {};
    const c = (ed.docs || []).filter(d => {
      const e = docs[d];
      return e && e.f === m.entry.f && e.ed === x.ed && Array.isArray(e.E) && !e.notext && e.k != null && e.k <= x.p;
    });
    // a version whose extracted text is poor (q < POORQ: start lost, leading OCR garbage,
    // provisions missing) is used only when no adequate text exists
    c.sort((a, b) => (isPoor(docs[a]) - isPoor(docs[b])) || (docs[b].k - docs[a].k) || ((b === m.slug) - (a === m.slug)) || ((b === ed.orig) - (a === ed.orig)));
    if (tracked && c.includes(m.slug) && !(isPoor(docs[m.slug]) && c.some(d => !isPoor(docs[d])))) { c.splice(c.indexOf(m.slug), 1); c.unshift(m.slug); }
    return c;
  }
  const POORQ = 0.45, UNUSABLEQ = 0.25;
  const isPoor = e => !!(e && e.q != null && e.q < POORQ);
  // too damaged to render as the text in force (OCR noise, start lost): a note + the PDF instead
  const isUnusable = e => !!(e && e.q != null && e.q < UNUSABLEQ);
  const usable = (m, x) => cands(m, x).filter(d => !isUnusable(TL.data.docs[d]));
  function typeWord(m) {
    const t = (meta(m.slug) || {}).type;
    return t === 'Acts' ? ['This Act', 'was'] : t === 'Rules' ? ['These rules', 'were'] : ['These regulations', 'were'];
  }

  /* ------------------------------------------------------------ mount */
  TL.mount = function (s, params) {
    TL.cur = null;
    const t00 = Date.now();
    load().then(data => {
      if (!W.s || W.s !== s || !$('ibody')) return;
      const m = model(data, s.slug);
      if (!m || m.states.length < 2) return;
      m.s = s; m.body = $('ibody');
      m.origNodes = [...m.body.childNodes];
      m.ownTpl = document.createElement('template');
      m.origNodes.forEach(n => m.ownTpl.content.appendChild(n.cloneNode(true)));
      const toc = $('vtoc');
      m.tocOrig = toc ? toc.innerHTML : '';
      m.ends = toc ? [...toc.querySelectorAll('a[data-anchor]')].map(a => [a.dataset.anchor, a.textContent]) : [];
      m.tocFor = m.slug; m.shown = 'default'; m.seq = 0; m.swapped = null;
      m.tracked = !!(params && params.get && params.get('tc') === '1');
      TL.cur = m;
      buildBar(m);
      wireBody(m);
      const at = params && params.get && params.get('at');
      const t = at ? D(at) : NaN;
      setT(m, isNaN(t) ? m.defT : t, { force: true });
      if (isNaN(t) && Date.now() - t00 > 30 && params) {    // the bar pushed the content down after viewDoc scrolled
        const hl = document.querySelector('#ibody mark.hl'), n = params.get('n');
        if (hl) hl.scrollIntoView({ block: 'center' }); else if (n) gotoNode(n);
      }
      prefetch(m);
    }).catch(fail);
  };

  /* ------------------------------------------------------------ bar */
  function buildBar(m) {
    const old = document.getElementById('tlbar'); if (old) old.remove();
    const vc = $('vc'); if (!vc) return;
    const bar = document.createElement('section');
    bar.className = 'tl' + (m.isBase ? '' : ' tl-navonly'); bar.id = 'tlbar';
    bar.setAttribute('aria-label', 'Point-in-time slider: choose a date to see the text in force then');
    const pct = t => ((t - m.t0) / (m.t1 - m.t0) * 100).toFixed(3);
    const segs = m.states.map(x => {
      const hasText = m.isBase ? usable(m, x).length > 0 : !x.repeal;
      const cls = ['tl-seg', x.ed === m.entry.ed ? 'own' : 'oth', x.i % 2 ? 'alt' : '', hasText ? '' : 'notext', x.p === 0 && !x.repeal ? 'edstart' : ''].join(' ');
      return `<div class="${cls}" style="left:${pct(x.start)}%;width:${(pct(x.end) - pct(x.start)).toFixed(3)}%"><i class="tl-fill"></i></div>`;
    }).join('');
    const marks = m.evs.filter(e => { const t = D(e.d); return t >= m.t0 && t <= m.t1; }).map(e => {
      const t = D(e.d);
      const tip = `<b>${esc(KIND[e.k] || e.k)}</b> · ${FD(t)}${e.ax ? ' (approx.)' : ''}<br>${esc(e.s ? short(e.s) : e.l)}`;
      const cls = `tl-mark k-${e.k}${e.ed === m.entry.ed ? ' own' : ''}${e.s && (e.s === m.slug || e.s === m.entry.dup) ? ' me' : ''}`;
      const lab = `${KIND[e.k] || e.k}, ${FD(t)}: ${e.s ? short(e.s) : e.l}`;
      return e.k === 'draft'
        ? `<a class="${cls}" href="${docHref(e.s)}" style="left:${pct(t)}%" data-tip="${esc(tip)}" aria-label="${esc(lab + ' (opens the draft)')}"></a>`
        : `<button type="button" class="${cls}" style="left:${pct(t)}%" data-t="${t}" data-tip="${esc(tip)}" aria-label="${esc(lab)}"></button>`;
    }).join('');
    const chips = m.states.map(x => {
      const cls = ['tl-chip', x === m.def ? 'def' : '', (m.isBase ? usable(m, x).length : !x.repeal) ? '' : 'notext'].join(' ');
      return `<button type="button" class="${cls}" data-i="${x.i}" title="${esc(stateText(m, x) + ' — from ' + FDL(x.start))}"><small>${FD(x.start)}</small>${esc(chipLabel(m, x))}</button>`;
    }).join('');
    bar.innerHTML = `
      <div class="tl-slider">
        <div class="tl-bubble" aria-hidden="true"></div>
        <div class="tl-marks">${marks}</div>
        <div class="tl-track">${segs}</div>
        <div class="tl-thumb" role="slider" tabindex="0" aria-label="Date: text in force on" aria-valuemin="${m.t0}" aria-valuemax="${m.t1}"></div>
        <div class="tl-years" aria-hidden="true"></div>
        <div class="tl-tip" role="tooltip" hidden></div>
      </div>
      <div class="tl-chips" role="toolbar" aria-label="States of the text">${chips}</div>
      <div class="tl-read" aria-live="polite"></div>`;
    let ref = vc.firstElementChild;
    while (ref && (ref.classList.contains('hatnote') || ref.classList.contains('ambox'))) ref = ref.nextElementSibling;
    vc.insertBefore(bar, ref);
    m.bar = bar;
    m.el = {
      slider: bar.querySelector('.tl-slider'), thumb: bar.querySelector('.tl-thumb'), bubble: bar.querySelector('.tl-bubble'),
      segs: [...bar.querySelectorAll('.tl-seg')], years: bar.querySelector('.tl-years'), tip: bar.querySelector('.tl-tip'),
      chips: bar.querySelector('.tl-chips'), read: bar.querySelector('.tl-read')
    };
    paintYears(m);
    wireBar(m);
  }

  function chipLabel(m, x) {
    const ed = m.fam.editions[x.ed] || {};
    if (x.repeal) return 'Repealed';
    if (!x.p) {
      const oe = m.evs.find(e => e.k === 'orig' && e.ed === x.ed);
      if (oe) return oe.l + (x.ed === m.entry.ed ? ' — as made' : '');
      const a = (ed.am || [])[0];
      return a && amDate(m, a) ? 'Text before ' + amDate(m, a).slice(0, 4) : 'Original text';
    }
    return '+ ' + amShort(m, ed.am[x.ams[x.ams.length - 1]]);
  }
  // plain-text description of a state (chip titles, aria)
  function stateText(m, x) {
    const ed = m.fam.editions[x.ed] || {};
    const edt = edTitle(m, x.ed), own = x.ed === m.entry.ed;
    if (x.repeal) return `${edt} — repealed by ${short(x.repeal.s)}`;
    if (!x.p) return ed.orig ? `${edt} — as made` : `${edt} — before the amendments in the repository`;
    const a = ed.am[x.ams[x.ams.length - 1]];
    return `${own ? 'As amended' : edt + ', as amended'} by ${short(a)}${x.ams.length > 1 ? ` (and ${plural(x.ams.length - 1, 'other amendment')} of the same date)` : ''}`;
  }
  function stateHTML(m, x) {
    const ed = m.fam.editions[x.ed] || {};
    const edt = esc(edTitle(m, x.ed)), own = x.ed === m.entry.ed;
    if (x.repeal) return `${own ? 'Repealed' : edt + ' — repealed'} by ${docLink(x.repeal.s)}`;
    if (!x.p) {
      if (x === m.def && m.isBase) return m.entry.role === 'orig' ? 'Published text, as made' : 'Published text';
      if (own) return ed.orig ? 'Original text, as made' : 'Text before the amendments in the repository';
      return ed.orig ? `${docLink(ed.orig, edTitle(m, x.ed))}, as made` : `${edt}, before the amendments in the repository`;
    }
    const a = ed.am[x.ams[x.ams.length - 1]];
    const more = x.ams.length > 1 ? ` (and ${plural(x.ams.length - 1, 'other')} of the same date)` : '';
    const pre = x === m.def && m.isBase ? 'Published text: as amended' : own ? 'As amended' : `${edt}, as amended`;
    return `${pre} by ${docLink(a)}${more}`;
  }

  function pos(m, t) { return clamp((t - m.t0) / (m.t1 - m.t0), 0, 1); }
  function paintYears(m) {
    const w = m.el.slider.clientWidth || 600;
    const y0 = new Date(m.t0).getUTCFullYear(), y1 = new Date(m.t1).getUTCFullYear();
    const maxN = Math.max(2, Math.floor(w / 58));
    const step = [1, 2, 5, 10, 20, 25, 50, 100].find(s => (y1 - y0) / s <= maxN) || 100;
    const out = [];
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      const t = Date.UTC(y, 0, 1); if (t < m.t0) continue;
      const f = pos(m, t);
      const al = f < 0.025 ? 'l' : f > 0.975 ? 'r' : '';
      out.push(`<span class="${al}" style="left:${(f * 100).toFixed(2)}%">${y}</span>`);
    }
    m.el.years.innerHTML = out.join('');
    m.w = w;
  }
  function paintSlider(m) {
    const f = pos(m, m.T);
    m.el.thumb.style.left = (f * 100).toFixed(3) + '%';
    m.el.thumb.setAttribute('aria-valuenow', m.T);
    m.el.thumb.setAttribute('aria-valuetext', `${FDL(m.T)}: ${stateText(m, m.state)}`);
    const b = m.el.bubble;
    b.textContent = FD(m.T);
    const w = m.w || m.el.slider.clientWidth, bw = b.offsetWidth || 80;
    b.style.left = clamp(f * w, bw / 2 - 10, w - bw / 2 + 10) + 'px';
    m.el.segs.forEach((el, i) => {
      const x = m.states[i];
      el.firstChild.style.width = (clamp((m.T - x.start) / Math.max(1, x.end - x.start), 0, 1) * 100).toFixed(2) + '%';
      el.classList.toggle('cur', x === m.state);
    });
  }
  function paintChips(m) {
    let cur = null;
    m.el.chips.querySelectorAll('.tl-chip').forEach(c => {
      const on = +c.dataset.i === m.state.i;
      c.classList.toggle('cur', on); c.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) cur = c;
    });
    if (cur) {   // keep the current chip visible without scrolling the page
      const row = m.el.chips, l = cur.offsetLeft - row.offsetLeft, r = l + cur.offsetWidth;
      if (l < row.scrollLeft + 8) row.scrollLeft = Math.max(0, l - 24);
      else if (r > row.scrollLeft + row.clientWidth - 8) row.scrollLeft = r - row.clientWidth + 24;
    }
  }

  function readout(m) {
    if (!m.el) return;
    const x = m.state, mt = m.meta && m.meta.x === x ? m.meta : null;
    const parts = [`Text in force on <b>${FDL(m.T)}</b>`, stateHTML(m, x)];
    if (m.isBase) {
      if (m.loading) parts.push(`<span class="tl-load"><span class="spin"></span>loading the text of ${esc(short(m.loading))}…</span>`);
      else if (mt && mt.dim) parts.push('<span class="tl-warnt">no text available for this period</span>');
      else if (mt && mt.n) parts.push(`<a class="tl-cnt" role="button" tabindex="0">${plural(mt.n, 'change')}</a>`);
      else if (mt && mt.unparsed) parts.push(`<a class="tl-cnt" role="button" tabindex="0">changes not parsed</a>`);
    } else {
      const c = cands(m, x)[0];
      const ed = m.fam.editions[x.ed] || {};
      const tgt = c || ed.orig || (ed.docs || [])[0];
      if (tgt && !x.repeal) parts.push(`<a class="tl-open" href="${atHref(tgt, m.T)}">Read the ${esc(edTitle(m, x.ed))} as in force on this date →</a>`);
    }
    if (x !== m.def) parts.push(`<a class="tl-back" role="button" tabindex="0">${m.isBase ? 'Back to published text' : 'Back to this instrument’s date'}</a>`);
    m.el.read.innerHTML = parts.join('<span class="tl-sep"> · </span>');
  }

  /* ------------------------------------------------------------ interaction */
  function setT(m, t, o) {
    o = o || {};
    if (TL.cur !== m || !m.bar.isConnected) return;
    t = clamp(Math.round(t / DAY) * DAY, m.t0, m.t1);
    m.T = t;
    const x = stateAt(m, t);
    const changed = x !== m.state;
    m.state = x;
    paintSlider(m);
    if (changed || o.force) paintChips(m);
    readout(m);
    if (changed || o.force) scheduleRender(m, o.dragging);
    if (o.commit) updateHash(m);
  }
  function scheduleRender(m, dragging) {
    if (m.rafR) cancelAnimationFrame(m.rafR);
    clearTimeout(m.idleR);
    m.rafR = 0; m.idleR = 0;
    const go = () => { m.rafR = 0; m.idleR = 0; renderState(m, m.state).catch(fail); };
    if (dragging && m.slow) m.idleR = setTimeout(go, 160);   // heavy text: render when the drag pauses
    else m.rafR = requestAnimationFrame(go);
  }
  function flushRender(m) {
    if (m.idleR) { clearTimeout(m.idleR); m.idleR = 0; renderState(m, m.state).catch(fail); }
  }
  function updateHash(m) {
    const h = location.hash || '';
    const i = h.indexOf('?');
    const path = i < 0 ? h : h.slice(0, i);
    const p = new URLSearchParams(i < 0 ? '' : h.slice(i + 1));
    if (m.T === m.defT) p.delete('at'); else p.set('at', ISO(m.T));
    if (m.tracked) p.set('tc', '1'); else p.delete('tc');
    const q = p.toString();
    const nh = path + (q ? '?' + q : '');
    if (nh !== h) history.replaceState(null, '', nh);
  }

  function wireBar(m) {
    const { slider, thumb, tip, chips } = m.el;
    const xOf = t => pos(m, t) * slider.clientWidth;
    const snaps = m.states.map(x => stopT(m, x));
    const tFromX = clientX => {
      const r = slider.getBoundingClientRect();
      const px = clamp(clientX - r.left, 0, r.width);
      for (const sp of snaps) if (Math.abs(xOf(sp) - px) <= 6) return sp;
      return m.t0 + px / Math.max(1, r.width) * (m.t1 - m.t0);
    };
    let dragging = false, raf = 0, lastX = 0;
    slider.addEventListener('pointerdown', e => {
      if (e.button) return;
      if (e.target.closest('.tl-mark')) return;
      dragging = true; lastX = e.clientX;
      try { slider.setPointerCapture(e.pointerId); } catch (_) { }
      thumb.focus({ preventScroll: true });
      m.bar.classList.add('drag');
      hideTip(m);
      setT(m, tFromX(e.clientX), { dragging: true });
      e.preventDefault();
    });
    slider.addEventListener('pointermove', e => {
      if (!dragging) { hoverTip(m, e, tFromX); return; }
      lastX = e.clientX;
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; if (dragging) setT(m, tFromX(lastX), { dragging: true }); });
    });
    const end = (e, cancel) => {
      if (!dragging) return;
      dragging = false; m.bar.classList.remove('drag');
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      setT(m, tFromX(cancel || e.clientX == null ? lastX : e.clientX), { commit: true });
      flushRender(m);
    };
    slider.addEventListener('pointerup', e => end(e, false));
    slider.addEventListener('pointercancel', e => end(e, true));
    slider.addEventListener('pointerleave', () => { if (!dragging) hideTip(m); });
    thumb.addEventListener('keydown', e => {
      const k = e.key, i = m.state.i, N = m.states.length;
      let t = null;
      if (k === 'ArrowLeft' || k === 'ArrowDown') t = i > 0 ? stopT(m, m.states[i - 1]) : m.t0;
      else if (k === 'ArrowRight' || k === 'ArrowUp') t = i + 1 < N ? stopT(m, m.states[i + 1]) : m.t1;
      else if (k === 'Home') t = m.t0;
      else if (k === 'End') t = m.t1;
      else if (k === 'PageUp') t = m.T + 365 * DAY;
      else if (k === 'PageDown') t = m.T - 365 * DAY;
      else return;
      e.preventDefault();
      setT(m, t, { commit: true });
    });
    // markers: hover / focus tooltip, click jumps to the date (drafts are links out)
    const marks = m.bar.querySelector('.tl-marks');
    const showFor = el => showTip(m, el.dataset.tip, el.getBoundingClientRect().left + el.offsetWidth / 2);
    marks.addEventListener('mouseover', e => { const mk = e.target.closest('.tl-mark'); if (mk) showFor(mk); });
    marks.addEventListener('mouseout', e => { if (e.target.closest('.tl-mark')) hideTip(m); });
    marks.addEventListener('focusin', e => { const mk = e.target.closest('.tl-mark'); if (mk) showFor(mk); });
    marks.addEventListener('focusout', () => hideTip(m));
    marks.addEventListener('click', e => {
      const mk = e.target.closest('button.tl-mark'); if (!mk) return;
      setT(m, +mk.dataset.t, { commit: true });
    });
    chips.addEventListener('click', e => {
      const c = e.target.closest('.tl-chip'); if (!c) return;
      setT(m, stopT(m, m.states[+c.dataset.i]), { commit: true });
    });
    const act = e => {
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('.tl-back')) { e.preventDefault(); setT(m, m.defT, { commit: true }); }
      else if (e.target.closest('.tl-cnt')) {
        e.preventDefault();
        const p = document.querySelector('#ibody .tl-chpanel');
        if (p) { p.open = true; p.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      }
    };
    m.el.read.addEventListener('click', act);
    m.el.read.addEventListener('keydown', act);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!m.bar.isConnected) { ro.disconnect(); return; } if (slider.clientWidth !== m.w) { paintYears(m); paintSlider(m); } });
      ro.observe(slider);
    }
  }
  function showTip(m, html, clientX) {
    const tip = m.el.tip, r = m.el.slider.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = clamp(clientX - r.left - w / 2, -8, r.width - w + 8) + 'px';
  }
  function hideTip(m) { if (m.el) m.el.tip.hidden = true; }
  function hoverTip(m, e, tFromX) {
    if (e.pointerType === 'touch' || e.target.closest('.tl-mark')) return;
    const t = tFromX(e.clientX), x = stateAt(m, t);
    const until = x.i + 1 < m.states.length ? FD(x.end) : 'today';
    showTip(m, `<b>${FD(t)}</b> · ${esc(chipLabel(m, x))}<br><span>${esc(stateText(m, x))}, ${FD(x.start)} – ${until}</span>`, e.clientX);
  }

  /* ------------------------------------------------------------ body wiring */
  function wireBody(m) {
    m.body.addEventListener('click', e => {
      if (TL.cur !== m) return;
      const go = e.target.closest('[data-tlgo]');
      if (go) { e.preventDefault(); e.stopPropagation(); flashTo(go.dataset.tlgo); return; }
      const tg = e.target.closest('[data-tltrack]');
      if (tg) { e.preventDefault(); e.stopPropagation(); m.tracked = tg.dataset.tltrack === '1'; updateHash(m); renderState(m, m.state).catch(fail); return; }
      const rt = e.target.closest('[data-tlretry]');
      if (rt) { e.preventDefault(); e.stopPropagation(); renderState(m, m.state).catch(fail); return; }
      const b = m.swapped; if (!b) return;
      // the body shows another version: its page links, citations and self-links refer to it
      const pg = e.target.closest('.pg');
      if (pg) { e.preventDefault(); e.stopPropagation(); viewPdf(b, +pg.dataset.att, +pg.dataset.pg); return; }
      const sc = e.target.closest('.sec');
      if (sc) { e.preventDefault(); e.stopPropagation(); openCite(e, b, sc.dataset.n); return; }
      const a = e.target.closest('a[href^="#/doc/"]');
      if (a && a.getAttribute('href').startsWith('#/doc/' + enc(b) + '?')) {
        const n = new URLSearchParams(a.getAttribute('href').split('?')[1]).get('n');
        const el = n && document.getElementById('n-' + n);
        if (el && m.body.contains(el)) { e.preventDefault(); e.stopPropagation(); gotoNode(n); }
      }
    }, true);
  }
  function flashTo(id) {
    const el = document.getElementById(id); if (!el) return;
    const d = el.closest('details:not([open])');
    if (d && !d.classList.contains('tl-chpanel')) d.open = true;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
  function setBody(m, nodes) {
    const f = document.createDocumentFragment();
    nodes.forEach(n => f.appendChild(n));
    m.body.replaceChildren(f);
  }
  function setSwapped(m, b, S) {
    m.swapped = b;
    const toc = $('vtoc'); if (!toc || !m.tocOrig) return;
    const want = b || m.slug;
    if (m.tocFor === want) return;
    try { toc.innerHTML = b ? tocHTML(S, m.ends) : m.tocOrig; m.tocFor = want; } catch (err) { fail(err); }
  }
  function reobserve() { if (typeof tocObserve === 'function') { try { tocObserve(); } catch (err) { fail(err); } } }

  /* ------------------------------------------------------------ rendering a state */
  function fetchStruct(slug, tries) {
    tries = tries || 0;
    return loadStruct(slug).catch(err => {
      if (tries >= 2) throw err;   // a rebuild may be rewriting the file: retry
      return new Promise(r => setTimeout(r, 600 * (tries + 1))).then(() => fetchStruct(slug, tries + 1));
    });
  }
  function baseFor(slug) {
    if (BASES.has(slug)) return Promise.resolve(BASES.get(slug));
    return fetchStruct(slug).then(S => {
      if (!S || !S.text || S.text.length < 300) throw new Error('no text: ' + slug);
      const r = renderInstrument(S, null);
      const tmp = document.createElement('template');
      tmp.innerHTML = r.html;
      const ib = tmp.content.querySelector('#ibody');
      if (!ib) throw new Error('no body: ' + slug);
      // defined-term previews and ids belong to that version, not to this page
      ib.querySelectorAll('a.tm[data-pv^="t:"]').forEach(a => {
        const tm = (S.terms || [])[+a.dataset.pv.slice(2)];
        if (tm && tm.node) a.dataset.pv = 'n:' + slug + '#' + tm.node; else a.removeAttribute('data-pv');
      });
      ib.querySelectorAll('[id^="def-"]').forEach(x => x.removeAttribute('id'));
      const tpl = document.createElement('template');
      [...ib.childNodes].forEach(n => tpl.content.appendChild(n));
      const b = { slug, S, tpl };
      lru(BASES, slug, b, 8);
      return b;
    });
  }
  function prefetch(m) {
    if (!m.isBase) return;
    const list = [];
    m.states.forEach(x => { const c = usable(m, x)[0]; if (c && c !== m.slug && !list.includes(c)) list.push(c); });
    let i = 0;
    const next = () => {
      if (TL.cur !== m || i >= Math.min(list.length, 6)) return;
      baseFor(list[i++]).catch(() => { }).then(() => setTimeout(next, 60));
    };
    setTimeout(next, 500);
  }

  async function renderState(m, x) {
    if (TL.cur !== m || !m.body.isConnected) return;
    const seq = ++m.seq;
    stage(x, 'start');
    if (!m.isBase) { m.meta = { x }; readout(m); return; }
    if (x === m.def) { renderDefault(m); return; }
    const list = cands(m, x, m.tracked);
    let damaged = null;
    for (const b of list) {
      if (isUnusable(TL.data.docs[b])) { damaged = damaged || b; continue; }
      let base;
      if (b === m.slug) base = { slug: b, S: m.s, tpl: m.ownTpl };
      else {
        if (!BASES.has(b)) { m.loading = b; readout(m); }
        stage(x, 'load ' + b);
        try { base = await baseFor(b); } catch (err) { console.warn('timeline: base', b, err); stage(x, 'basefail ' + b + ' ' + err); base = null; }
        if (m.loading === b) m.loading = null;
        if (seq !== m.seq || TL.cur !== m) return;
        if (!base) continue;
      }
      renderOn(m, base, x);
      stage(x, 'shown ' + b);
      return;
    }
    renderDim(m, x, damaged ? 'poor' : list.length ? 'fail' : 'none', damaged);
    stage(x, 'dim');
  }
  // last render stage, for headless checks (document.documentElement.dataset.tlstate)
  function stage(x, s) { try { document.documentElement.dataset.tlstate = x.key + ' ' + s; } catch (_) { } }

  function renderDefault(m) {
    const t0 = performance.now();
    if (m.shown !== 'default') setBody(m, m.origNodes);
    if (!m.defMarked) {
      m.defMarked = true;
      const c = { S: m.s, body: m.body, changed: {} };
      const kb = m.entry.k || 0;
      try {
        incorporated(m, c, m.entry, kb);
        laterMarkers(m, c, m.entry, Math.max(kb, m.def.p));
      } catch (err) { fail(err); }
    }
    m.body.classList.remove('tl-dim');
    setSwapped(m, null);
    m.shown = 'default';
    m.meta = { x: m.def, def: true };
    reobserve(); readout(m);
    void m.body.offsetHeight;
    m.slow = m.slow || performance.now() - t0 > 60;
    document.documentElement.dataset.tltime = `default ${(performance.now() - t0).toFixed(0)}`;
    stage(m.def, 'shown default');
  }

  function renderOn(m, base, x) {
    const t0 = performance.now();
    const key = [m.slug, base.slug, x.key, m.tracked ? 1 : 0].join('|');
    let r = RENDERS.get(key);
    if (r) m.body.replaceChildren(r.tpl.content.cloneNode(true));
    else {
      m.body.replaceChildren(base.tpl.content.cloneNode(true));
      let meta;
      try { meta = applyState(m, base, x); } catch (err) { fail(err); meta = {}; }
      const tpl = document.createElement('template');
      m.body.childNodes.forEach(n => tpl.content.appendChild(n.cloneNode(true)));
      r = { tpl, meta };
      lru(RENDERS, key, r, 10);
    }
    const t1 = performance.now();
    m.body.classList.remove('tl-dim');
    setSwapped(m, base.slug === m.slug ? null : base.slug, base.S);
    const t2 = performance.now();
    m.shown = key;
    m.meta = Object.assign({ x }, r.meta);
    reobserve(); readout(m);
    void m.body.offsetHeight;   // layout now (it would run on the next frame anyway) so that it is measured
    const t3 = performance.now();
    m.slow = t3 - t0 > 60;
    document.documentElement.dataset.tltime = `body ${(t1 - t0).toFixed(0)} toc ${(t2 - t1).toFixed(0)} rest+layout ${(t3 - t2).toFixed(0)}`;
  }

  function renderDim(m, x, why, damaged) {
    const t0 = performance.now();
    m.body.replaceChildren(m.ownTpl.content.cloneNode(true));
    const ed = m.fam.editions[x.ed] || {};
    const [tw, was] = typeWord(m);
    let s;
    if (why === 'poor') s = `The only machine-readable text of the version in force on ${FDL(m.T)} — ${docLink(damaged)} — is too damaged to show ` +
      `(OCR of a scanned or bilingual gazette: garbled words, provisions missing or out of order). Read that version’s PDF (“View PDF” on its page)` +
      `${(ed.am || []).slice(0, x.p).length ? ', together with the amending instruments listed on the slider' : ''}.`;
    else if (why === 'fail') s = `The text of the version in force on ${FDL(m.T)} could not be loaded. <a href="#" data-tlretry="1">Try again</a>.`;
    else if (x.repeal) s = `<b>Repealed</b> by ${docLink(x.repeal.s)} on ${fmtDate(x.repeal.d)}; no text was in force after that date.`;
    else if (x.ed !== m.entry.ed) {
      const avail = (ed.docs || []).filter(d => d !== m.slug);
      s = `No machine-readable text of the <b>${esc(edTitle(m, x.ed))}</b> as in force on ${FDL(m.T)} is in the repository` +
        (avail.length ? ` (it is listed only as ${avail.slice(0, 2).map(d => docLink(d)).join(', ')}, without extracted text — use View PDF there)` : '') + '.' +
        (m.edT[x.ed] < m.edT[m.entry.ed] ? ` ${tw} ${was} made on ${FDL(m.edT[m.entry.ed])}.` : '');
    } else {
      const docs = TL.data.docs;
      const ks = (ed.docs || []).filter(d => docs[d] && Array.isArray(docs[d].E) && !docs[d].notext).map(d => docs[d].k || 0);
      const kmin = ks.length ? Math.min(...ks) : 0;
      const missing = (ed.am || []).slice(x.p, kmin);
      s = `The text as it stood on ${FDL(m.T)} is not in the repository: every available version already includes later amendments` +
        (missing.length ? ` (${missing.map(a => docLink(a, amShort(m, a))).join(', ')})` : '') + '.';
    }
    s += ' Shown below, dimmed: the published text of this page, for reference.';
    const top = document.createElement('div');
    top.className = 'tl-top';
    top.innerHTML = `<div class="tl-note warn">${s}</div>`;
    m.body.insertBefore(top, m.body.firstChild);
    m.body.classList.add('tl-dim');
    setSwapped(m, null);
    m.shown = 'dim:' + x.key;
    m.meta = { x, dim: true };
    reobserve(); readout(m);
    void m.body.offsetHeight;
    m.slow = performance.now() - t0 > 60;
  }

  /* apply the state x to the body (already holding base's text): edits after the base's
     own k, markers, the changes panel and the note. Returns readout meta. */
  function applyState(m, base, x) {
    const docs = TL.data.docs, be = docs[base.slug], kb = be.k || 0;
    const ed = m.fam.editions[x.ed] || {}, am = ed.am || [];
    const c = { S: base.S, body: m.body, changed: {} };
    const items = [];
    for (let j = kb; j < x.p; j++) {
      const recs = (be.E || [])[j] || [];
      recs.slice().sort((a, b) => ORDER(a) - ORDER(b)).forEach(r => {
        let res;
        try { res = applyOne(m, c, r); } catch (err) { console.warn('timeline: edit', r, err); res = { st: 'unplaced' }; }
        items.push(Object.assign({ j, r }, res));
      });
      ((be.U || [])[j] || []).forEach(u => {
        const tgt = u.n && c.S.byId[u.n] ? anchorEl(c, u.n) : null;
        if (tgt) items.push({ j, r: u, u: 1, st: 'badge', el: insertBadge(blockOf(c, tgt), badgeHTML(m, u, 'Amended', { warn: 1, tail: 'text not parsed; see source' })) });
        else items.push({ j, r: u, u: 1, st: 'unplaced' });
      });
    }
    // amendments already in the base text: markers, and panel items for this state's own
    const inc = incorporated(m, c, be, kb);
    x.ams.filter(j => j < kb).forEach(j => {
      const mine = inc.filter(it => it.j === j);
      mine.forEach(it => items.push(it));
      const seen = new Set(mine.map(it => sig(it.r)));
      fullRecs(m, x.ed, j).forEach(r => { if (!seen.has(sig(r))) items.push({ j, r, st: 'unplaced', incd: 1 }); });
      ((be.U || [])[j] || []).forEach(u => { if (!u.n || !c.S.byId[u.n]) items.push({ j, r: u, u: 1, st: 'unplaced', incd: 1 }); });
    });
    laterMarkers(m, c, be, x.p);
    // ids for the panel
    let k = 0;
    items.forEach(it => { if (it.el) { if (!it.el.id) it.el.id = 'tlc-' + (++k); it.id = it.el.id; } });
    const mineN = items.filter(it => x.ams.includes(it.j) && !it.u && it.st !== 'unplaced').length;
    // amendments whose changes were actually parsed (unparsed ones only get badges / the list)
    let applied = 0;
    for (let j = kb; j < x.p; j++) if (((be.E || [])[j] || []).some(r => r.st === 'text' || r.st === 'approxpos')) applied++;
    const top = document.createElement('div');
    top.className = 'tl-top';
    top.innerHTML = noteHTML(m, base, x, applied) + panelHTML(m, c, x, items, kb);
    m.body.insertBefore(top, m.body.firstChild);
    const anyRecs = x.ams.some(j => fullRecs(m, x.ed, j).length || ((be.U || [])[j] || []).length);
    return { n: mineN, unparsed: x.ams.length > 0 && (!anyRecs || !mineN) };
  }
  const sig = r => (r.src || []).join('#') + '|' + r.op + '|' + (r.d || '').slice(0, 60);
  // full edit records of amendment j (any version of the edition whose text predates it)
  function fullRecs(m, ei, j) {
    const docs = TL.data.docs, ed = m.fam.editions[ei] || {};
    const d = (ed.docs || []).find(x => docs[x] && docs[x].ed === ei && Array.isArray(docs[x].E) && (docs[x].k || 0) <= j && docs[x].E[j]);
    return d ? docs[d].E[j] : [];
  }

  function noteHTML(m, base, x, applied) {
    const docs = TL.data.docs, kb = docs[base.slug].k || 0;
    const [tw, was] = typeWord(m);
    const bl = docLink(base.slug, short(base.slug));
    const edt = esc(edTitle(m, x.ed));
    let s = '';
    if (x.ed !== m.entry.ed && m.entry.ed != null) {
      const ownT = m.edT[m.entry.ed], xT = m.edT[x.ed];
      if (xT < ownT) s = `${tw} ${was} made on ${FDL(ownT)}; shown: the <b>${edt}</b> then in force${x.p ? ', as amended' : ''} — text from ${bl}.`;
      else s = `From ${FDL(xT)} ${tw.toLowerCase()} ${was === 'was' ? 'was' : 'were'} superseded by the <b>${edt}</b>; shown: that text${x.p ? ', as amended' : ''} — from ${bl}.`;
    } else if (base.slug !== m.slug) {
      s = `Showing text reconstructed from ${bl}${kb ? ` (a version that already includes ${plural(kb, 'amendment')})` : ''}.`;
    }
    if (isPoor(docs[base.slug])) s += ` <b>The machine-readable text of ${bl} is of poor quality</b> (scanned or bilingual PDF: the opening provisions are missing or garbled, and parts may be out of order) — read the PDF of that version before relying on it.`;
    if (applied > 0) s += ` ${applied === 1 ? 'One later amendment is' : applied + ' later amendments are'} applied automatically from the amending instrument${applied > 1 ? 's' : ''}: inserted text is <ins class="tl-ins">marked</ins>, replaced and omitted text <del class="tl-del">struck</del>. Check the gazette before relying on it.`;
    const best = cands(m, x, false)[0];
    if (base.slug !== m.slug && cands(m, x, false).includes(m.slug)) s += ` <a href="#" data-tltrack="1">Show as tracked changes on this page’s text instead</a>.`;
    else if (m.tracked && base.slug === m.slug && best && best !== m.slug) s += ` <a href="#" data-tltrack="0">Show the text of ${esc(short(best))} instead</a>.`;
    return s ? `<div class="tl-note${isPoor(docs[base.slug]) ? ' warn' : ''}">${s.trim()}</div>` : '';
  }

  function itemLabel(c, r) {
    const n = r.n && c.S.byId[r.n], lab = n ? n.label : null;
    const v = VERB[r.op] || 'Amended';
    if (!lab) return v;
    if (r.op === 'ins') return `${v} ${r.pos === 'before' ? 'before' : 'after'} ${lab}`;
    if (/^w/.test(r.op || '') || r.op === 'heading' || r.ax || !r.op) return `${v} in ${lab}`;
    return `${v}: ${lab}`;
  }
  function srcLink(r, text) {
    const a = r.src && r.src[0]; if (!a) return '';
    const n = r.src[1];
    return `<a class="tl-src" href="${docHref(a, n || null)}" data-pv="${n ? 'n' : 'd'}:${esc(a)}${n ? '#' + esc(n) : ''}">${text || 'source'}</a>`;
  }
  function panelHTML(m, c, x, items, kb) {
    const ed = m.fam.editions[x.ed] || {}, am = ed.am || [];
    const js = [...new Set(items.map(it => it.j).concat(x.ams))].sort((a, b) => (x.ams.includes(b) - x.ams.includes(a)) || a - b);
    if (!js.length) return '';
    const placed = items.filter(it => it.st !== 'unplaced'), un = items.filter(it => it.st === 'unplaced');
    const mine = items.filter(it => x.ams.includes(it.j));
    const groups = js.map(j => {
      const its = placed.filter(it => it.j === j);
      const head = `<li class="tl-ph">${docLink(am[j], short(am[j]))} <span class="muted">· ${amDate(m, am[j]) ? FD(D(amDate(m, am[j]))) : 'undated'}${x.ams.includes(j) ? '' : ' · earlier amendment applied to this text'}${j < kb ? ' · already in this version’s text' : ''}</span></li>`;
      const none = !items.some(it => it.j === j)
        ? `<li class="muted">The changes made by this instrument were not parsed automatically — read the amending instrument.</li>` : '';
      // identical entries (same change, same place) are listed once with a count
      const rows = [];
      its.forEach(it => {
        const lab = itemLabel(c, it.r), k = lab + '|' + (it.id || '') + '|' + it.st + '|' + (it.r.ax ? 1 : 0);
        const row = rows.find(x => x.k === k);
        if (row) { row.n++; row.d.push(it.r.d || ''); } else rows.push({ k, it, lab, n: 1, d: [it.r.d || ''] });
      });
      return head + rows.map(({ it, lab, n, d }) => {
        const tag = it.st === 'badge' ? ' <span class="tl-tag warn">located; text not applied</span>' : it.r.ax ? ' <span class="tl-tag">approximate</span>' : '';
        return `<li><a href="#" class="tl-go" data-tlgo="${esc(it.id || '')}" title="${esc(d.join('\n'))}">${esc(lab)}${n > 1 ? ` <span class="muted">×${n}</span>` : ''}</a>${tag} ${srcLink(it.r)}</li>`;
      }).join('') + none;
    }).join('');
    const unHTML = un.length ? `<div class="tl-un"><b>Not located automatically — see source</b> <span class="muted">(${un.length})</span><ul>${un.map(it =>
      `<li>${esc(VERB[it.r.op] || 'Amended')} — ${srcLink(it.r, esc(amShort(m, am[it.j])) + (it.r.src && it.r.src[1] ? ', ' + esc(it.r.src[1]) : ''))}${it.r.d ? `<div class="muted small">${esc(it.r.d)}</div>` : ''}</li>`).join('')}</ul></div>` : '';
    const names = x.ams.map(j => esc(amShort(m, am[j]))).join(' and ');
    const mineOk = mine.filter(it => it.st !== 'unplaced');
    const sum = !x.ams.length ? `${plural(items.length, 'change')} from earlier amendments applied`
      : mineOk.length ? `${plural(mineOk.length, 'change')} made by ${names}${mine.length > mineOk.length ? ` (${mine.length - mineOk.length} not located)` : ''}`
      : `${names}: not parsed automatically — read the amending instrument${x.ams.length > 1 ? 's' : ''}`;
    return `<details class="tl-chpanel"${items.length <= 8 ? ' open' : ''}><summary><b>Changes at this point</b> <span class="muted">— ${sum}</span></summary>
      <ul class="tl-chl">${groups}</ul>${unHTML}</details>`;
  }

  /* markers for amendments already incorporated in a version's text ([subs. 2019]) */
  function incorporated(m, c, be, kb) {
    const out = [];
    const am = (m.fam.editions[be.ed] || {}).am || [];
    const byNode = new Map();
    for (let j = 0; j < kb; j++) {
      ((be.E || [])[j] || []).concat(((be.U || [])[j] || []).map(u => Object.assign({ op: 'amend' }, u))).forEach(r => {
        if (!r.n || !c.S.byId[r.n]) return;
        if (!byNode.has(r.n)) byNode.set(r.n, []);
        byNode.get(r.n).push({ r, j });
      });
    }
    byNode.forEach((list, n) => {
      const seen = new Set(), parts = [];
      list.forEach(o => { const k = (ABBR[o.r.op] || 'am.') + o.j; if (!seen.has(k)) { seen.add(k); parts.push(o); } });
      const yr = o => (amDate(m, am[o.j]) || '').slice(0, 4);
      const el = mkMarker('tl-inc', `[${parts.slice(0, 3).map(o => `${ABBR[o.r.op] || 'am.'} ${yr(o)}`.trim()).join(', ')}${parts.length > 3 ? ' …' : ''}]`,
        parts.map(o => `${VERB[o.r.op] || 'Amended'} by ${short(am[o.j])}${amDate(m, am[o.j]) ? ', ' + fmtDate(amDate(m, am[o.j])) : ''}${o.r.d ? ' — ' + o.r.d : ''}`).join('\n'), parts[parts.length - 1].r);
      const placed = placeMarker(c, n, el);
      list.forEach(o => out.push({ j: o.j, r: o.r, st: 'inc', el: placed ? (blockOf(c, placed) || placed) : null }));
    });
    return out;
  }
  /* subtle "Later amended" markers for amendments from index `from` on */
  function laterMarkers(m, c, be, from) {
    const am = (m.fam.editions[be.ed] || {}).am || [];
    const byNode = new Map();
    for (let j = from; j < am.length; j++) {
      ((be.E || [])[j] || []).concat(((be.U || [])[j] || []).map(u => Object.assign({ op: 'amend' }, u))).forEach(r => {
        if (!r.n || !c.S.byId[r.n] || r.st === 'unanchored') return;
        if (!byNode.has(r.n)) byNode.set(r.n, []);
        byNode.get(r.n).push({ r, j });
      });
    }
    byNode.forEach((list, n) => {
      const seen = new Set(), parts = [];
      list.forEach(o => { const k = o.r.op + o.j; if (!seen.has(k)) { seen.add(k); parts.push(o); } });
      const one = o => {
        const a = am[o.j], l = amShort(m, a), y = (amDate(m, a) || '').slice(0, 4);
        return `${LATER[o.r.op] || 'amended'}${o.r.op === 'ins' ? (o.r.pos === 'before' ? ' before' : ' after') : ''} by ${l}${y && !l.includes(y) ? ', ' + y : ''}`;
      };
      const txt = 'Later amended: ' + parts.slice(0, 2).map(one).join('; ') + (parts.length > 2 ? ` (+${parts.length - 2})` : '');
      const tipT = parts.map(o => `${VERB[o.r.op] || 'Amended'} by ${short(am[o.j])}${amDate(m, am[o.j]) ? ', ' + fmtDate(amDate(m, am[o.j])) : ''}${o.r.d ? ' — ' + o.r.d : ''}`).join('\n');
      placeMarker(c, n, mkMarker('tl-later', txt, tipT, parts[0].r));
    });
  }
  function mkMarker(cls, text, tip, r) {
    const el = document.createElement('a');
    el.className = 'tl-mk ' + cls;
    const a0 = r && r.src && r.src[0];
    if (a0) {
      el.href = docHref(a0, r.src[1] || null);
      el.dataset.pv = (r.src[1] ? 'n:' : 'd:') + a0 + (r.src[1] ? '#' + r.src[1] : '');
    }
    el.textContent = text;
    el.setAttribute('aria-label', tip);
    el.title = tip;
    return el;
  }
  function placeMarker(c, n, el) {
    const a = anchorEl(c, n); if (!a) return null;
    const b = blockOf(c, a); if (!b) return null;
    if (b.classList.contains('tl-chg')) { (b.querySelector('.tl-bl') || b).appendChild(el); return el; }
    if (/^(P|H3|H4|DIV)$/.test(b.tagName) && !b.classList.contains('tl-top')) { b.appendChild(el); return el; }
    if (b.tagName === 'H2') { (b.querySelector('span') || b).appendChild(el); return el; }
    const d = document.createElement('div');
    d.className = 'tl-mk-wrap';
    d.appendChild(el);
    b.parentNode.insertBefore(d, b.nextSibling);
    return el;
  }

  /* ------------------------------------------------------------ DOM edits */
  function blockOf(c, el) {
    while (el && el.parentElement !== c.body) el = el.parentElement;
    return el;
  }
  function anchorEl(c, id) { const el = document.getElementById('n-' + id); return el && c.body.contains(el) ? el : null; }
  // make the anchor of a provision start its own top-level block
  function splitAt(c, anchor) {
    const block = blockOf(c, anchor);
    if (!block || block === anchor) return block;
    const r = document.createRange();
    r.setStart(block, 0); r.setEndBefore(anchor);
    const frag = r.cloneContents();
    const tmp = document.createElement('div'); tmp.appendChild(frag);
    tmp.querySelectorAll('.pg,.sec,.tl-mk').forEach(x => x.remove());
    if (!tmp.textContent.trim()) return block;
    if (!/^(P|H3|H2|DIV)$/.test(block.tagName)) return block;
    const before = block.cloneNode(false);
    before.appendChild(r.extractContents());
    block.parentNode.insertBefore(before, block);
    if (block.id) { before.id = block.id; block.removeAttribute('id'); }
    block.classList.add('tl-split');
    return block;
  }
  function nextAnchor(c, n) {
    const nodes = c.S.nodes;
    for (let i = n.i + 1; i < nodes.length; i++) {
      const q = nodes[i];
      if (q.s >= n.e && !q.toc) { const el = anchorEl(c, q.id); if (el) return el; }
    }
    return null;
  }
  function nodeBlocks(c, id) {
    const n = c.S.byId[id]; if (!n) return null;
    const a = anchorEl(c, id); if (!a) return null;
    const startB = blockOf(c, a);
    if (startB && startB.classList.contains('tl-chg')) return { chg: startB };
    const endA = nextAnchor(c, n);
    const endB = endA ? splitAt(c, endA) : null;
    const first = splitAt(c, a);
    const out = [];
    for (let b = first; b && b !== endB; b = b.nextElementSibling) {
      if (b !== first && (b.classList.contains('tl-chg') || b.classList.contains('tl-top'))) break;
      out.push(b);
      if (out.length > 400) break;
    }
    return { blocks: out };
  }
  function ancestorChanged(c, id) {
    let n = c.S.byId[id];
    while (n && n.p >= 0) { n = c.S.nodes[n.p]; if (n && c.changed[n.id]) return c.changed[n.id]; }
    return null;
  }
  function badgeHTML(m, rec, verb, extra) {
    const a = rec.src && rec.src[0];
    const d = a ? amDate(m, a) : null;
    const link = a ? `<a href="${docHref(a, rec.src[1] || null)}" data-pv="${rec.src[1] ? 'n' : 'd'}:${esc(a)}${rec.src[1] ? '#' + esc(rec.src[1]) : ''}">${esc(short(a))}</a>` : 'an amending instrument';
    return `<span class="tl-badge${extra && extra.warn ? ' warn' : ''}" title="${esc(rec.d || '')}">${esc(verb)} by ${link}${d ? ', ' + fmtDate(d, true) : ''}${extra && extra.tail ? ' — ' + extra.tail : ''}</span>`;
  }
  function textHTML(t) {
    return String(t || '').split(/\n+/).filter(x => x.trim()).map(x => `<p class="pv">${esc(x)}</p>`).join('');
  }
  function insertBadge(target, html) {
    const div = document.createElement('div');
    div.className = 'tl-bline';
    div.innerHTML = html;
    target.parentNode.insertBefore(div, target);
    return div;
  }
  // text search across the text nodes of some roots (whitespace / quote tolerant)
  function textNodes(roots) {
    const out = [];
    roots.forEach(r => {
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT, { acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('.pg,.sec,.tl-badge,.tl-bline,.tl-oldwrap,del.tl-del,summary,.tl-mk,.tl-mk-wrap,.tl-top')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      } });
      let n; while ((n = w.nextNode())) out.push(n);
    });
    return out;
  }
  function wsRe(phrase) {
    const toks = String(phrase || '').match(/[A-Za-z0-9]+/g);
    if (!toks) return null;
    return new RegExp('(?<![A-Za-z0-9])' + toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^A-Za-z0-9]{0,6}') + '(?![A-Za-z0-9])', 'gi');
  }
  function findIn(roots, phrase, all) {
    const re = wsRe(phrase); if (!re) return [];
    const nodes = textNodes(roots);
    let str = ''; const starts = [];
    nodes.forEach(n => { starts.push(str.length); str += n.data; });
    const at = off => { let lo = 0, hi = starts.length - 1, a = 0; while (lo <= hi) { const q = (lo + hi) >> 1; if (starts[q] <= off) { a = q; lo = q + 1; } else hi = q - 1; } return [nodes[a], off - starts[a]]; };
    const hits = [];
    let mm;
    while ((mm = re.exec(str))) {
      const [n1, o1] = at(mm.index), [n2, o2e] = at(mm.index + mm[0].length - 1);
      hits.push({ n1, o1, n2, o2: o2e + 1 });
      if (!all) break;
    }
    return hits;
  }
  function wrapHit(h, tag, cls, tip) {
    const r = document.createRange();
    r.setStart(h.n1, h.o1); r.setEnd(h.n2, h.o2);
    const el = document.createElement(tag); el.className = cls; if (tip) el.title = tip;
    el.appendChild(r.extractContents());
    r.insertNode(el);
    return el;
  }
  function insAfter(el, text, tip) {
    const ins = document.createElement('ins'); ins.className = 'tl-ins'; ins.title = tip || '';
    ins.textContent = text;
    el.parentNode.insertBefore(ins, el.nextSibling);
    return ins;
  }

  // an inserted provision that later amendments in the same range may target (r.id = the id
  // structure.py would give it; later records carry n = that id and vn = 1)
  function regVirt(c, r, div) {
    if (!r.id) return;
    (c.virt = c.virt || {})[r.id] = div;
    div.dataset.vid = r.id;
  }

  // one parsed edit -> {st: ok|badge|unplaced, el}
  function applyOne(m, c, r) {
    const verb = VERB[r.op] || 'Amended';
    const node = r.n && c.S.byId[r.n] ? r.n : null;
    const unplaced = { st: 'unplaced' };
    const badgeAt = (tail) => {
      const a = node && anchorEl(c, node);
      if (!a) return unplaced;
      return { st: 'badge', el: insertBadge(blockOf(c, a), badgeHTML(m, r, verb, { warn: 1, tail })) };
    };
    const virt = r.vn && r.n && c.virt && c.virt[r.n];   // a provision inserted by an earlier amendment in this range
    if (r.op === 'wsub' || r.op === 'womit' || r.op === 'wins') {
      let roots;
      if (virt) roots = [virt.querySelector('.tl-new') || virt];
      else if (!node) {
        // global changes: only the provisions where timeline.py found the words (r.ns), never the arrangement / TOC
        const ns = (r.ns || []).filter(id => c.S.byId[id]);
        if (r.st === 'text' && ns.length) {
          roots = [];
          ns.forEach(id => {
            const anc = ancestorChanged(c, id) || c.changed[id];
            if (anc) { if (!roots.includes(anc)) roots.push(anc.querySelector('.tl-new') || anc); return; }
            const nb = nodeBlocks(c, id);
            if (nb) (nb.chg ? [nb.chg] : nb.blocks).forEach(b => { if (!roots.includes(b)) roots.push(b); });
          });
        } else roots = r.st === 'text' ? [c.body] : null;
      } else {
        const anc = ancestorChanged(c, node) || c.changed[node];
        if (anc) roots = [anc.querySelector('.tl-new') || anc];
        else { const nb = nodeBlocks(c, node); roots = nb ? (nb.chg ? [nb.chg.querySelector('.tl-new') || nb.chg] : nb.blocks) : null; }
      }
      if (!roots || !roots.length || r.st === 'notfound' || r.st === 'notext') return badgeAt('words not located; see source');
      const tip = `${verb} by ${short(r.src[0])}`;
      let first = null;
      // r.m: the words exactly as printed in this version (OCR / quote / hyphenation variants of r.old);
      // r.occ: which occurrence inside the provision is meant (0 = first)
      const pick = (o, all) => { const hs = findIn(roots, o, all || r.occ > 0); return all ? hs : (r.occ > 0 ? hs.slice(r.occ, r.occ + 1) : hs.slice(0, 1)); };
      if (r.op === 'wins') {
        let hits = pick((r.m && r.m[0]) || r.anchor, false);
        if (!hits.length && r.m) hits = pick(r.anchor, false);
        if (hits.length) {
          const el = wrapHit(hits[0], 'span', 'tl-anchor');
          if (r.wpos === 'before') { const ins = document.createElement('ins'); ins.className = 'tl-ins'; ins.title = tip; ins.textContent = r.new + ' '; el.parentNode.insertBefore(ins, el); first = ins; }
          else first = insAfter(el, ' ' + r.new, tip);
        }
      } else {
        (r.old || []).forEach((o, oi) => {
          let hits = pick((r.m && r.m[oi]) || o, !!r.g);
          if (!hits.length && r.m && r.m[oi]) hits = pick(o, !!r.g);
          for (let k = hits.length - 1; k >= 0; k--) {
            const del = wrapHit(hits[k], 'del', 'tl-del', tip);
            if (r.op === 'wsub' && r.new) insAfter(del, r.new, tip);
            first = del;
          }
        });
      }
      if (first) return { st: 'ok', el: first };
      return badgeAt('words not located; see source');
    }
    if (virt) {
      const ex = r.st === 'text' && !r.ax;
      if (r.op === 'ins' && r.t && (r.st === 'text' || r.st === 'approxpos')) {
        const div = document.createElement('div');
        div.className = 'tl-chg tl-insd';
        div.innerHTML = `<div class="tl-bl">${badgeHTML(m, r, verb)}</div><div class="tl-new">${textHTML(r.t)}</div>`;
        virt.parentNode.insertBefore(div, r.pos === 'before' ? virt : virt.nextSibling);
        regVirt(c, r, div);
        return { st: 'ok', el: div };
      }
      if (r.op === 'sub' && ex && r.t) { const nw = virt.querySelector('.tl-new'); if (nw) nw.innerHTML = textHTML(r.t); }
      else if (r.op === 'omit' && ex) virt.classList.add('tl-omitted');
      (virt.querySelector('.tl-bl') || virt).insertAdjacentHTML('beforeend', badgeHTML(m, r, verb, ex ? {} : { warn: 1, tail: 'see source' }));
      return { st: ex ? 'ok' : 'badge', el: virt };
    }
    if (!node) return unplaced;
    const anc = ancestorChanged(c, node);
    if (anc) {
      anc.querySelector('.tl-bl').insertAdjacentHTML('beforeend', badgeHTML(m, r, verb, { warn: 1, tail: `also affects ${esc(c.S.byId[node].label)}; see source` }));
      return { st: 'badge', el: anc };
    }
    const nb = nodeBlocks(c, node);
    if (!nb) return unplaced;
    const exact = r.st === 'text' && !r.ax;
    const label = esc(c.S.byId[node].label);
    if (nb.chg) {   // provision already changed by an earlier amendment in this range
      const ch = nb.chg;
      if (r.op === 'ins' && r.t && (r.st === 'text' || r.st === 'approxpos')) {
        const div = document.createElement('div');
        div.className = 'tl-chg tl-insd';
        div.innerHTML = `<div class="tl-bl">${badgeHTML(m, r, verb, { tail: `${r.pos === 'before' ? 'before' : 'after'} ${label}` })}</div><div class="tl-new">${textHTML(r.t)}</div>`;
        let after = ch;
        while (after.nextElementSibling && after.nextElementSibling.classList.contains('tl-insd')) after = after.nextElementSibling;
        if (r.pos === 'before') ch.parentNode.insertBefore(div, ch); else ch.parentNode.insertBefore(div, after.nextSibling);
        regVirt(c, r, div);
        return { st: 'ok', el: div };
      }
      if (r.op === 'sub' && exact && r.t) ch.querySelector('.tl-new') && (ch.querySelector('.tl-new').innerHTML = textHTML(r.t));
      if (r.op === 'omit' && exact) { ch.classList.add('tl-omitted'); const nw = ch.querySelector('.tl-new'); if (nw) nw.remove(); }
      ch.querySelector('.tl-bl').insertAdjacentHTML('beforeend', badgeHTML(m, r, verb, exact ? {} : { warn: 1, tail: 'see source' }));
      return { st: exact ? 'ok' : 'badge', el: ch };
    }
    const blocks = nb.blocks;
    if (!blocks.length) return unplaced;
    if ((r.op === 'sub' || r.op === 'omit') && exact && (r.op === 'omit' || r.t)) {
      const wrap = document.createElement('div');
      wrap.className = 'tl-chg ' + (r.op === 'sub' ? 'tl-sub' : 'tl-omitted');
      wrap.dataset.n = node;
      blocks[0].parentNode.insertBefore(wrap, blocks[0]);
      wrap.innerHTML = `<div class="tl-bl">${badgeHTML(m, r, verb)}</div><details class="tl-oldwrap"><summary>${r.op === 'omit' ? `[${label} omitted] — show the omitted text` : `Show ${label} as it stood before`}</summary><div class="tl-old"></div></details>${r.op === 'sub' ? `<div class="tl-new">${textHTML(r.t)}</div>` : ''}`;
      const old = wrap.querySelector('.tl-old');
      blocks.forEach(b => old.appendChild(b));
      c.changed[node] = wrap;
      return { st: 'ok', el: wrap };
    }
    if (r.op === 'ins' && r.t && (r.st === 'text' || r.st === 'approxpos')) {
      const div = document.createElement('div');
      div.className = 'tl-chg tl-insd';
      div.innerHTML = `<div class="tl-bl">${badgeHTML(m, r, verb, r.st === 'approxpos' ? { warn: 1, tail: `position approximate (near ${label})` } : { tail: `${r.pos === 'before' ? 'before' : 'after'} ${label}` })}</div><div class="tl-new">${textHTML(r.t)}</div>`;
      if (r.pos === 'before') blocks[0].parentNode.insertBefore(div, blocks[0]);
      else {
        let last = blocks[blocks.length - 1];
        while (last.nextElementSibling && last.nextElementSibling.classList.contains('tl-insd')) last = last.nextElementSibling;
        last.parentNode.insertBefore(div, last.nextSibling);
      }
      regVirt(c, r, div);
      return { st: 'ok', el: div };
    }
    // located, but the change itself could not be applied: say so on the provision
    const why = r.op === 'heading' && r.new ? `new heading: “${esc(r.new)}”` :
      r.st === 'approx' || r.ax ? `a sub-provision of ${label} (exact target not identified); text shown unamended — see source` :
      r.op === 'renum' ? 'see source' : 'text not parsed; see source';
    return { st: 'badge', el: insertBadge(blocks[0], badgeHTML(m, r, verb, { warn: r.op !== 'heading' && r.op !== 'renum', tail: why })) };
  }

  /* hash-only changes (&at=) on the same document */
  window.addEventListener('hashchange', () => setTimeout(() => {
    const m = TL.cur;
    if (!m || !m.bar || !m.bar.isConnected) return;
    const h = location.hash || '', i = h.indexOf('?');
    const path = i < 0 ? h : h.slice(0, i);
    if (decodeURIComponent(path.replace(/^#\/doc\//, '')) !== m.slug) return;
    const at = new URLSearchParams(i < 0 ? '' : h.slice(i + 1)).get('at');
    const t = at ? D(at) : m.defT;
    if (!isNaN(t) && t !== m.T) setT(m, t, {});
  }, 0));
})();
