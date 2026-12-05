// chords.js: chord parsing, transposing, key detection and chord diagram shapes.
(function () {
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];

  // A chord token: root, suffix, optional bass note.
  const CHORD_RE = /^([A-G](?:#|b)?)((?:maj|min|dim|aug|sus|add|m|M|\+|°|ø|[0-9]|#|b|\(|\)|-|\/(?=[0-9]))*)(?:\/([A-G](?:#|b)?))?$/;
  const FILLER_RE = /^(\||\|\||x\d+|\d+x|\(x\d+\)|n\.?c\.?|\(|\)|-+|\.+|%|\*+|\/+|repeat|riff)$/i;

  function noteIndex(n) {
    let i = SHARP.indexOf(n);
    if (i < 0) i = FLAT.indexOf(n);
    if (i < 0) {
      const alt = { 'E#': 'F', 'B#': 'C', 'Fb': 'E', 'Cb': 'B' }[n];
      if (alt) i = SHARP.indexOf(alt);
    }
    return i;
  }

  function parseChord(tok) {
    const m = CHORD_RE.exec(tok);
    if (!m) return null;
    return { root: m[1], suffix: m[2] || '', bass: m[3] || '' };
  }

  function isChord(tok) { return !!parseChord(tok); }

  function useFlats(key) {
    if (!key) return false;
    return FLAT_KEYS.includes(key) || /^[A-G]b/.test(key);
  }

  function shiftNote(n, semis, flats) {
    const i = noteIndex(n);
    if (i < 0) return n;
    const j = ((i + semis) % 12 + 12) % 12;
    return (flats ? FLAT : SHARP)[j];
  }

  function transposeChord(tok, semis, flats) {
    if (!semis) return tok;
    const c = parseChord(tok);
    if (!c) return tok;
    return shiftNote(c.root, semis, flats) + c.suffix + (c.bass ? '/' + shiftNote(c.bass, semis, flats) : '');
  }

  function transposeKey(key, semis) {
    if (!key) return key;
    const m = /^([A-G](?:#|b)?)(m?)$/.exec(key.trim());
    if (!m) return key;
    const minor = m[2];
    // pick spelling that reads naturally for the new key
    const sharpName = shiftNote(m[1], semis, false) + minor;
    const flatName = shiftNote(m[1], semis, true) + minor;
    if (sharpName === flatName) return sharpName;
    const preferFlat = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'];
    if (preferFlat.includes(flatName)) return flatName;
    if (['F#', 'C#m', 'F#m', 'G#m', 'D#m'].includes(sharpName)) return sharpName;
    return minor ? sharpName : flatName;
  }

  // Classify a line of a pasted sheet.
  function classifyLine(line) {
    const t = line.trim();
    if (!t) return 'blank';
    if (/^\[[^\]]+\]$/.test(t) && !isChord(t.slice(1, -1))) return 'section';
    if (/^(intro|verse|chorus|pre-chorus|bridge|outro|solo|interlude|instrumental|refrain|hook|ending|break|coda|tag)\b[^a-z]*\d*\s*:?\s*$/i.test(t)) return 'section';
    // tablature: string lines like e|--0--2--| or |-----3---|
    if (/^[A-Ga-g][#b]?\s*[|:]/.test(t) || /^\|[-\d]/.test(t)) {
      const dashes = (t.match(/-/g) || []).length;
      if (dashes >= 4 && /^[A-Ga-g#b|:\-0-9hpbrsx\/\\~().*^<>\s=]+$/.test(t)) return 'tab';
    }
    const toks = t.split(/\s+/);
    let chords = 0, other = 0;
    for (const k of toks) {
      if (isChord(k)) chords++;
      else if (FILLER_RE.test(k)) continue;
      else other++;
    }
    if (chords > 0 && other === 0) return 'chords';
    if (chords > 0 && other <= 1 && chords >= 3) return 'chords';
    if (/\[[A-G][^\]\s]{0,10}\]/.test(t)) return 'inline';
    return 'lyric';
  }

  // Transpose a chord line while keeping chords above the right words.
  function transposeChordLine(line, semis, flats) {
    if (!semis) return line;
    let out = '';
    let carry = 0; // extra characters we need to absorb from the following spaces
    const re = /(\S+)|(\s+)/g;
    let m;
    while ((m = re.exec(line))) {
      if (m[1]) {
        const nt = isChord(m[1]) ? transposeChord(m[1], semis, flats) : m[1];
        carry += nt.length - m[1].length;
        out += nt;
      } else {
        let sp = m[2].length;
        if (carry > 0) {
          const take = Math.min(carry, sp - 1);
          sp -= take; carry -= take;
        } else if (carry < 0) {
          sp += -carry; carry = 0;
        }
        out += ' '.repeat(Math.max(sp, 1));
      }
    }
    return out;
  }

  function transposeInline(line, semis, flats) {
    return line.replace(/\[([A-G][^\]\s]{0,10})\]/g, (all, c) => isChord(c) ? '[' + transposeChord(c, semis, flats) + ']' : all);
  }

  // Pull the unique chords out of a sheet, in order of first appearance.
  function chordsInSheet(text) {
    const seen = [];
    for (const line of (text || '').split('\n')) {
      const kind = classifyLine(line);
      let toks = [];
      if (kind === 'chords') toks = line.trim().split(/\s+/).filter(isChord);
      else if (kind === 'inline') toks = [...line.matchAll(/\[([A-G][^\]\s]{0,10})\]/g)].map(x => x[1]).filter(isChord);
      for (const k of toks) if (!seen.includes(k)) seen.push(k);
    }
    return seen;
  }

  // Estimate a key from a list of chords (used when Ultimate Guitar gave none).
  function guessKey(chords) {
    if (!chords || !chords.length) return '';
    const parsed = chords.map(parseChord).filter(Boolean);
    if (!parsed.length) return '';
    const majorQual = [0, 1, 1, 0, 0, 1, 2]; // 0 major, 1 minor, 2 dim
    const steps = [0, 2, 4, 5, 7, 9, 11];
    let best = null;
    for (let tonic = 0; tonic < 12; tonic++) {
      let score = 0;
      parsed.forEach((c, i) => {
        const r = noteIndex(c.root);
        const minor = /^m(?!aj)/.test(c.suffix) || /^min/.test(c.suffix);
        const deg = steps.indexOf(((r - tonic) % 12 + 12) % 12);
        if (deg >= 0) {
          const q = majorQual[deg];
          if ((q === 1) === minor || q === 2) score += 2;
          else if (deg === 4 && !minor) score += 1.5; // dominant 7 style
          else score += 0.5;
        } else score -= 1;
        if (i === 0 && r === tonic && !minor) score += 2;
        if (i === parsed.length - 1 && r === tonic) score += 0.5;
      });
      if (!best || score > best.score) best = { tonic, score };
    }
    // relative minor check: first chord minor and on vi
    const first = parsed[0];
    const firstMinor = /^m(?!aj)/.test(first.suffix);
    const vi = (best.tonic + 9) % 12;
    if (firstMinor && noteIndex(first.root) === vi) {
      return (useFlats(SHARP[best.tonic]) ? FLAT : SHARP)[vi] + 'm';
    }
    const name = SHARP[best.tonic];
    return ['A#', 'D#', 'G#', 'C#'].includes(name) ? FLAT[best.tonic] : name;
  }

  // ---------- Chord diagrams ----------
  // Frets listed low E to high e. -1 = muted, 0 = open.
  const OPEN = {
    'C': [-1, 3, 2, 0, 1, 0], 'Cmaj7': [-1, 3, 2, 0, 0, 0], 'C7': [-1, 3, 2, 3, 1, 0], 'Cadd9': [-1, 3, 2, 0, 3, 0],
    'Csus2': [-1, 3, 0, 0, 1, 3], 'Csus4': [-1, 3, 3, 0, 1, 1], 'C/G': [3, 3, 2, 0, 1, 0], 'C/B': [-1, 2, 2, 0, 1, 0], 'C6': [-1, 3, 2, 2, 1, 0],
    'D': [-1, -1, 0, 2, 3, 2], 'Dm': [-1, -1, 0, 2, 3, 1], 'D7': [-1, -1, 0, 2, 1, 2], 'Dmaj7': [-1, -1, 0, 2, 2, 2],
    'Dm7': [-1, -1, 0, 2, 1, 1], 'Dsus2': [-1, -1, 0, 2, 3, 0], 'Dsus4': [-1, -1, 0, 2, 3, 3], 'D/F#': [2, 0, 0, 2, 3, 2], 'D/A': [-1, 0, 0, 2, 3, 2], 'D6': [-1, -1, 0, 2, 0, 2],
    'E': [0, 2, 2, 1, 0, 0], 'Em': [0, 2, 2, 0, 0, 0], 'E7': [0, 2, 0, 1, 0, 0], 'Em7': [0, 2, 0, 0, 0, 0],
    'Emaj7': [0, 2, 1, 1, 0, 0], 'Esus4': [0, 2, 2, 2, 0, 0], 'Em/D': [-1, -1, 0, 0, 0, 0], 'Esus2': [0, 2, 4, 4, 0, 0],
    'F': [1, 3, 3, 2, 1, 1], 'Fmaj7': [-1, -1, 3, 2, 1, 0], 'F/C': [-1, 3, 3, 2, 1, 1], 'Fadd9': [-1, -1, 3, 2, 1, 3],
    'G': [3, 2, 0, 0, 0, 3], 'G7': [3, 2, 0, 0, 0, 1], 'Gmaj7': [3, 2, 0, 0, 0, 2], 'G/B': [-1, 2, 0, 0, 0, 3],
    'G/F#': [2, 2, 0, 0, 0, 3], 'Gsus4': [3, 3, 0, 0, 1, 3], 'G6': [3, 2, 0, 0, 0, 0], 'Gadd9': [3, 0, 0, 2, 0, 3], 'G/D': [-1, -1, 0, 0, 0, 3],
    'A': [-1, 0, 2, 2, 2, 0], 'Am': [-1, 0, 2, 2, 1, 0], 'A7': [-1, 0, 2, 0, 2, 0], 'Am7': [-1, 0, 2, 0, 1, 0],
    'Amaj7': [-1, 0, 2, 1, 2, 0], 'Asus2': [-1, 0, 2, 2, 0, 0], 'Asus4': [-1, 0, 2, 2, 3, 0], 'Am/G': [3, 0, 2, 2, 1, 0], 'Am7/G': [3, 0, 2, 0, 1, 0],
    'A/C#': [-1, 4, 2, 2, 2, 0], 'Am/C': [-1, 3, 2, 2, 1, 0], 'A6': [-1, 0, 2, 2, 2, 2], 'A7sus4': [-1, 0, 2, 0, 3, 0],
    'B7': [-1, 2, 1, 2, 0, 2], 'Bm7': [-1, 2, 0, 2, 0, 2], 'Bm': [-1, 2, 4, 4, 3, 2], 'B': [-1, 2, 4, 4, 4, 2],
  };
  // Movable barre shapes, relative to the barre fret.
  const E_SHAPE = { '': [0, 2, 2, 1, 0, 0], 'm': [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], 'm7': [0, 2, 0, 0, 0, 0], 'maj7': [0, -1, 1, 1, 0, -1], 'sus4': [0, 2, 2, 2, 0, 0] };
  const A_SHAPE = { '': [-1, 0, 2, 2, 2, 0], 'm': [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], 'm7': [-1, 0, 2, 0, 1, 0], 'maj7': [-1, 0, 2, 1, 2, 0], 'sus4': [-1, 0, 2, 2, 3, 0], 'sus2': [-1, 0, 2, 2, 0, 0], 'add9': [-1, 0, 2, 4, 2, 0] };

  function normSuffix(s) {
    if (!s) return '';
    if (s === 'min') return 'm';
    if (s === 'M7' || s === 'maj') return s === 'maj' ? '' : 'maj7';
    if (s === 'sus') return 'sus4';
    if (s === 'min7') return 'm7';
    return s;
  }

  function enharmonics(root) {
    const i = noteIndex(root);
    return [...new Set([root, SHARP[i], FLAT[i]])];
  }

  // Returns {frets, base, label, approx}
  function chordShape(tok) {
    const c = parseChord(tok);
    if (!c) return null;
    const suf = normSuffix(c.suffix);
    for (const r of enharmonics(c.root)) {
      const name = r + suf + (c.bass ? '/' + c.bass : '');
      if (OPEN[name]) return { frets: OPEN[name], label: tok };
      if (c.bass) {
        for (const b of enharmonics(c.bass)) if (OPEN[r + suf + '/' + b]) return { frets: OPEN[r + suf + '/' + b], label: tok };
      }
    }
    // Drop the bass note and try again with the plain chord
    for (const r of enharmonics(c.root)) {
      if (OPEN[r + suf]) return { frets: OPEN[r + suf], label: tok, approx: !!c.bass };
    }
    const ri = noteIndex(c.root);
    let s = suf;
    let approx = !!c.bass;
    if (!(s in E_SHAPE) && !(s in A_SHAPE)) {
      approx = true;
      s = /^m(?!aj)/.test(suf) ? (/7/.test(suf) ? 'm7' : 'm') : (/7/.test(suf) ? '7' : '');
      for (const r of enharmonics(c.root)) if (OPEN[r + s]) return { frets: OPEN[r + s], label: tok, approx };
    }
    const eFret = ((ri - 4) % 12 + 12) % 12 || 12;
    const aFret = ((ri - 9) % 12 + 12) % 12 || 12;
    const opts = [];
    if (s in E_SHAPE) opts.push({ f: eFret, shape: E_SHAPE[s] });
    if (s in A_SHAPE) opts.push({ f: aFret, shape: A_SHAPE[s] });
    opts.sort((a, b) => a.f - b.f);
    const o = opts[0];
    return { frets: o.shape.map(x => x < 0 ? -1 : x + o.f), label: tok, approx };
  }

  function diagramSVG(tok) {
    const sh = chordShape(tok);
    if (!sh) return '';
    const fr = sh.frets;
    const played = fr.filter(x => x > 0);
    const max = played.length ? Math.max(...played) : 0;
    const min = played.length ? Math.min(...played) : 0;
    const base = max > 4 ? min : 1;
    const W = 70, H = 88, x0 = 12, y0 = 22, sx = 9.5, sy = 13;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${tok} chord diagram">`;
    s += `<text x="${W / 2}" y="11" text-anchor="middle" class="dg-name">${escapeXml(tok)}${sh.approx ? '*' : ''}</text>`;
    for (let i = 0; i < 6; i++) s += `<line x1="${x0 + i * sx}" y1="${y0}" x2="${x0 + i * sx}" y2="${y0 + 4 * sy}" class="dg-line"/>`;
    for (let j = 0; j <= 4; j++) s += `<line x1="${x0}" y1="${y0 + j * sy}" x2="${x0 + 5 * sx}" y2="${y0 + j * sy}" class="${j === 0 && base === 1 ? 'dg-nut' : 'dg-line'}"/>`;
    if (base > 1) s += `<text x="${x0 - 3}" y="${y0 + sy * 0.75}" text-anchor="end" class="dg-base">${base}</text>`;
    // barre detection: same fret on lowest played string through high e
    const barreFret = base > 1 || fr[0] === 1 ? Math.min(...played) : 0;
    if (barreFret && fr.filter(x => x === barreFret).length >= 3) {
      const first = fr.indexOf(barreFret), last = fr.lastIndexOf(barreFret);
      const y = y0 + (barreFret - base + 0.5) * sy;
      s += `<line x1="${x0 + first * sx}" y1="${y}" x2="${x0 + last * sx}" y2="${y}" class="dg-barre"/>`;
    }
    fr.forEach((f, i) => {
      const x = x0 + i * sx;
      if (f < 0) s += `<text x="${x}" y="${y0 - 4}" text-anchor="middle" class="dg-x">×</text>`;
      else if (f === 0) s += `<circle cx="${x}" cy="${y0 - 7}" r="2.6" class="dg-open"/>`;
      else s += `<circle cx="${x}" cy="${y0 + (f - base + 0.5) * sy}" r="3.6" class="dg-dot"/>`;
    });
    s += '</svg>';
    return s;
  }

  // How easy a chord is for a beginner: lower is easier.
  const EASY = ['G', 'C', 'D', 'Em', 'Am', 'E', 'A', 'Dm', 'G7', 'C7', 'D7', 'E7', 'A7', 'Em7', 'Am7', 'Cadd9', 'Dsus2', 'Dsus4', 'Asus2', 'Asus4', 'Esus4', 'Gmaj7', 'Cmaj7', 'Fmaj7', 'Dmaj7', 'Amaj7', 'Emaj7', 'B7', 'D/F#', 'G/B', 'Dm7', 'C/G', 'Am/G', 'Am7/G', 'G6', 'D6', 'A6', 'Bm7', 'Gsus4', 'Csus4', 'Gadd9'];
  function chordDifficulty(tok) {
    const c = parseChord(tok);
    if (!c) return 3;
    if (EASY.includes(tok)) return 0;
    const plain = c.root + normSuffix(c.suffix);
    if (EASY.includes(plain)) return 0.5;
    if (['F', 'Bm', 'B', 'F#m', 'Bb', 'Fm'].includes(plain)) return 2;
    return 3;
  }

  // For a song, find capo + chord-shape combinations that keep the same sounding pitch but use easier chords.
  function easierShapes(chords, currentTranspose, currentCapo) {
    if (!chords || !chords.length) return [];
    const results = [];
    // sounding offset = transpose + capo. Keep that constant.
    const sounding = currentTranspose + currentCapo;
    for (let capo = 0; capo <= 7; capo++) {
      const t = sounding - capo;
      const tt = ((t % 12) + 12) % 12;
      const semis = tt > 6 ? tt - 12 : tt;
      let shaped = chords.map(c => transposeChord(c, semis, false));
      const k = guessKey(shaped);
      if (useFlats(k)) shaped = chords.map(c => transposeChord(c, semis, true));
      const score = shaped.reduce((a, c) => a + chordDifficulty(c), 0) + capo * 0.15;
      results.push({ capo, transpose: semis, chords: shaped, score });
    }
    results.sort((a, b) => a.score - b.score);
    return results.slice(0, 3);
  }

  function escapeXml(s) { return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }

  window.Chords = {
    parseChord, isChord, transposeChord, transposeKey, transposeChordLine, transposeInline,
    classifyLine, chordsInSheet, guessKey, diagramSVG, chordShape, useFlats, easierShapes, chordDifficulty, noteIndex,
  };
})();
