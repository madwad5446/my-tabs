// store.js: saves songs on this device and syncs them with a private GitHub repository.
// Layout of the private repo:
//   library.json      song details, per-song settings (speed, key, capo), removed songs
//   sheets/<id>.txt   the lyrics/chords/tab you pasted for each song
(function () {
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  const now = () => Date.now();
  let lib = LS.get('gt.lib', null);
  let cfg = LS.get('gt.cfg', { owner: '', repo: '', token: '' });
  let pending = LS.get('gt.pending', []); // song ids whose sheet still needs uploading
  let listeners = [];
  let status = { state: 'local', msg: 'Not connected. Songs are saved on this device only.', at: 0 };

  function emptyLib() { return { v: 1, songs: {}, prefs: {}, removed: {}, dismissed: {} }; }

  function seedSong(s) {
    const id = s.id;
    const pop = window.SEED_POP ? window.SEED_POP[id.replace(/^ug/, '')] : undefined;
    return { id, title: s.title, artist: s.artist, type: s.type, ugUrl: s.ugUrl, ugKey: s.key, key: '', capo: s.capo, tuning: s.tuning, chords: s.chords, pop: pop == null ? 0 : pop, source: 'ug', crowd: '', sheetU: 0, u: 1 };
  }

  function ensureSeed() {
    if (!lib) lib = emptyLib();
    for (const s of window.SEED_SONGS || []) {
      if (!lib.songs[s.id] && !lib.removed[s.id]) lib.songs[s.id] = seedSong(s);
    }
    saveLocal();
  }

  function saveLocal() { LS.set('gt.lib', lib); }
  function emit() { listeners.forEach(f => { try { f(status); } catch (e) {} }); }
  function setStatus(state, msg) { status = { state, msg, at: now() }; emit(); }

  // ---------- Merging (newest change wins, per song) ----------
  function mergeLib(a, b) {
    const out = emptyLib();
    const ids = new Set([...Object.keys(a.songs || {}), ...Object.keys(b.songs || {})]);
    for (const id of ids) {
      const x = a.songs[id], y = b.songs[id];
      out.songs[id] = !x ? y : !y ? x : ((y.u || 0) > (x.u || 0) ? y : x);
    }
    const pids = new Set([...Object.keys(a.prefs || {}), ...Object.keys(b.prefs || {})]);
    for (const id of pids) {
      const x = (a.prefs || {})[id], y = (b.prefs || {})[id];
      out.prefs[id] = !x ? y : !y ? x : ((y.u || 0) > (x.u || 0) ? y : x);
    }
    const rids = new Set([...Object.keys(a.removed || {}), ...Object.keys(b.removed || {})]);
    for (const id of rids) out.removed[id] = Math.max((a.removed || {})[id] || 0, (b.removed || {})[id] || 0);
    // dismissed suggestions: value > 0 = hidden at that time, value < 0 = restored at that time
    const dids = new Set([...Object.keys(a.dismissed || {}), ...Object.keys(b.dismissed || {})]);
    for (const k of dids) {
      const x = (a.dismissed || {})[k] || 0, y = (b.dismissed || {})[k] || 0;
      out.dismissed[k] = Math.abs(x) >= Math.abs(y) ? x : y;
    }
    // a song removed after its last edit stays removed
    for (const id of Object.keys(out.removed)) {
      const s = out.songs[id];
      if (s && (s.u || 0) <= out.removed[id]) delete out.songs[id];
      else if (s) delete out.removed[id];
    }
    return out;
  }

  // ---------- GitHub ----------
  const b64enc = s => btoa(unescape(encodeURIComponent(s)));
  const b64dec = s => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));

  function configured() { return !!(cfg.owner && cfg.repo && cfg.token); }

  async function gh(path, opts = {}) {
    const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}`;
    const res = await fetch(url + (opts.method ? '' : `?t=${now()}`), {
      method: opts.method || 'GET',
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
    return res;
  }

  async function getFile(path) {
    const r = await gh(path);
    if (r.status === 404) return null;
    if (r.status === 401) throw new Error('GitHub rejected the token. Check it in Settings.');
    if (!r.ok) throw new Error(`GitHub error ${r.status} reading ${path}`);
    const j = await r.json();
    return { text: b64dec(j.content || ''), sha: j.sha };
  }

  async function putFile(path, text, sha, message) {
    const r = await gh(path, { method: 'PUT', body: { message, content: b64enc(text), ...(sha ? { sha } : {}) } });
    if (r.status === 409 || r.status === 422) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (r.status === 401 || r.status === 403) throw new Error('GitHub refused the save. The token needs Contents: read and write on this repo.');
    if (r.status === 404) throw new Error('Repository not found. Check the username and repo name.');
    if (!r.ok) throw new Error(`GitHub error ${r.status} saving ${path}`);
    return (await r.json()).content.sha;
  }

  let syncing = null, again = false, timer = null;

  function scheduleSync(ms = 2500) {
    if (!configured()) return;
    clearTimeout(timer);
    timer = setTimeout(() => sync(), ms);
  }

  async function sync() {
    if (!configured()) { setStatus('local', 'Not connected. Songs are saved on this device only.'); return; }
    if (!navigator.onLine) { setStatus('err', 'Offline. Changes are saved on this device and will sync when you reconnect.'); return; }
    if (syncing) { again = true; return syncing; }
    syncing = (async () => {
      setStatus('busy', 'Syncing…');
      try {
        // 1. upload any sheets saved while offline
        for (const id of [...pending]) {
          const cached = LS.get('gt.sheet.' + id, null);
          if (cached) {
            const existing = await getFile(`sheets/${id}.txt`);
            await putFile(`sheets/${id}.txt`, cached.text, existing && existing.sha, `Update sheet: ${(lib.songs[id] || {}).title || id}`);
          }
          pending = pending.filter(x => x !== id); LS.set('gt.pending', pending);
        }
        // 2. merge library.json both ways
        for (let attempt = 0; attempt < 3; attempt++) {
          const remote = await getFile('library.json');
          const merged = remote ? mergeLib(lib, JSON.parse(remote.text)) : mergeLib(lib, emptyLib());
          lib = merged; ensureSeed();
          const text = JSON.stringify(lib);
          if (remote && remote.text === text) break;
          try { await putFile('library.json', text, remote && remote.sha, 'Update song library'); break; }
          catch (e) { if (!e.conflict) throw e; }
        }
        saveLocal();
        // 3. download sheets that changed on another device
        for (const s of Object.values(lib.songs)) {
          if (!s.sheetU) continue;
          const cached = LS.get('gt.sheet.' + s.id, null);
          if (cached && cached.u >= s.sheetU) continue;
          const f = await getFile(`sheets/${s.id}.txt`);
          if (f) LS.set('gt.sheet.' + s.id, { text: f.text, u: s.sheetU });
        }
        setStatus('ok', 'Synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      } catch (e) {
        setStatus('err', e.message || String(e));
      }
    })();
    try { await syncing; } finally {
      syncing = null;
      if (again) { again = false; scheduleSync(500); }
    }
    emit();
  }

  window.addEventListener('online', () => scheduleSync(500));

  // ---------- Public API ----------
  const Store = {
    init() { ensureSeed(); if (configured()) { setStatus('busy', 'Connecting…'); sync(); } },
    onChange(f) { listeners.push(f); },
    status: () => status,
    songs: () => Object.values(lib.songs),
    song: id => lib.songs[id],
    prefs: id => lib.prefs[id] || {},
    setPrefs(id, patch) {
      lib.prefs[id] = { ...(lib.prefs[id] || {}), ...patch, u: now() };
      saveLocal(); scheduleSync(4000);
    },
    saveSong(song) {
      song.u = now();
      lib.songs[song.id] = song;
      delete lib.removed[song.id];
      saveLocal(); scheduleSync();
      return song;
    },
    removeSong(id) {
      const s = lib.songs[id];
      if (!s) return null;
      delete lib.songs[id];
      lib.removed[id] = now();
      saveLocal(); scheduleSync();
      return s;
    },
    restoreSong(song) {
      delete lib.removed[song.id];
      song.u = now();
      lib.songs[song.id] = song;
      saveLocal(); scheduleSync();
    },
    dismissed: key => ((lib.dismissed || {})[key] || 0) > 0,
    dismissedKeys: () => Object.keys(lib.dismissed || {}).filter(k => lib.dismissed[k] > 0),
    dismiss(key) { lib.dismissed = lib.dismissed || {}; lib.dismissed[key] = now(); saveLocal(); scheduleSync(); },
    undismiss(key) { lib.dismissed = lib.dismissed || {}; lib.dismissed[key] = -now(); saveLocal(); scheduleSync(); },
    removedSeedSongs() {
      return (window.SEED_SONGS || []).filter(s => lib.removed[s.id]).map(seedSong);
    },
    getSheet(id) { const c = LS.get('gt.sheet.' + id, null); return c ? c.text : ''; },
    async fetchSheetIfNeeded(id) {
      const s = lib.songs[id];
      if (!s || !s.sheetU || !configured()) return false;
      const c = LS.get('gt.sheet.' + id, null);
      if (c && c.u >= s.sheetU) return false;
      try { const f = await getFile(`sheets/${id}.txt`); if (f) { LS.set('gt.sheet.' + id, { text: f.text, u: s.sheetU }); return true; } } catch (e) {}
      return false;
    },
    saveSheet(id, text) {
      const u = now();
      LS.set('gt.sheet.' + id, { text, u });
      const s = lib.songs[id];
      if (s) { s.sheetU = text ? u : 0; s.u = u; }
      if (!pending.includes(id)) pending.push(id);
      LS.set('gt.pending', pending);
      saveLocal(); scheduleSync(1000);
    },
    config: () => ({ ...cfg }),
    setConfig(c) { cfg = { ...cfg, ...c }; LS.set('gt.cfg', cfg); },
    configured,
    sync,
    ui: () => LS.get('gt.ui', { font: 15, wrap: false, fit: true, diagrams: true, sort: 'title' }),
    setUi(p) { LS.set('gt.ui', { ...Store.ui(), ...p }); },
    exportAll() {
      const sheets = {};
      for (const id of Object.keys(lib.songs)) { const t = Store.getSheet(id); if (t) sheets[id] = t; }
      return { exported: new Date().toISOString(), lib, sheets };
    },
    importAll(data) {
      if (!data || !data.lib || !data.lib.songs) throw new Error('That file is not a My Tabs backup.');
      lib = mergeLib(lib, data.lib);
      for (const [id, text] of Object.entries(data.sheets || {})) {
        LS.set('gt.sheet.' + id, { text, u: (lib.songs[id] || {}).sheetU || now() });
        if (!pending.includes(id)) pending.push(id);
      }
      LS.set('gt.pending', pending);
      saveLocal(); scheduleSync(500);
    },
  };
  window.Store = Store;
})();
