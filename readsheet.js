/* DropNote – reading a PDF of printed music.
   A PDF made by a music program holds every symbol as a character of a music font, and every line as a line. This finds the staves,
   clefs, key signatures and note heads, and works out the letter of each note. A scan is only a picture, so nothing is found in it.
   No drawing in here, so it can be tested on its own. ops = the page's drawing instructions, as pdf.js gives them. */

const MUSIC_SYMBOLS = {
  /* SMuFL, the standard of MuseScore 3 and 4, Dorico and newer fonts */
  smufl: { E0A0: "double", E0A2: "whole", E0A3: "half", E0A4: "black", E050: "G", E051: "G", E052: "G", E053: "G", E054: "G", E07A: "G", E062: "F", E063: "F", E064: "F", E065: "F", E066: "F", E07C: "F", E05C: "C", E07B: "C",
    E260: "flat", E261: "natural", E262: "sharp", E263: "sharp2", E264: "flat2" },
  /* the older font of MuseScore 1 and 2 */
  mscore: { E12A: "double", E12B: "whole", E12C: "half", E12D: "black", E19E: "G", E19F: "G", E1D6: "G", E1D7: "G", E1D8: "G", E1D9: "G", E19C: "F", E19D: "F", E1DA: "F", E1DB: "F", E1DC: "F", E1DD: "F", E19A: "C", E19B: "C",
    E10E: "sharp", E113: "natural", E114: "flat", E11C: "sharp2", E11A: "flat2" },
  /* Finale, Sibelius and others: fonts laid out like Sonata */
  sonata: { "œ": "black", "Ï": "black", "˙": "half", "ú": "half", w: "whole", "&": "G", "?": "F", B: "C", "#": "sharp", b: "flat", n: "natural" },
  /* LilyPond does not say which character is which, but every symbol has its own width: [least, most, symbol] */
  lilypond: [[166, 166, "natural"], [199, 200, "flat"], [249, 250, "sharp2"], [274, 275, "sharp"], [322, 326, "black"], [343, 347, "half"], [362, 362, "flat2"], [462, 497, "whole"], [513, 513, "G"], [536, 536, "F"], [545, 562, "C"], [641, 641, "G"], [670, 670, "F"], [676, 692, "C"]]
};
function symbolOf(font, glyph) {
  const code = (glyph.unicode || "").codePointAt(0) || 0, hex = code.toString(16).toUpperCase();
  if (/feta-(din|braces|nummer)/i.test(font)) return "";
  if (/emmentaler|feta/i.test(font)) { const old = /feta/i.test(font);      // the old font has its note heads where the new one has numbers and letters
    if (code >= 0x2B && code <= 0x7A && !old) return ""; if (old && Math.round(glyph.width) === 330) return "black"; const w = Math.round(glyph.width); return (MUSIC_SYMBOLS.lilypond.find(([a, b]) => w >= a && w <= b) || [])[2] || ""; }
  if (/mscore/i.test(font) && !/text/i.test(font) && code >= 0xE100 && code < 0xE200) return MUSIC_SYMBOLS.mscore[hex] || "";
  if (code >= 0xE000 && code < 0xF000) return MUSIC_SYMBOLS.smufl[hex] || "";
  if (/maestro|sonata|petrucci|opus|engraver|inkpen|helsinki|kousaku|broadway|jazz|chaconne|toccata|november/i.test(font) && !/text|chord|special|percussion|figured/i.test(font))
    return MUSIC_SYMBOLS.sonata[code >= 0xF000 && code < 0xF100 ? String.fromCharCode(code - 0xF000) : glyph.unicode] || "";
  return "";
}

/* Walks through the drawing instructions and keeps the music symbols, the straight lines and the curves, all in page points (y goes up).
   every = every letter, symbol and path with the number of its instruction (op); shiftsheet.js moves them. */
