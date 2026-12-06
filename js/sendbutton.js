/* sendbutton.js: the "Send to My Tabs" bookmark button.
   It runs on an Ultimate Guitar page in your own browser, reads the sheet you are looking at,
   and hands it to the My Tabs app window. Your GitHub token never leaves the app.
   No // comments inside SEND_SRC: it becomes a one-line bookmark. */
window.SEND_SRC = `(async () => {
  const APP = 'https://madwad5446.github.io/my-tabs/';
  const ORIGIN = 'https://madwad5446.github.io';
  if (!/ultimate-guitar\\.com$/.test(location.hostname)) { alert('Open a song on Ultimate Guitar first, then click Send to My Tabs.'); return; }
  const old = document.getElementById('mt-send'); if (old) old.remove();
  const box = document.createElement('div');
  box.id = 'mt-send';
  box.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;background:#111;color:#fff;font:15px/1.4 system-ui,sans-serif;padding:14px 16px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.4);max-width:330px';
  const say = (h) => { box.innerHTML = '<div style="font-weight:700;margin-bottom:6px">My Tabs</div>' + h; };
  document.body.appendChild(box);
  const clean = (c) => (c || '').replace(/\\r/g, '').replace(/\\[ch\\]([^\\[]*)\\[\\/ch\\]/g, '$1').replace(/\\[\\/?tab\\]/g, '').replace(/\\n{3,}/g, '\\n\\n').trim();
  const fromData = (d) => {
    const t = d.tab, v = d.tab_view || {}, m = v.meta || {};
    return { ugId: t.id, title: t.song_name, artist: t.artist_name, url: t.tab_url, capo: m.capo || 0, tuning: (m.tuning && m.tuning.value) || '', key: t.tonality_name || '', text: clean(v.wiki_tab && v.wiki_tab.content) };
  };
  const fromHtml = (h) => {
    const m = h.match(/class="js-store" data-content="([^"]+)"/);
    if (!m) return null;
    const ta = document.createElement('textarea'); ta.innerHTML = m[1];
    return fromData(JSON.parse(ta.value).store.page.data);
  };
  say('Opening your app…');
  const w = window.open(APP + '#import', 'mytabs');
  if (!w) { say('Your browser blocked the app window. Allow pop-ups for ultimate-guitar.com and click the button again.'); return; }
  const ask = (msg, replyType, ms) => new Promise((res, rej) => {
    const to = setTimeout(() => { removeEventListener('message', h); clearInterval(iv); rej(new Error('timeout')); }, ms || 20000);
    function h(e) { if (e.origin === ORIGIN && e.data && e.data.type === replyType) { clearTimeout(to); clearInterval(iv); removeEventListener('message', h); res(e.data); } }
    addEventListener('message', h);
    const send = () => { try { w.postMessage(msg, ORIGIN); } catch (e) {} };
    send(); const iv = setInterval(send, 600);
  });
  try { await ask({ type: 'mytabs-hello' }, 'mytabs-ready', 25000); }
  catch (e) { say('The app did not answer. Open it once in this browser and connect it in Settings, then try again.'); return; }
  const store = window.UGAPP && UGAPP.store && UGAPP.store.page && UGAPP.store.page.data;
  const onSong = !!(store && store.tab && store.tab_view);
  const sendOne = async (song) => { const r = await ask({ type: 'mytabs-import', song: song, id: Date.now() + Math.random() }, 'mytabs-imported', 20000); return r; };
  const doAll = async () => {
    if (location.hostname !== 'tabs.ultimate-guitar.com') { say('Open any song page on Ultimate Guitar first (any tab), then click the button and choose Send all.'); return; }
    const need = await ask({ type: 'mytabs-need' }, 'mytabs-need', 15000);
    const list = need.list || [];
    if (!list.length) { say('Every song in your app already has a sheet. Nothing to send.'); return; }
    let ok = 0, fail = 0, stop = false;
    for (let i = 0; i < list.length && !stop; i++) {
      say('Sending ' + (i + 1) + ' of ' + list.length + '…<br><small style="opacity:.75">' + list[i].title + '</small><br><button id="mt-stop" style="margin-top:8px">Stop</button>');
      document.getElementById('mt-stop').onclick = () => { stop = true; };
      try {
        const h = await (await fetch(list[i].ugUrl, { credentials: 'include' })).text();
        const s = fromHtml(h);
        if (s && s.text) { s.appId = list[i].id; await sendOne(s); ok++; } else fail++;
      } catch (e) { fail++; }
      await new Promise(r => setTimeout(r, 1500));
    }
    say('Done. Sent ' + ok + ' song' + (ok === 1 ? '' : 's') + (fail ? ', ' + fail + ' could not be read' : '') + '.<br><small style="opacity:.75">Your app saves them to your private library.</small>');
  };
  const doOne = async () => {
    const s = fromData(store);
    if (!s.text) { say('This page has no sheet to send.'); return; }
    say('Sending “' + s.title + '”…');
    try { const r = await sendOne(s); say('Saved “' + s.title + '” to My Tabs' + (r.created ? ' as a new song' : '') + '.'); }
    catch (e) { say('Sending failed. Make sure the app tab is open, then try again.'); }
  };
  say((onSong ? '<button id="mt-one" style="display:block;width:100%;margin:6px 0;padding:8px;font-weight:700">Send this song</button>' : '') +
      '<button id="mt-all" style="display:block;width:100%;margin:6px 0;padding:8px">Send all songs that have no sheet yet</button>' +
      '<button id="mt-x" style="display:block;width:100%;margin:6px 0;padding:6px;background:none;color:#bbb;border:0">Close</button>');
  if (onSong) document.getElementById('mt-one').onclick = doOne;
  document.getElementById('mt-all').onclick = doAll;
  document.getElementById('mt-x').onclick = () => box.remove();
})();`;

