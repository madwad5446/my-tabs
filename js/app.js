// app.js: screens, song view, autoscroll, transpose, add/edit/remove.
(function () {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const C = window.Chords;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const sortName = s => norm(s).replace(/^the /, '');

  let ui = Store.ui();
  let currentId = null;

  // ---------- helpers ----------
  function toast(msg, action, ms = 5000) {
    const t = $('#toast');
    t.innerHTML = esc(msg) + (action ? ` <button class="smallbtn" style="margin-left:10px;background:#fff;color:#111">${esc(action.label)}</button>` : '');
    t.classList.remove('hidden');
    if (action) t.querySelector('button').onclick = () => { action.fn(); t.classList.add('hidden'); };
    clearTimeout(toast.tm);
    toast.tm = setTimeout(() => t.classList.add('hidden'), ms);
  }

  function songChords(song) {
    const sheet = Store.getSheet(song.id);
    const fromSheet = sheet ? C.chordsInSheet(sheet) : [];
    return fromSheet.length ? fromSheet : (song.chords || []);
  }

  // The key of the chord shapes as written (before capo and before any transposing).
  function shapeKey(song) {
    if (song.key) return song.key;
    const chords = songChords(song);
    const g = C.guessKey(chords);
    if (!g) return song.ugKey || '';
    return g;
  }

  function isCrowd(song) {
    if (song.crowd === 'yes') return true;
    if (song.crowd === 'no') return false;
    return (song.pop || 0) >= (window.CROWD_THRESHOLD || 2000);
  }

  function songState(song) {
    const p = Store.prefs(song.id);
    const transpose = p.transpose || 0;
    const capo = p.capo != null ? p.capo : (song.capo || 0);
    const baseKey = shapeKey(song);
    const playKey = baseKey ? C.transposeKey(baseKey, transpose) : '';
    const soundKey = baseKey ? C.transposeKey(baseKey, transpose + capo) : '';
    const changed = transpose !== 0 || capo !== (song.capo || 0);
    return { transpose, capo, baseKey, playKey, soundKey, changed, speed: p.speed || 10 };
  }

  // ---------- navigation ----------
  function showTab(id) {
    $$('#app > .view').forEach(v => v.classList.toggle('hidden', v.id !== id));
    $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.v === id));
    if (id === 'suggestView') renderSuggestions();
    if (id === 'settingsView') renderSettings();
  }
  $$('#tabbar button').forEach(b => b.onclick = () => showTab(b.dataset.v));

  let ignorePop = 0;
  function goBack() { ignorePop++; history.back(); }
  window.addEventListener('popstate', () => {
    if (ignorePop) { ignorePop--; return; }
    if (!$('#editView').classList.contains('hidden')) { closeEdit(true); return; }
    if (!$('#songView').classList.contains('hidden')) { closeSong(true); }
  });

  // ---------- song list ----------
  function renderList() {
    const q = norm($('#search').value);
    const sort = ui.sort || 'title';
    $$('#sortSeg button').forEach(b => b.classList.toggle('on', b.dataset.sort === sort));
    $('#crowdNote').classList.toggle('hidden', sort !== 'crowd');
    const memF = ui.mem === 'yes' ? 'yes' : 'all';
    $$('#memSeg button').forEach(b => b.classList.toggle('on', b.dataset.mem === memF));
    let songs = Store.songs().filter(s => s.status !== 'learning');
    if (memF === 'yes') songs = songs.filter(s => s.memorized);
    else if (memF === 'no') songs = songs.filter(s => !s.memorized);
    $('#count').textContent = songs.length + (memF === 'yes' ? ' memorized' : memF === 'no' ? ' to practice' : ' songs');
    if (q) songs = songs.filter(s => norm(s.title + ' ' + s.artist).includes(q) || norm(s.artist + ' ' + s.title).includes(q));
    if (sort === 'title') songs.sort((a, b) => sortName(a.title).localeCompare(sortName(b.title)) || sortName(a.artist).localeCompare(sortName(b.artist)));
    else if (sort === 'artist') songs.sort((a, b) => sortName(a.artist).localeCompare(sortName(b.artist)) || sortName(a.title).localeCompare(sortName(b.title)));
    else songs.sort((a, b) => {
      const rank = s => s.crowd === 'yes' ? 0 : s.crowd === 'no' ? 2 : 1;
      return rank(a) - rank(b) || (b.pop || 0) - (a.pop || 0) || sortName(a.title).localeCompare(sortName(b.title));
    });

    const ul = $('#songList');
    if (!songs.length) { ul.innerHTML = `<div class="empty">${q ? 'No songs match “' + esc($('#search').value) + '”.' : memF === 'yes' ? 'No memorized songs yet. Open a song and tap ⋯ → Mark as memorized, or swipe a song left.' : 'No songs here yet. Tap + to add one.'}</div>`; return; }
    let html = '', last = '';
    songs.forEach((s, i) => {
      if (sort === 'artist') {
        if (s.artist !== last) {
          const n = songs.filter(x => x.artist === s.artist).length;
          html += `<li class="artisthead"><span>${esc(s.artist)}</span><span class="n">${n} song${n === 1 ? '' : 's'}</span></li>`;
          last = s.artist;
        }
      } else if (sort !== 'crowd') {
        const letterSrc = sortName(s.title);
        let L = (letterSrc[0] || '#').toUpperCase();
        if (!/[A-Z]/.test(L)) L = '#';
        if (L !== last) { html += `<li class="letter">${L}</li>`; last = L; }
      }
      const st = songState(s);
      const hasSheet = !!s.sheetU || !!Store.getSheet(s.id);
      html += `<li class="swipe" data-id="${esc(s.id)}"><div class="swipe-acts"><button class="sw-mem" data-mem="${esc(s.id)}">${s.memorized ? 'Not<br>memorized' : '✓<br>Memorized'}</button><button class="sw-learn" data-learn="${esc(s.id)}">Move to<br>Learn</button><button class="swipe-del" data-del="${esc(s.id)}">Remove</button></div><div class="row">
        ${sort === 'crowd' ? `<span class="rank">${i + 1}</span>` : ''}
        <div class="main"><div class="t">${esc(s.title)}</div>${sort === 'artist' ? '' : `<div class="a">${esc(s.artist)}</div>`}</div>
        <div class="meta">
          ${st.playKey ? `<span class="pill ${st.changed ? 'tr' : 'key'}">${esc(st.playKey)}${st.changed ? ' ↕' : ''}</span>` : ''}
          ${st.capo ? `<span class="pill">Capo ${st.capo}</span>` : ''}
          ${sort === 'crowd' && isCrowd(s) ? '<span class="pill crowd">Crowd pleaser</span>' : ''}
          ${s.memorized ? '<span class="pill mem">✓ Memorized</span>' : ''}
          ${hasSheet ? '' : '<span class="pill nosheet">no sheet</span>'}
        </div></div></li>`;
    });
    ul.innerHTML = html;
    attachSwipes();
  }

  // Swipe a row left to reveal Memorized / Move to Learn / Remove. Tap a row to open it.
  const SW = 246;
  function attachSwipes() {
    $$('#songList .swipe').forEach(li => {
      const row = li.querySelector('.row');
      let x0 = 0, y0 = 0, dx = 0, dragging = false, horizontal = null;
      row.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; dragging = true; horizontal = null; row.style.transition = 'none'; }, { passive: true });
      row.addEventListener('touchmove', e => {
        if (!dragging) return;
        const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
        if (horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) horizontal = Math.abs(mx) > Math.abs(my);
        if (!horizontal) return;
        const open = li.classList.contains('open') ? -SW : 0;
        dx = Math.min(0, Math.max(-SW - 20, open + mx));
        row.style.transform = `translateX(${dx}px)`;
      }, { passive: true });
      row.addEventListener('touchend', () => {
        if (!dragging) return;
        dragging = false; row.style.transition = '';
        if (horizontal) {
          const open = dx < -48;
          $$('#songList .swipe.open').forEach(o => { if (o !== li) { o.classList.remove('open'); o.querySelector('.row').style.transform = ''; } });
          li.classList.toggle('open', open);
          row.style.transform = open ? `translateX(-${SW}px)` : '';
        }
      });
      row.addEventListener('click', () => {
        if (li.classList.contains('open')) { li.classList.remove('open'); row.style.transform = ''; return; }
        openSong(li.dataset.id);
      });
      // Right-click (desktop) also offers remove
      row.addEventListener('contextmenu', e => { e.preventDefault(); li.classList.add('open'); row.style.transform = `translateX(-${SW}px)`; });
    });
    $$('#songList .swipe-del').forEach(b => b.onclick = e => { e.stopPropagation(); removeSong(b.dataset.del); });
    $$('#songList .sw-mem').forEach(b => b.onclick = e => { e.stopPropagation(); toggleMemorized(b.dataset.mem); });
    $$('#songList .sw-learn').forEach(b => b.onclick = e => { e.stopPropagation(); moveToLearn(b.dataset.learn); });
  }

  function toggleMemorized(id) {
    const s = Store.song(id); if (!s) return;
    s.memorized = !s.memorized;
    Store.saveSong(s);
    renderList();
    if (currentId === id) renderSong();
    toast(s.memorized ? `“${s.title}” marked as memorized` : `“${s.title}” is no longer marked memorized`);
  }
  function moveToLearn(id) {
    const s = Store.song(id); if (!s) return;
    s.status = 'learning';
    Store.saveSong(s);
    if (currentId === id) closeSong();
    renderList();
    toast(`Moved “${s.title}” to Learn`, { label: 'Undo', fn: () => { s.status = ''; Store.saveSong(s); renderList(); } }, 6000);
  }
  function moveToMyTabs(id) {
    const s = Store.song(id); if (!s) return;
    s.status = '';
    Store.saveSong(s);
    renderSuggestions(); renderList();
    toast(`“${s.title}” is back in your Songs list`);
  }

  function removeSong(id) {
    const s = Store.removeSong(id);
    if (!s) return;
    if (currentId === id) closeSong();
    renderList();
    toast(`Removed “${s.title}”`, { label: 'Undo', fn: () => { Store.restoreSong(s); renderList(); } }, 6000);
  }

  $('#search').addEventListener('input', renderList);
  $$('#memSeg button').forEach(b => b.onclick = () => { ui.mem = b.dataset.mem; Store.setUi({ mem: ui.mem }); renderList(); $('#listView').scrollTop = 0; });
  $$('#sortSeg button').forEach(b => b.onclick = () => { ui.sort = b.dataset.sort; Store.setUi({ sort: ui.sort }); renderList(); $('#listView').scrollTop = 0; });
  $('#addBtn').onclick = () => openEdit(null);

  // ---------- song view ----------
  let scroll = { on: false, raf: 0, last: 0, acc: 0 };
  let wakeLock = null;

  async function openSong(id) {
    const song = Store.song(id);
    if (!song) return;
    currentId = id;
    $('#songView').classList.remove('hidden');
    history.pushState({ song: id }, '');
    $('#easyBox').classList.add('hidden');
    setMore(!!ui.more);
    renderSong();
    $('#sheetWrap').scrollTop = 0;
    if (await Store.fetchSheetIfNeeded(id)) renderSong();
  }

  function closeSong(fromPop) {
    stopScroll();
    $('#songView').classList.add('hidden');
    currentId = null;
    renderList();
    if (!$('#suggestView').classList.contains('hidden')) renderSuggestions();
    if (!fromPop && history.state && history.state.song) goBack();
  }

  function renderSong() {
    const song = Store.song(currentId);
    if (!song) return;
    const st = songState(song);
    const flats = C.useFlats(st.playKey);
    $('#sTitle').innerHTML = esc(song.title) + (song.memorized ? ' <span class="pill mem" style="vertical-align:middle;font-size:12px">✓ Memorized</span>' : '') + (song.status === 'learning' ? ' <span class="pill" style="vertical-align:middle;font-size:12px">Learning</span>' : '');
    $('#sArtist').textContent = song.artist;
    $('#ugLink').classList.toggle('hidden', !song.ugUrl);
    if (song.ugUrl) $('#ugLink').href = song.ugUrl;

    $('#keyVal').textContent = st.playKey ? 'Key ' + st.playKey : 'Key ?';
    $('#keyBox').classList.toggle('transposed', st.transpose !== 0);
    $('#capoVal').textContent = st.capo ? 'Capo ' + st.capo : 'Capo 0';
    $('#capoBox').classList.toggle('transposed', st.capo !== (song.capo || 0));
    const tuning = song.tuning && !/^standard/i.test(song.tuning) ? ` · Tuning: <b>${esc(song.tuning)}</b>` : '';
    $('#soundsIn').innerHTML = st.baseKey
      ? (st.capo ? `Chord shapes in <b>${esc(st.playKey)}</b> · sounds in <b>${esc(st.soundKey)}</b>` : `Sounds in <b>${esc(st.soundKey)}</b>`) + (song.key ? '' : ' <span class="hint">(key detected from chords)</span>') + tuning
      : tuning;

    // Transposed indicator
    const banner = $('#trBanner');
    if (st.changed) {
      const parts = [];
      if (st.transpose) parts.push(`Transposed ${st.transpose > 0 ? '+' : ''}${st.transpose} from original key ${st.baseKey || '?'}`);
      if (st.capo !== (song.capo || 0)) parts.push(`Capo changed from ${song.capo ? song.capo : 'none'} to ${st.capo || 'none'}`);
      $('#trText').textContent = '↕ ' + parts.join(' · ');
      banner.classList.remove('hidden');
    } else banner.classList.add('hidden');

    // Chord diagrams
    const chords = songChords(song).map(c => C.transposeChord(c, st.transpose, flats));
    const dg = $('#diagrams');
    dg.classList.toggle('hidden', !chords.length);
    dg.innerHTML = chords.map(c => C.diagramSVG(c)).join('');

    // Sheet
    const sheet = Store.getSheet(song.id);
    const el = $('#sheet');
    el.classList.remove('wrap');
    sheetArgs = null;
    if (!sheet) {
      el.innerHTML = `<div class="nosheet-box"><b>No lyrics or chords added yet.</b>
        <p>Copy the sheet from Ultimate Guitar and paste it in. It is saved to your private library and shows up on all your devices.</p>
        <button class="btn" id="addSheetBtn">Paste the sheet</button>
        ${song.ugUrl ? `<a class="btn alt" href="${esc(song.ugUrl)}" target="_blank" rel="noopener">Open on Ultimate Guitar</a>` : ''}
        ${song.chords && song.chords.length ? `<p class="hint" style="margin-top:14px">Chords in this song: <span style="color:var(--red);font-weight:700">${esc(chords.join('  '))}</span></p>` : ''}
      </div>`;
      $('#addSheetBtn').onclick = () => openEdit(song.id, true);
    } else {
      el.innerHTML = renderSheet(sheet, st.transpose, flats);
    }
    fitSheet();
    $('#spdRange').value = st.speed;
    $('#spdLabel').textContent = 'Speed ' + st.speed;
  }

  // Text size and line wrapping.
  // Auto (default): the text shrinks so the longest line fits the screen width.
  // A- / A+: you pick the size. If lines get too long for the screen, they wrap,
  // and a chord line wraps at the same spot as the lyric under it so chords stay lined up.
  const MIN_SIZE = 9, MAX_SIZE = 34, AUTO_MAX = 17;
  let charRatio = 0, sheetArgs = null, shownSize = 15;
  function measure() {
    if (!charRatio) {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font-size:100px;font-family:var(--mono)';
      probe.textContent = 'M'.repeat(20);
      document.body.appendChild(probe);
      charRatio = probe.getBoundingClientRect().width / 2000 || 0.6;
      probe.remove();
    }
    const wrap = $('#sheetWrap'), cs = getComputedStyle(wrap);
    return wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
  }
  function fitSheet() {
    const el = $('#sheet');
    if (!sheetArgs) { el.style.fontSize = (ui.size || 15) + 'px'; $('#fontNote').innerHTML = ''; return; }
    const avail = measure();
    const lines = sheetArgs.text.replace(/\r/g, '').split('\n');
    let longest = 0;
    lines.forEach(l => { const k = C.classifyLine(l); if (k !== 'section') { const n = (k === 'chords' ? C.transposeChordLine(l, sheetArgs.semis, sheetArgs.flats) : l).replace(/\s+$/, '').length; if (n > longest) longest = n; } });
    const fit = longest ? Math.floor((avail / (longest * charRatio)) * 10) / 10 : AUTO_MAX;
    let size = ui.size ? ui.size : Math.max(MIN_SIZE, Math.min(AUTO_MAX, fit));
    size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, size));
    shownSize = size;
    const cols = Math.max(12, Math.floor(avail / (size * charRatio)));
    el.style.fontSize = size + 'px';
    el.innerHTML = renderSheet(sheetArgs.text, sheetArgs.semis, sheetArgs.flats, longest > cols ? cols : 0);
    const note = $('#fontNote');
    if (ui.size) note.innerHTML = `Text size ${Math.round(size)}${longest > cols ? ' · long lines wrap' : ''} · <button class="linkbtn" id="fitReset">Fit to screen</button>`;
    else note.innerHTML = fit < AUTO_MAX ? 'Auto-sized to fit · use A− / A+ to change' : '';
    const r = $('#fitReset'); if (r) r.onclick = e => { e.stopPropagation(); ui.size = null; Store.setUi({ size: null }); fitSheet(); };
  }
  let resizeT;
  const relayout = () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (currentId) fitSheet(); }, 120); };
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);

  // Split a chord line and the lyric under it at the same column.
  function wrapPair(c, l, cols) {
    const out = [];
    while (c.replace(/\s+$/, '').length > cols || l.replace(/\s+$/, '').length > cols) {
      let p = cols;
      for (let i = cols; i >= Math.floor(cols * 0.45); i--) {
        const lyricOk = i >= l.length || l[i] === ' ';
        const chordOk = i >= c.length || c[i] === ' ' || c[i - 1] === ' ';
        if (lyricOk && chordOk) { p = i; break; }
      }
      out.push([c.slice(0, p), l.slice(0, p)]);
      let skip = (l[p] === ' ' && (c[p] === ' ' || p >= c.length)) ? 1 : 0;
      c = c.slice(p + skip); l = l.slice(p + skip);
    }
    out.push([c, l]);
    return out;
  }
  function wrapOne(t, cols, hard) {
    const out = [];
    while (t.replace(/\s+$/, '').length > cols) {
      let p = hard ? cols : t.lastIndexOf(' ', cols);
      if (p < cols * 0.4) p = cols;
      out.push(t.slice(0, p));
      t = t.slice(p).replace(/^ /, '');
    }
    out.push(t);
    return out;
  }

  function renderSheet(text, semis, flats, cols) {
    if (cols === undefined) { sheetArgs = { text, semis, flats }; }
    let tabNote = false;
    const lines = text.replace(/\r/g, '').split('\n');
    const html = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const kind = C.classifyLine(line);
      if (kind === 'blank') { html.push('<div class="ln"> </div>'); continue; }
      if (kind === 'section') { html.push(`<div class="ln sec">${esc(line.trim().replace(/^\[(.*)\]$/, '$1'))}</div>`); continue; }
      if (kind === 'chords') {
        const ch = C.transposeChordLine(line, semis, flats);
        const next = lines[i + 1];
        if (cols && next !== undefined && C.classifyLine(next) === 'lyric') {
          wrapPair(ch, next, cols).forEach(([a, b]) => { html.push(`<div class="ln ch">${esc(a) || ' '}</div><div class="ln">${esc(b) || ' '}</div>`); });
          i++; continue;
        }
        (cols ? wrapOne(ch, cols) : [ch]).forEach(t => html.push(`<div class="ln ch">${esc(t)}</div>`));
        continue;
      }
      if (kind === 'tab') { if (semis) tabNote = true; (cols ? wrapOne(line, cols, true) : [line]).forEach(t => html.push(`<div class="ln tb">${esc(t)}</div>`)); continue; }
      if (kind === 'inline') {
        const t = C.transposeInline(line, semis, flats);
        html.push(`<div class="ln${cols ? ' wr' : ''}">${esc(t).replace(/\[([A-G][^\]\s]{0,10})\]/g, (a, c) => C.isChord(c) ? `<span class="ic">${c}</span>` : a)}</div>`);
        continue;
      }
      (cols ? wrapOne(line, cols) : [line]).forEach(t => html.push(`<div class="ln">${esc(t)}</div>`));
    }
    return (tabNote ? '<div class="hint" style="font-family:var(--sans);margin-bottom:8px">Note: chord names are transposed. Tab lines (fret numbers) are shown as written.</div>' : '') + html.join('');
  }

  // Transpose and capo
  function bump(field, delta) {
    const song = Store.song(currentId);
    const st = songState(song);
    if (field === 'transpose') {
      let t = st.transpose + delta;
      if (t > 11) t -= 12; if (t < -11) t += 12;
      Store.setPrefs(currentId, { transpose: t });
    } else {
      const c = Math.max(0, Math.min(11, st.capo + delta));
      Store.setPrefs(currentId, { capo: c });
    }
    renderSong();
  }
  function setMore(open) {
    $('#moreBox').classList.toggle('hidden', !open);
    $('#moreBtn').textContent = open ? 'Chords ▴' : 'Chords ▾';
    $('#moreBtn').setAttribute('aria-expanded', open);
  }
  $('#moreBtn').onclick = () => { ui.more = $('#moreBox').classList.contains('hidden'); Store.setUi({ more: ui.more }); setMore(ui.more); };
  $('#trUp').onclick = () => bump('transpose', 1);
  $('#trDown').onclick = () => bump('transpose', -1);
  $('#capoUp').onclick = () => bump('capo', 1);
  $('#capoDown').onclick = () => bump('capo', -1);
  $('#trReset').onclick = () => { Store.setPrefs(currentId, { transpose: 0, capo: null }); renderSong(); toast('Back to the original key'); };

  // Easier shapes: same pitch, friendlier chords, using a capo
  $('#easyBtn').onclick = () => {
    const box = $('#easyBox');
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    const song = Store.song(currentId);
    const st = songState(song);
    const chords = songChords(song);
    if (!chords.length) { toast('Add the sheet first so the app knows the chords.'); return; }
    const opts = C.easierShapes(chords, st.transpose, st.capo);
    box.innerHTML = '<div class="hint" style="margin:8px 0 4px">Same sound as now, easier chords. Tap one to use it:</div>' + opts.map((o, i) =>
      `<button class="smallbtn" style="display:block;width:100%;text-align:left;margin:4px 0" data-i="${i}"><b>${o.capo ? 'Capo ' + o.capo : 'No capo'}</b>: <span style="color:var(--red);font-weight:700">${esc([...new Set(o.chords)].slice(0, 8).join(' '))}</span></button>`).join('');
    box.classList.remove('hidden');
    box.querySelectorAll('button').forEach(b => b.onclick = () => {
      const o = opts[+b.dataset.i];
      Store.setPrefs(currentId, { transpose: o.transpose, capo: o.capo });
      box.classList.add('hidden');
      renderSong();
    });
  };

  // Autoscroll
  const pxPerSec = s => 3 + (s - 1) * 1.5;
  function step(ts) {
    if (!scroll.on) return;
    const wrap = $('#sheetWrap');
    const dt = scroll.last ? (ts - scroll.last) / 1000 : 0;
    scroll.last = ts;
    const sp = songState(Store.song(currentId)).speed;
    scroll.acc += pxPerSec(sp) * dt;
    if (scroll.acc >= 1) { const whole = Math.floor(scroll.acc); wrap.scrollTop += whole; scroll.acc -= whole; }
    if (wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 2) { stopScroll(); return; }
    scroll.raf = requestAnimationFrame(step);
  }
  async function startScroll() {
    scroll.on = true; scroll.last = 0; scroll.acc = 0;
    $('#playBtn').textContent = '❚❚';
    $('#songView').classList.add('playing');
    scroll.raf = requestAnimationFrame(step);
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }
  function stopScroll() {
    scroll.on = false; cancelAnimationFrame(scroll.raf);
    $('#playBtn').textContent = '▶';
    $('#songView').classList.remove('playing');
    if (window.__pendingReload) setTimeout(() => location.reload(), 300);
    try { if (wakeLock) wakeLock.release(); } catch (e) {} wakeLock = null;
  }
  $('#playBtn').onclick = () => scroll.on ? stopScroll() : startScroll();
  $('#sheetWrap').addEventListener('click', e => { if (e.target.closest('button,a')) return; scroll.on ? stopScroll() : startScroll(); });
  function setSpeed(v) {
    v = Math.max(1, Math.min(40, v));
    Store.setPrefs(currentId, { speed: v });
    $('#spdRange').value = v; $('#spdLabel').textContent = 'Speed ' + v;
  }
  $('#spdRange').oninput = e => setSpeed(+e.target.value);
  $('#slowBtn').onclick = () => setSpeed(songState(Store.song(currentId)).speed - 1);
  $('#fastBtn').onclick = () => setSpeed(songState(Store.song(currentId)).speed + 1);
  const setSize = d => {
    ui.size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(shownSize) + d));
    Store.setUi({ size: ui.size });
    fitSheet();
  };
  $('#fontUp').onclick = () => setSize(1);
  $('#fontDown').onclick = () => setSize(-1);
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && scroll.on && 'wakeLock' in navigator) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {} }
  });

  $('#backBtn').onclick = () => closeSong();
  $('#editBtn').onclick = () => openEdit(currentId);
  $('#actBtn').onclick = () => {
    const s = Store.song(currentId); if (!s) return;
    const learning = s.status === 'learning';
    $('#actSheet').innerHTML = `<div class="sheet-title">${esc(s.title)}</div>
      <button data-a="mem">${s.memorized ? 'Unmark memorized' : '✓ Mark as memorized'}</button>
      <button data-a="learn">${learning ? 'Move back to My Songs' : 'Move to Learn'}</button>
      <button data-a="edit">Edit song and sheet</button>
      ${s.ugUrl ? `<a data-a="ug" href="${esc(s.ugUrl)}" target="_blank" rel="noopener">Open on Ultimate Guitar</a>` : ''}
      <button data-a="remove" class="danger">Remove from the app</button>
      <button data-a="close" class="cancel">Cancel</button>`;
    $('#actWrap').classList.remove('hidden');
    $$('#actSheet [data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      $('#actWrap').classList.add('hidden');
      if (a === 'mem') toggleMemorized(currentId);
      else if (a === 'learn') { if (learning) { moveToMyTabs(currentId); renderSong(); } else moveToLearn(currentId); }
      else if (a === 'edit') openEdit(currentId);
      else if (a === 'remove') removeSong(currentId);
    });
  };
  $('#actWrap').onclick = e => { if (e.target.id === 'actWrap') $('#actWrap').classList.add('hidden'); };

  // ---------- add / edit ----------
  let editingId = null;
  function openEdit(id, focusSheet) {
    stopScroll();
    editingId = id;
    const s = id ? Store.song(id) : { title: '', artist: '', key: '', capo: 0, tuning: 'Standard (E A D G B E)', crowd: '', ugUrl: '' };
    $('#editHeading').textContent = id ? 'Edit song' : 'Add a song';
    $('#fTitle').value = s.title; $('#fArtist').value = s.artist;
    $('#fKey').value = s.key || '';
    $('#fKey').placeholder = id ? ('Detected: ' + (shapeKey(s) || '?')) : 'e.g. G or Am';
    $('#fCapo').innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i}">${i ? 'Capo ' + i : 'No capo'}</option>`).join('');
    $('#fCapo').value = s.capo || 0;
    $('#fTuning').value = s.tuning || '';
    $('#fCrowd').value = s.crowd || '';
    $('#fUrl').value = s.ugUrl || '';
    $('#fSheet').value = id ? Store.getSheet(id) : '';
    $('#openUgFromEdit').classList.toggle('hidden', !s.ugUrl);
    if (s.ugUrl) $('#openUgFromEdit').href = s.ugUrl;
    $('#editRemove').classList.toggle('hidden', !id);
    $('#editView').classList.remove('hidden');
    history.pushState({ edit: true }, '');
    if (focusSheet) setTimeout(() => $('#fSheet').focus(), 50);
  }
  function closeEdit(fromPop) {
    $('#editView').classList.add('hidden');
    if (!fromPop && history.state && history.state.edit) goBack();
  }
  function cleanPasted(t) {
    return t.replace(/\r/g, '')
      .replace(/\[ch\]([^\[]*)\[\/ch\]/g, '$1')
      .replace(/\[\/?tab\]/g, '')
      .replace(/ /g, ' ')
      .replace(/\t/g, '    ')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd();
  }
  $('#pasteBtn').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { $('#fSheet').value = cleanPasted(t); toast('Pasted'); } else toast('The clipboard is empty.'); }
    catch (e) { toast('Long-press the box below and choose Paste.'); $('#fSheet').focus(); }
  };
  $('#fSheet').addEventListener('paste', () => setTimeout(() => { $('#fSheet').value = cleanPasted($('#fSheet').value); }, 0));
  $('#fUrl').addEventListener('input', () => { const u = $('#fUrl').value.trim(); $('#openUgFromEdit').classList.toggle('hidden', !u); $('#openUgFromEdit').href = u; });
  $('#editCancel').onclick = () => closeEdit();
  $('#editRemove').onclick = () => { const id = editingId; closeEdit(); removeSong(id); };
  $('#editSave').onclick = () => {
    const title = $('#fTitle').value.trim(), artist = $('#fArtist').value.trim();
    if (!title) { toast('Add a song title first.'); return; }
    const base = editingId ? { ...Store.song(editingId) } : { id: 'my' + Date.now().toString(36), source: 'custom', type: 'Chords', pop: 0, chords: [], sheetU: 0 };
    const keyIn = $('#fKey').value.trim();
    const keyNorm = keyIn ? keyIn[0].toUpperCase() + keyIn.slice(1).replace(/min(or)?$/i, 'm').replace(/maj(or)?$/i, '') : '';
    Object.assign(base, {
      title, artist: artist || 'Unknown artist', key: keyNorm, capo: +$('#fCapo').value,
      tuning: $('#fTuning').value.trim() || 'Standard (E A D G B E)', crowd: $('#fCrowd').value, ugUrl: $('#fUrl').value.trim(),
    });
    const sheet = cleanPasted($('#fSheet').value);
    const found = C.chordsInSheet(sheet);
    if (found.length) base.chords = found;
    const oldSheet = editingId ? Store.getSheet(editingId) : '';
    Store.saveSong(base);
    if (sheet !== oldSheet) Store.saveSheet(base.id, sheet);
    const wasNew = !editingId;
    closeEdit();
    if (wasNew) { setTimeout(() => openSong(base.id), 60); }
    else { renderSong(); }
    renderList();
    toast('Saved');
  };

  // ---------- suggestions ----------
  let sugFilter = 'all';
  $$('#sugSeg button').forEach(b => b.onclick = () => { sugFilter = b.dataset.f; $$('#sugSeg button').forEach(x => x.classList.toggle('on', x === b)); renderSuggestions(); });
  const SUG_SHOWN = 12; // how many suggestions are on screen at once
  const sugKey = s => norm(s.artist) + '|' + norm(s.title);
  function renderSuggestions() {
    const have = new Set(Store.songs().map(s => norm(s.artist) + '|' + norm(s.title)));
    const all = (window.SUGGESTIONS || []).filter(s => !have.has(sugKey(s)));
    let pool = all.filter(s => !Store.dismissed(sugKey(s)));
    if (sugFilter === 'group') pool = pool.filter(s => s.group).sort((a, b) => b.pop - a.pop);
    else if (sugFilter === 'easiest') {
      const score = s => s.chords.reduce((a, c) => a + C.chordDifficulty(c), 0) + new Set(s.chords).size * 0.3;
      pool = [...pool].sort((a, b) => score(a) - score(b));
    } else {
      // best-known songs first, with group singalongs given a boost
      pool = [...pool].sort((a, b) => (b.pop + (b.group ? 3000 : 0)) - (a.pop + (a.group ? 3000 : 0)));
    }
    const list = pool.slice(0, SUG_SHOWN);
    const hiddenCount = all.length - all.filter(s => !Store.dismissed(sugKey(s))).length;
    const learning = Store.songs().filter(s => s.status === 'learning').sort((a, b) => sortName(a.title).localeCompare(sortName(b.title)));
    const learnHtml = `<div class="sechead">Learning now${learning.length ? ' (' + learning.length + ')' : ''}</div>` + (learning.length
      ? learning.map(s => `<div class="card learnrow" data-open="${esc(s.id)}"><div class="main"><h3>${esc(s.title)}</h3><div class="by">${esc(s.artist)}</div></div>
          <button class="smallbtn" data-back="${esc(s.id)}">Learned it → My Songs</button></div>`).join('')
      : '<div class="hint" style="margin:0 4px 6px">Nothing here yet. In Songs, swipe a song left and tap <b>Move to Learn</b>, or tap <b>Learn this</b> on a suggestion below.</div>')
      + '<div class="sechead">Suggested for you</div>';
    $('#sugList').innerHTML = learnHtml + list.map((s, i) => `<div class="card sug" data-i="${i}">
      <button class="sug-x" data-x="${i}" aria-label="Not for me">✕</button>
      <h3>${esc(s.title)}</h3><div class="by">${esc(s.artist)}${s.group ? ' <span class="pill crowd">Great for groups</span>' : ''}</div>
      <div class="chordlist">${esc(s.chords.join('  '))}</div>
      <div class="hint">${s.capo ? 'Capo ' + s.capo : 'No capo'} · ${s.chords.length} chords</div>
      <div class="why">${esc(s.why)}</div>
      <div class="acts"><a class="btn alt" href="${esc(s.ugUrl)}" target="_blank" rel="noopener">Open on Ultimate Guitar</a><button class="btn" data-learnadd="${i}">Learn this</button><button class="btn alt" data-add="${i}">Add to My Songs</button><button class="btn alt" data-x="${i}">Not for me</button></div>
    </div>`).join('') + (list.length ? '' : '<div class="empty">No more suggestions in this list. Try another filter, or bring back ones you passed on.</div>')
      + `<div class="hint" style="text-align:center;margin:14px 0">${pool.length > SUG_SHOWN ? (pool.length - SUG_SHOWN) + ' more waiting. Pass on one and the next appears.' : ''}${hiddenCount ? ` <button class="smallbtn" id="sugRestore">Bring back ${hiddenCount} passed</button>` : ''}</div>`;
    $$('#sugList [data-open]').forEach(c => c.onclick = e => { if (e.target.closest('[data-back]')) return; openSong(c.dataset.open); });
    $$('#sugList [data-back]').forEach(b => b.onclick = e => { e.stopPropagation(); moveToMyTabs(b.dataset.back); });
    $$('#sugList [data-add], #sugList [data-learnadd]').forEach(b => b.onclick = () => {
      const learnIt = 'learnadd' in b.dataset;
      const s = list[+(learnIt ? b.dataset.learnadd : b.dataset.add)];
      const m = /-(\d+)$/.exec(s.ugUrl);
      const song = { id: m ? 'ug' + m[1] : 'my' + Date.now().toString(36), title: s.title, artist: s.artist, type: 'Chords', ugUrl: s.ugUrl, key: '', ugKey: '', capo: s.capo, tuning: 'Standard (E A D G B E)', chords: s.chords, pop: s.pop, source: 'ug', crowd: s.group ? 'yes' : '', sheetU: 0, status: learnIt ? 'learning' : '' };
      Store.saveSong(song);
      renderSuggestions(); renderList();
      toast(learnIt ? `“${s.title}” added to Learning now` : `Added “${s.title}” to your Songs`, { label: 'Open', fn: () => { openSong(song.id); } });
    });
    $$('#sugList [data-x]').forEach(b => b.onclick = () => {
      const s = list[+b.dataset.x];
      const card = b.closest('.card');
      card.classList.add('leaving');
      setTimeout(() => {
        Store.dismiss(sugKey(s));
        renderSuggestions();
        toast(`Passed on “${s.title}”`, { label: 'Undo', fn: () => { Store.undismiss(sugKey(s)); renderSuggestions(); } });
      }, 180);
    });
    const r = $('#sugRestore');
    if (r) r.onclick = () => { Store.dismissedKeys().forEach(k => Store.undismiss(k)); renderSuggestions(); toast('Brought back the songs you passed on'); };
  }

  // ---------- settings ----------
  function renderSettings() {
    const c = Store.config();
    $('#cfgOwner').value = c.owner || ''; $('#cfgRepo').value = c.repo || 'my-tabs-data'; $('#cfgToken').value = c.token || '';
    $('#dgChk').checked = !!ui.more;
    showStatus(Store.status());
  }
  function showStatus(st) {
    $('#syncStatus').textContent = st.msg;
    const dot = $('#syncDot');
    dot.className = 'syncdot ' + ({ ok: 'ok', busy: 'busy', err: 'err' }[st.state] || '');
    dot.title = st.msg;
  }
  Store.onChange(st => { showStatus(st); if (st.state === 'ok') { renderList(); if (currentId && Store.song(currentId)) renderSong(); } });
  $('#cfgSave').onclick = async () => {
    const owner = $('#cfgOwner').value.trim(), repo = $('#cfgRepo').value.trim() || 'my-tabs-data', token = $('#cfgToken').value.trim();
    $('#cfgRepo').value = repo;
    const missing = [!owner && 'GitHub username', !token && 'access token'].filter(Boolean);
    if (missing.length) { showStatus({ state: 'err', msg: 'Please fill in: ' + missing.join(' and ') + '.' }); return; }
    Store.setConfig({ owner, repo, token });
    showStatus({ state: 'busy', msg: 'Connecting…' });
    await Store.sync();
  };
  $('#syncNow').onclick = () => Store.sync();
  $('#dgChk').onchange = e => { ui.more = e.target.checked; Store.setUi({ more: ui.more }); };
  $('#exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(Store.exportAll(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'my-tabs-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  };
  $('#importFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { Store.importAll(JSON.parse(await f.text())); renderList(); toast('Backup restored'); } catch (err) { toast(err.message); }
    e.target.value = '';
  };
  $('#restoreRemoved').onclick = () => {
    const removed = Store.songs ? Store.removedSeedSongs() : [];
    const box = $('#removedList');
    box.innerHTML = removed.length ? removed.map((s, i) => `<div class="row" style="padding:8px 0"><div class="main"><div class="t">${esc(s.title)}</div>${sort === 'artist' ? '' : `<div class="a">${esc(s.artist)}</div>`}</div><button class="smallbtn" data-r="${i}">Restore</button></div>`).join('') : '<div class="hint" style="margin-top:8px">No removed songs from your Ultimate Guitar list.</div>';
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { Store.restoreSong(removed[+b.dataset.r]); renderList(); $('#restoreRemoved').click(); toast('Restored'); });
  };

  // ---------- theme (Vintage songbook / Stage mode) ----------
  function applyTheme() {
    const dark = ui.theme === 'dark';
    document.documentElement.toggleAttribute('data-theme', false);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
    const m = document.getElementById('themeColor'); if (m) m.content = dark ? '#1D1611' : '#FBF6EA';
    $('#themeBtn').textContent = dark ? '☀' : '☾';
    $('#themeBtn').title = dark ? 'Switch to light' : 'Stage mode (dark)';
    const c = $('#stageChk'); if (c) c.checked = dark;
  }
  function setTheme(t) { ui.theme = t; Store.setUi({ theme: t }); applyTheme(); }
  $('#themeBtn').onclick = () => setTheme(ui.theme === 'dark' ? 'light' : 'dark');
  $('#stageChk').onchange = e => setTheme(e.target.checked ? 'dark' : 'light');
  applyTheme();
  // Re-measure the sheet once the songbook fonts arrive
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { charRatio = 0; if (currentId) fitSheet(); });

  // ---------- updates ----------
  $('#appVersion').textContent = window.APP_VERSION || '';
  $('#checkUpdate').onclick = async () => {
    const b = $('#checkUpdate'); b.textContent = 'Checking…';
    try {
      const r = await fetch('index.html', { cache: 'no-store' });
      const html = await r.text();
      const m = html.match(/APP_VERSION = '([^']+)'/);
      if (m && m[1] !== window.APP_VERSION) { b.textContent = 'Updating…'; if (window.__swReg) await window.__swReg.update().catch(() => {}); setTimeout(() => location.reload(), 600); return; }
      b.textContent = 'You have the latest version';
    } catch (e) { b.textContent = 'Could not check (offline?)'; }
    setTimeout(() => { b.textContent = 'Check for updates now'; }, 3000);
  };

  // ---------- start ----------
  Store.init();
  renderList();
  showStatus(Store.status());
  window.__app = { openSong, renderList, toast };
})();