function collectShapes(ops, OPS, fontName, scale = 1) {         // scale: some programs draw the page many times as large; this brings it back to points
  const times = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const every = []; let op = 0;
  const symbols = [], flat = [], upright = [], curves = [], stack = [];
  let s = { ctm: [scale, 0, 0, scale, 0, 0], font: "", size: 0, leading: 0, chars: 0, words: 0, wide: 1, rise: 0 }, tm = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lineX = 0, lineY = 0;
  const line = (x0, y0, x1, y1) => { const w = x1 - x0, h = y1 - y0; if (h < 1.3 && w > h * 3 && w > 2) flat.push({ x0, x1, y: (y0 + y1) / 2 }); else if (w < 2.6 && h > w * 3 && h > 4) upright.push({ x: (x0 + x1) / 2, y0, y1 }); };
  function path(data) {
    let shape = [], curved = false; const parts = [];
    const close = () => {
      if (shape.length > 1) {
        const xs = shape.map(p => p[0]), ys = shape.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        parts.push({ x0, x1, y0, y1, curved });
        if (curved) curves.push({ x0, x1, left: shape[xs.indexOf(x0)][1], right: shape[xs.lastIndexOf(x1)][1] }); else line(x0, y0, x1, y1);
      }
      shape = []; curved = false;
    };
    for (let i = 0; i < data.length;) {
      const kind = data[i++], n = [1, 1, 3, 2, 0][kind] ?? 0;
      if (kind === 0) close();
      if (kind === 2 || kind === 3) curved = true;
      for (let k = 0; k < n; k++, i += 2) if (k === n - 1 || kind < 2) shape.push(at(s.ctm, data[i], data[i + 1]));
      if (kind === 4 && shape.length) shape.push(shape[0]);
    }
    close();
    if (parts.length) every.push({ op, parts, curved: parts.some(q => q.curved), x0: Math.min(...parts.map(q => q.x0)), x1: Math.max(...parts.map(q => q.x1)), y0: Math.min(...parts.map(q => q.y0)), y1: Math.max(...parts.map(q => q.y1)) });
  }
  ops.fnArray.forEach((fn, i) => {
    op = i;
    const a = ops.argsArray[i];
    switch (fn) {
      case OPS.save: stack.push({ ...s }); break;
      case OPS.restore: if (stack.length) s = stack.pop(); break;
      case OPS.transform: s.ctm = times(s.ctm, a); break;
      case OPS.paintFormXObjectBegin: stack.push({ ...s }); if (a[0]) s.ctm = times(s.ctm, a[0]); break;
      case OPS.paintFormXObjectEnd: if (stack.length) s = stack.pop(); break;
      case OPS.beginText: tm = [1, 0, 0, 1, 0, 0]; x = y = lineX = lineY = 0; break;
      case OPS.setFont: s.font = fontName(a[0]); s.size = a[1]; break;
      case OPS.setTextMatrix: tm = a.length === 6 ? a : a[0]; x = y = lineX = lineY = 0; break;
      case OPS.moveText: x = lineX += a[0]; y = lineY += a[1]; break;
      case OPS.setLeading: s.leading = -a[0]; break;
      case OPS.setLeadingMoveText: s.leading = a[1]; x = lineX += a[0]; y = lineY += a[1]; break;
      case OPS.nextLine: x = lineX; y = lineY += s.leading; break;
      case OPS.setCharSpacing: s.chars = a[0]; break;
      case OPS.setWordSpacing: s.words = a[0]; break;
      case OPS.setHScale: s.wide = a[0] / 100; break;
      case OPS.setTextRise: s.rise = a[0]; break;
      case OPS.showText: case OPS.showSpacedText: case OPS.nextLineShowText:
        for (const g of a[0]) {
          if (typeof g === "number") { x -= g * s.size / 1000 * s.wide; continue; }
          if (!g) continue;
          const kind = symbolOf(s.font, g), wide = g.width * s.size / 1000;
          const m = times(s.ctm, tm), [px, py] = at(m, x, y + s.rise), [qx] = at(m, x + wide * s.wide, y + s.rise), sign = { kind, x: px, y: py, w: Math.abs(qx - px), size: Math.abs(s.size * m[3]) };
          every.push({ ...sign, op, glyph: true, font: s.font, text: g.unicode || "" });
          if (kind) symbols.push(sign);
          x += (wide + s.chars + (g.isSpace ? s.words : 0)) * s.wide;
        }
        break;
      case OPS.constructPath: { const data = a[1]?.[0]; if (data?.length) path(data); break; }
    }
  });
  const once = [];                                             // some programs draw everything twice, in the same place
  for (const p of symbols) if (!once.some(q => q.kind === p.kind && Math.abs(q.x - p.x) < 0.2 && Math.abs(q.y - p.y) < 0.2)) once.push(p);
  return { symbols: once, flat, upright, curves, every };
}