// ---- App side: receive sheets from the button ----
(function () {
  const link = document.getElementById('sendBtnLink');
  const code = 'javascript:' + encodeURIComponent(window.SEND_SRC);
  if (link) link.href = code;
  const copyBtn = document.getElementById('copySendBtn');
  if (copyBtn) copyBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(code); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    copyBtn.textContent = 'Copied ✓';
    setTimeout(() => { copyBtn.textContent = 'Copy button code'; }, 2500);
  };
  const UG = ['https://tabs.ultimate-guitar.com', 'https://www.ultimate-guitar.com'];
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  const seen = new Set();
  window.addEventListener('message', e => {
    if (!UG.includes(e.origin) || !e.data || typeof e.data !== 'object') return;
    const d = e.data;
    const reply = msg => { try { e.source.postMessage(msg, e.origin); } catch (err) {} };
    if (d.type === 'mytabs-hello') { reply({ type: 'mytabs-ready' }); return; }
    if (d.type === 'mytabs-need') {
      const list = Store.songs()
        .filter(s => s.ugUrl && /^https:\/\/tabs\.ultimate-guitar\.com\//.test(s.ugUrl) && !s.sheetU && !Store.getSheet(s.id))
        .map(s => ({ id: s.id, title: s.title, ugUrl: s.ugUrl }));
      reply({ type: 'mytabs-need', list });
      return;
    }
    if (d.type === 'mytabs-import' && d.song) {
      if (seen.has(d.id)) { reply({ type: 'mytabs-imported', dup: true }); return; }
      seen.add(d.id);
      const s = d.song;
      const text = String(s.text || '').slice(0, 200000);
      if (!text) return;
      let song = (s.appId && Store.song(s.appId)) || Store.song('ug' + s.ugId)
        || Store.songs().find(x => norm(x.artist) === norm(s.artist) && norm(x.title) === norm(s.title));
      let created = false;
      if (!song) {
        created = true;
        song = { id: 'ug' + s.ugId, title: String(s.title || 'Untitled'), artist: String(s.artist || 'Unknown artist'), type: 'Chords', ugUrl: String(s.url || ''), key: '', ugKey: String(s.key || ''), capo: Number(s.capo) || 0, tuning: s.tuning && s.tuning !== 'E A D G B E' ? String(s.tuning) : 'Standard (E A D G B E)', chords: [], pop: 0, source: 'ug', crowd: '', sheetU: 0 };
      }
      const chords = window.Chords.chordsInSheet(text);
      if (chords.length) song.chords = chords;
      if (!song.capo && s.capo) song.capo = Number(s.capo) || 0;
      Store.saveSong(song);
      Store.saveSheet(song.id, text);
      reply({ type: 'mytabs-imported', id: song.id, created });
      if (window.__app) { window.__app.renderList(); window.__app.toast('Received “' + song.title + '”'); }
    }
  });
})();
