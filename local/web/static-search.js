/* IRDAI Repository — full-text search without a server (GitHub Pages build).
   The index is built by local/build_static.py from the same chunks the local
   server searches (.cache/index/chunks.sqlite):
     data/search/meta.json      chunk table (doc, node, offsets, page), lengths
     data/search/t/<xx>.json    postings for the terms starting with xx
     data/search/c/<n>.json     the first characters of each chunk (snippets)
   Ranking is BM25 over provision text and headings, with a bonus when the
   query also names the instrument. Returns the /api/search response shape so
   wiki.js renders both the same way. */
(function () {
  'use strict';
  const BASE = 'data/search/';
  const STOP = new Set('a an and are as at be by for from has have in is it its of on or shall that the this to under was were which with any all such may be been not no'.split(' '));
  const cache = { meta: null, t: {}, c: {} };
  const get = url => fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });

  // must match tokens() in local/build_static.py
  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && w.endsWith('sses')) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function tokens(s) {
    return (String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => w.length > 1 && !STOP.has(w)).map(stem);
  }
  const shardOf = t => t.slice(0, 2);

  function meta() { return cache.meta ? Promise.resolve(cache.meta) : get(BASE + 'meta.json').then(m => (cache.meta = m)); }
  function shard(k) { return cache.t[k] || (cache.t[k] = get(BASE + 't/' + encodeURIComponent(k) + '.json').catch(() => ({}))); }
  function snippets(b) { return cache.c[b] || (cache.c[b] = get(BASE + 'c/' + b + '.json').catch(() => [])); }

  window.staticSearch = function (q, k) {
    const t0 = performance.now();
    k = k || 20;
    const qt = [...new Set(tokens(q))];
    if (!qt.length) return Promise.resolve({ results: [], took_s: 0 });
    return meta().then(m => Promise.all([...new Set(qt.map(shardOf))].map(shard)).then(shards => {
      const post = {};
      shards.forEach(sh => qt.forEach(t => { if (sh[t]) post[t] = sh[t]; }));
      const N = m.n, avg = m.avgdl, K1 = 1.2, B = 0.75;
      const score = new Map(), hits = new Map();
      qt.forEach(t => {
        const p = post[t]; if (!p) return;
        const df = p.length / 2, idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        let id = 0;
        for (let i = 0; i < p.length; i += 2) {
          id += p[i];                                   // delta-encoded chunk ids
          const tf = p[i + 1], dl = m.dl[id];
          score.set(id, (score.get(id) || 0) + idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * dl / avg)));
          hits.set(id, (hits.get(id) || 0) + 1);
        }
      });
      // reward chunks matching more of the query, and the instrument's own title
      const titleTok = {};
      const ranked = [...score.entries()].map(([id, sc]) => {
        const slug = m.slugs[m.doc[id]];
        const tt = titleTok[slug] || (titleTok[slug] = new Set(tokens(typeof title === 'function' ? title(slug) : slug)));
        const inTitle = qt.filter(t => tt.has(t)).length;
        return [id, sc * (0.5 + hits.get(id) / qt.length) * (1 + 0.15 * inTitle)];
      }).sort((a, b) => b[1] - a[1]);
      // at most three passages per instrument, like the server
      const per = {}, top = [];
      for (const [id] of ranked) {
        const d = m.doc[id];
        if ((per[d] = (per[d] || 0) + 1) > 3) continue;
        top.push(id);
        if (top.length >= k) break;
      }
      const blocks = [...new Set(top.map(id => Math.floor(id / m.block)))];
      return Promise.all(blocks.map(b => snippets(b).then(s => [b, s]))).then(bs => {
        const sn = Object.fromEntries(bs);
        const results = top.map(id => {
          const c = m.ch[id], slug = m.slugs[m.doc[id]];
          // wiki.js globals (top-level const/function, shared across scripts)
          const d = (typeof W !== 'undefined' && W.docs && W.docs[slug]) || {};
          return { slug, nodes: c[0] ? [c[0]] : [], label: c[1], s: c[2], e: c[3], pg: c[4] || null, att: c[5] || null,
            text: (sn[Math.floor(id / m.block)] || [])[id % m.block] || '',
            type: d.type || '', date: d.dateIssued || '', flags: typeof isDraft === 'function' && isDraft(slug) ? ['draft'] : [] };
        });
        return { results, took_s: +((performance.now() - t0) / 1000).toFixed(2), engine: 'static' };
      });
    }));
  };
})();