/* Five long lines at equal distances are a staff. */
function findStaves(flat) {
  const rows = [];
  for (const l of flat.filter(l => l.x1 - l.x0 > 25).sort((a, b) => a.y - b.y)) {
    const row = rows.findLast(r => l.y - r.y < 0.4);
    if (row) { row.x0 = Math.min(row.x0, l.x0); row.x1 = Math.max(row.x1, l.x1); } else rows.push({ ...l });
  }
  const long = rows.filter(r => r.x1 - r.x0 > 60), staves = [];
  for (let i = 0; i + 4 < long.length;) {
    const five = long.slice(i, i + 5), gap = (five[4].y - five[0].y) / 4;
    const even = gap > 2 && gap < 16 && five.every((l, k) => Math.abs(l.y - five[0].y - k * gap) < gap * 0.12 && Math.abs(l.x0 - five[0].x0) < gap * 3);
    if (even) { staves.push({ bottom: five[0].y, gap, x0: five[0].x0, x1: Math.max(...five.map(l => l.x1)) }); i += 5; } else i++;
  }
  return staves.reverse();                                     // from the top of the page down
}

/* pages = the shapes of each page. Gives for every note head { page, x, y, w, gap, kind, pitch, sign, key, tied, staff, system }.
   key = the key signature it stands under.    pitch and sign as in music.js. before = what the page before left behind. */
function readNotes({ symbols, flat, upright, curves }, before = {}) {
  const staves = findStaves(flat), heads = symbols.filter(s => ["black", "half", "whole", "double"].includes(s.kind)), out = [];
  if (!staves.length || !heads.length) return { notes: [], staves: staves.length, carry: before, signatures: [], clefs: [], lines: staves };
  /* staves that share an upright line belong to one system */
  let system = 0;
  staves.forEach((s, i) => {
    const up = staves[i - 1];
    if (up && !upright.some(l => l.y0 < s.bottom + 2 * s.gap && l.y1 > up.bottom + 2 * up.gap && l.x > s.x0 - 3 * s.gap)) system++;
    s.system = system; s.part = up && up.system === system ? up.part + 1 : 0; s.items = [];
  });
  const stepOn = (s, y) => (y - s.bottom) / (s.gap / 2), distance = (s, y) => Math.max(s.bottom - y, y - s.bottom - 4 * s.gap, 0) / s.gap;
  /* between two staves the short ledger lines show which one a note belongs to */
  const short = flat.filter(l => l.x1 - l.x0 < 25);
  function staffFor(p) {
    const near = staves.filter(s => p.x > s.x0 - s.gap && p.x < s.x1 + s.gap).sort((a, b) => distance(a, p.y) - distance(b, p.y)).slice(0, 2);
    if (near.length < 2 || distance(near[0], p.y) < 0.8) return near[0];
    const middle = p.x + p.w / 2, ledgers = s => ledgerSteps(Math.round(stepOn(s, p.y))).every(q => short.some(l => l.x0 - 1 < middle && l.x1 + 1 > middle && Math.abs(stepOn(s, l.y) - q) < 0.4));
    return near.find(s => distance(s, p.y) < 10 && ledgers(s)) || near[0];
  }
  /* A note far off its staff has ledger lines; without them it is something else, such as the little note in front of the speed. */
  const isHead = new Set(heads), placed = [];
  for (const p of heads) {
    const s = staffFor(p), middle = p.x + p.w / 2;
    if (!s) continue;
    const step = Math.round(stepOn(s, p.y)), needs = ledgerSteps(step);
    if (Math.abs(step - 4) < 24 && (!needs.length || needs.some(q => short.some(l => l.x0 - 1 < middle && l.x1 + 1 > middle && Math.abs(stepOn(s, l.y) - q) < 0.4)))) { const n = { ...p, step, staff: s }; placed.push(n); s.items.push(n); }
  }
  /* A sharp, flat or natural goes with the staff of the note behind it. */
  for (const p of symbols) {
    if (isHead.has(p)) continue;
    const mine = p.kind.length > 1 && placed.filter(h => h.x > p.x && h.x - p.x < 5 * h.staff.gap && Math.abs(h.y - p.y) < 0.3 * h.staff.gap).sort((a, b) => a.x - b.x)[0], s = mine ? mine.staff : staffFor(p);
    if (s) s.items.push({ ...p, step: Math.round(stepOn(s, p.y)) });
  }
  const middleOf = h => h.x + h.w / 2, tie = (a, b, gap) => curves.some(c => Math.abs(c.x0 - middleOf(a)) < 2 * gap && Math.abs(c.x1 - middleOf(b)) < 2 * gap && c.x1 > c.x0 + gap && Math.abs(c.left - a.y) < 1.7 * gap && Math.abs(c.right - b.y) < 1.7 * gap);
  const carry = {}, signatures = [], clefs = [];              // the key signatures and clefs that were found, for transposing
  for (const s of staves) {
    const g = s.gap, notes = s.items.filter(p => p.staff);
    const isStem = l => notes.some(h => h.y > l.y0 - 0.7 * g && h.y < l.y1 + 0.7 * g && (Math.abs(l.x - h.x) < 0.3 * g || Math.abs(l.x - h.x - h.w) < 0.3 * g));
    const bars = upright.filter(l => l.x > s.x0 - g && l.x < s.x1 + g && l.y0 < s.bottom + 0.4 * g && l.y1 > s.bottom + 3.6 * g && !isStem(l)).map(l => ({ kind: "bar", x: l.x }));
    const items = [...s.items, ...bars].sort((a, b) => a.x - b.x), old = before[s.part] || {};
    const accidental = { sharp: 1, flat: -1, natural: 0, sharp2: 2, flat2: -2 }, isSign = p => p.kind in accidental;
    const attached = a => notes.some(h => h.step === a.step && h.x > a.x && h.x - a.x < 2.4 * g + (a.kind === "flat2" ? 0.8 * g : 0));
    let clef = old.clef || { ref: 32, step: 2 }, key = 0, inBar = new Map(), first = true, bar = 0;
    const pitchAt = step => clef.ref + step - clef.step, open = old.open || new Map();         // open = notes that are held over from the line above
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if ("GFC".includes(p.kind) && p.kind.length === 1) { clef = { ref: { G: 32, F: 24, C: 28 }[p.kind], step: p.step }; clefs.push({ line: staves.indexOf(s), x: p.x, w: p.w, bottom: clef.ref - clef.step }); continue; }
      if (p.kind === "bar") { if (notes.some(h => h.x < p.x)) { inBar = new Map([...inBar].filter(([step, a]) => p.x - a.x < 2 * g && notes.some(h => h.step === step && h.x > p.x && h.x - a.x < 5 * g))); first = false; bar++; } continue; }      // a sharp high above the staff may hang over the bar line in front of its note
      if (isSign(p)) {
        const run = []; let j = i, naturals = 0;
        while (j < items.length && isSign(items[j]) && (!run.length || items[j].x - items[j - 1].x < 3 * g)) run.push(items[j++]);
        const before = items[i - 1], start = !before || before.kind === "bar" || (before.kind.length === 1 && "GFC".includes(before.kind));
        while (naturals < run.length && run[naturals].kind === "natural") naturals++;
        const kind = run[naturals]?.kind, order = kind === "sharp" ? SHARP_ORDER : kind === "flat" ? [...SHARP_ORDER].reverse() : [];
        let k = 0;
        while (kind && run[naturals + k]?.kind === kind && LETTER_ORDER[((pitchAt(run[naturals + k].step) % 7) + 7) % 7] === order[k]) k++;
        while (k && attached(run[naturals + k - 1])) k--;                                    // a sharp right in front of its note is not part of the key
        const cancel = !k && naturals && !run.slice(0, naturals).some(attached);
        if (start && (k || cancel)) { const was = key; key = k ? (kind === "sharp" ? k : -k) : 0; signatures.push({ line: staves.indexOf(s), key, was, bottom: pitchAt(0), signs: run.slice(0, k ? naturals + k : naturals) }); i += (k ? naturals + k : naturals) - 1; continue; }
        inBar.set(p.step, { sign: accidental[p.kind], x: p.x });
        continue;
      }
      if (!notes.includes(p)) continue;
      const pitch = pitchAt(p.step), own = inBar.get(p.step), usual = signFromKey(((pitch % 7) + 7) % 7, key);
      let sign = own ? own.sign : usual, tied = false;
      const earlier = out.findLast(n => n.staff === s && n.step === p.step);
      if (earlier && tie(earlier, p, g)) { tied = true; if (!own) sign = earlier.sign; }     // held over the bar line: it still sounds the same
      else if (!earlier && first && open.has(p.step) && curves.some(c => Math.abs(c.x1 - middleOf(p)) < 2 * g && c.x0 < p.x && Math.abs(c.right - p.y) < 2.3 * g)) { tied = true; if (!own) sign = open.get(p.step); }
      out.push({ x: p.x, y: p.y, w: p.w, gap: g, size: p.size, kind: p.kind, step: p.step, pitch, sign, key, tied, staff: s, system: s.system, part: s.part, bar });
    }
    const held = new Map();
    for (const n of out.filter(n => n.staff === s)) if (curves.some(c => Math.abs(c.x0 - middleOf(n)) < 2 * g && c.x1 > s.x1 - 2.5 * g && Math.abs(c.left - n.y) < 1.7 * g)) held.set(n.step, n.sign);
    before = { ...before, [s.part]: { clef, open: held } }; carry[s.part] = before[s.part];
  }
  return { notes: out.map(({ staff, ...n }) => ({ ...n, line: staves.indexOf(staff) })), staves: staves.length, carry, signatures, clefs, lines: staves };
}

/* In which key is the sheet? The printed key signature leaves two keys, a major one and its relative minor; the notes choose between them.
   If the key changes, only the part before that counts. pages = [{ notes }]. sure = the least lead of the winner, few = too few notes to be certain.
   Gives { key, list, sure }: list holds both keys as { key, minor, name }, the likelier one first. No notes gives null.
   Checked on 3755 tunes with a known key: 95 in 100 right, and of those it is sure of (sure 0.2) 98 in 100. */
function sheetKey(pages, { sure = 0.2, few = 12 } = {}) {
  const all = pages.flatMap((p, page) => p.notes.map(n => ({ ...n, page }))).sort((a, b) => a.page - b.page || a.system - b.system || a.x - b.x);
  if (!all.length) return null;
  const top = all.filter(n => n.page === all[0].page && n.system === all[0].system).reduce((a, n) => n.part < a.part ? n : a), key = top.key;
  const change = all.findIndex(n => n.part === top.part && n.key !== key), heard = (change < 0 ? all : all.slice(0, change)).filter(n => !n.tied);
  const together = [];                                         // from left to right, and the lowest note last of those that sound together: the bass ends on the home note
  for (const n of heard) { const g = together.at(-1); if (g && g[0].page === n.page && g[0].system === n.system && n.x - g[0].x < 0.7 * n.gap) g.push(n); else together.push([n]); }
  const found = findKeys(together.flatMap(g => g.sort((a, b) => b.pitch - a.pitch)).map(n => ({ letter: ((n.pitch % 7) + 7) % 7, sign: n.sign })));
  const like = Math.abs(key) === 7 ? key - 12 * Math.sign(key) : key;                      // findKeys goes to six sharps or flats; C sharp sounds like D flat
  const list = found.filter(k => k.key === like).map(({ minor, score }) => ({ key, minor, score, name: keyName(key, minor) }));
  const differ = heard.some(n => n.key !== key);               // instruments that are written in different keys
  return { key, list, sure: !differ && heard.length >= few && list[0].score - list[1].score >= sure && found[0].score - list[0].score < sure };
}
