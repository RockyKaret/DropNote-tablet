/* DropNote – a PDF sheet in another key.
   In another key every note of a staff moves the same number of lines and spaces, and a printed sharp, flat or natural stays in front of the
   same note. So the printed page is drawn again with the notes, stems, beams, ties and what belongs to them higher or lower, and with new
   key signatures, signs, ledger lines and chord names. Everything else on the page stays as it was printed.
   planShift works out what goes where, without drawing. paintShift draws the page. */

/* The two shifts one after the other, kept within an octave. A shift = { from, to, letters, halves }: the keys and the way, as in shiftBetween. */
function addShift(first, from, to, step) {
  let letters = (first?.letters || 0) + step.letters, halves = (first?.halves || 0) + step.halves;
  while (halves > 11) { halves -= 12; letters -= 7; }
  while (halves < -11) { halves += 12; letters += 7; }
  return { from: first ? first.from : from, to, letters, halves };
}
/* What a key on the sheet becomes. More than seven sharps or flats do not exist: then it is written the other way, one letter further. */
function shiftedKey(key, shift) {
  let to = key + shift.to - shift.from, letters = shift.letters;
  if (to > 7) { to -= 12; letters++; } else if (to < -7) { to += 12; letters--; }
  return { key: to, letters };
}
function shiftedNote(n, shift) {                               // n = { pitch, sign, key }, as readNotes gives them
  const { key, letters } = shiftedKey(n.key, shift), pitch = n.pitch + letters, whole = p => 7 * Math.ceil(Math.max(0, -p) / 7);
  const half = p => keyFromPitch(p + whole(p), 0) - 12 * whole(p) / 7;                      // also for the very lowest notes
  return { pitch, key, sign: half(n.pitch) + n.sign + shift.halves - half(pitch) };
}

/* got = what collectShapes found on the page, read = what readNotes made of it.
   Gives { moves, gone, draw, notes, info }: moves = instruction -> { dx, dy, k } (k = stretched sideways) or { parts } when it holds several things;
   gone = the instructions that are left out; draw = what is new; notes = the notes in the new key, for the letters. */
function planShift(got, read, shift) {
  const staves = read.lines, notes = read.notes.map(n => ({ ...n, to: shiftedNote(n, shift) })), glyphs = got.every.filter(o => o.glyph), paths = got.every.filter(o => !o.glyph);
  const goal = new Map(), gone = new Set(), draw = [], info = { ledgers: [], tight: false, texts: 0 }, near = (a, b, d) => Math.abs(a - b) < d, middle = n => n.x + n.w / 2;
  const rise = n => (n.to.pitch - n.pitch) * n.gap / 2, move = (o, dy) => { if (!goal.has(o)) goal.set(o, dy); }, isMusic = g => /mscore|leland|bravura|emmentaler|feta|maestro|sonata|petrucci|opus|engraver|inkpen|helsinki|november|sebastian|gonville|finale/i.test(g.font);
  const same = (g, q) => g.kind === q.kind && near(g.x, q.x, 0.25) && near(g.y, q.y, 0.25), flat = q => !q.curved && q.y1 - q.y0 < 0.2 * staves[0].gap;
  const onStaff = q => staves.some(s => [0, 1, 2, 3, 4].some(i => near((q.y0 + q.y1) / 2, s.bottom + i * s.gap, 0.15 * s.gap)) && q.x1 > s.x0 && q.x0 < s.x1), staffLine = p => p.parts.every(flat) && p.parts.some(onStaff) && p.x1 - p.x0 > 25;
  const free = o => !goal.has(o) && !gone.has(o);

  /* the notes themselves, and the ledger lines, which are drawn anew */
  for (const n of notes) for (const g of glyphs) if (same(g, n)) move(g, rise(n));
  for (const p of paths) {
    if (!p.parts.every(flat) || p.x1 - p.x0 >= 25 || p.x1 - p.x0 < 2) continue;
    if (notes.some(n => { const s = staves[n.line], step = ((p.y0 + p.y1) / 2 - s.bottom) / (s.gap / 2); return p.x0 - 1 < middle(n) && p.x1 + 1 > middle(n) && near(step, Math.round(step), 0.3) && ledgerSteps(n.step).includes(Math.round(step)); })) gone.add(p);
  }
  for (const n of notes) {
    const s = staves[n.line], steps = ledgerSteps(n.step + n.to.pitch - n.pitch), out = 0.35 * n.w / 1.2;
    for (const q of steps) draw.push({ what: "ledger", x: middle(n), half: n.w / 2 + out, y: s.bottom + q * s.gap / 2, gap: n.gap });
    info.ledgers.push(steps.length);
  }

  /* stems, beams, flags, dots, ties and slurs */
  const stems = [];
  for (const p of paths) {
    const w = p.x1 - p.x0, h = p.y1 - p.y0, x = (p.x0 + p.x1) / 2;
    if (!free(p) || p.curved || w >= 2.6 || h <= w * 3 || h <= 4) continue;
    const n = notes.find(n => n.y > p.y0 - 0.7 * n.gap && n.y < p.y1 + 0.7 * n.gap && (near(x, n.x, 0.35 * n.gap) || near(x, n.x + n.w, 0.35 * n.gap)));
    if (n) { move(p, rise(n)); stems.push({ x, y0: p.y0, y1: p.y1, gap: n.gap, line: n.line, dy: rise(n) }); }
  }
  const beams = [];
  for (const p of paths) {
    const w = p.x1 - p.x0, h = p.y1 - p.y0;
    if (!free(p)) continue;
    if (!p.curved && w > 2.5 && !p.parts.every(flat)) {
      const on = stems.find(s => s.x > p.x0 - 1 && s.x < p.x1 + 1 && p.y1 > s.y0 - 1 && p.y0 < s.y1 + 1 && h < 8 * s.gap);
      if (on) { move(p, on.dy); beams.push({ ...p, gap: on.gap, dy: on.dy }); }
    } else if (p.curved && w > 4) {
      const s = staves.filter(s => p.x0 > s.x0 + s.gap && near((p.y0 + p.y1) / 2, s.bottom + 2 * s.gap, 9 * s.gap)).sort((a, b) => Math.abs(p.y0 - a.bottom - 2 * a.gap) - Math.abs(p.y0 - b.bottom - 2 * b.gap))[0];
      if (!s) continue;                                        // the brace in front of a piano staff
      const ends = notes.filter(n => (near(middle(n), p.x0, 2.2 * n.gap) || near(middle(n), p.x1, 2.2 * n.gap)) && n.y > p.y0 - 3.5 * n.gap && n.y < p.y1 + 3.5 * n.gap), under = notes.filter(n => n.x > p.x0 && n.x < p.x1 && near(n.y, (p.y0 + p.y1) / 2, 5 * n.gap));
      const n = ends[0] || (w > 40 && under[0]); if (n) move(p, rise(n));
    }
  }
  const signKinds = { sharp: 1, flat: -1, natural: 0, sharp2: 2, flat2: -2 }, keySigns = new Set(), alone = new Map();
  for (const g of glyphs) alone.set(g.op, (alone.get(g.op) || 0) + (g.text.trim() ? 1 : 0));
  for (const q of read.signatures) for (const s of q.signs) for (const g of glyphs) if (same(g, s)) { gone.add(g); keySigns.add(g); }
  const start = new Map(notes.toSorted((a, b) => b.x - a.x).map(n => [n.line, n.x]));       // where the first note of each staff is
  for (const g of glyphs) {
    if (!free(g) || !g.text) continue;
    const u = g.text.codePointAt(0), c = g.x + g.w / 2;
    if (g.kind in signKinds) {
      const n = notes.filter(n => n.x > g.x && n.x - g.x < 6 * n.gap && near(n.y, g.y, 0.3 * n.gap)).sort((a, b) => a.x - b.x)[0];
      if (!n) continue;
      const to = shiftedNote({ ...n, sign: signKinds[g.kind] }, shift);
      gone.add(g); draw.push({ what: "sign", sign: to.sign, x: g.x, y: g.y + rise(n), gap: n.gap * Math.min(1, g.size / n.size) });
      continue;
    }
    if (g.kind) continue;
    if (!isMusic(g) || /text/i.test(g.font) && u < 0x7F) {     // the 3 of a triplet, or the number of a finger
      if (!/^\d$/.test(g.text) || alone.get(g.op) !== 1 || glyphs.some(o => o !== g && o.text.trim() && near(o.y, g.y, 0.2 * g.size) && o.x < g.x + g.w + 0.4 * g.size && o.x + o.w > g.x - 0.4 * g.size && !same(o, g))) continue;
      const by = beams.find(b => c > b.x0 - b.gap && c < b.x1 + b.gap && g.y > b.y0 - 3 * b.gap && g.y < b.y1 + 2 * b.gap), n = notes.find(n => near(c, middle(n), n.gap) && near(g.y, n.y, 4 * n.gap) && c >= start.get(n.line) - 0.5 * n.gap);
      if (by) move(g, by.dy); else if (n) move(g, rise(n));
      continue;
    }
    const dot = g.w < 0.55 * staves[0].gap && notes.filter(n => g.x > n.x + n.w * 0.8 && g.x - n.x - n.w < 1.6 * n.gap && Math.abs(g.y - n.y) < 0.8 * n.gap).sort((a, b) => Math.abs(a.y - g.y) - Math.abs(b.y - g.y) || b.x - a.x)[0];
    if (dot) { const s = staves[dot.line], step = dot.step + dot.to.pitch - dot.pitch; move(g, s.bottom + (step % 2 ? step : step + 1) * s.gap / 2 - g.y); continue; }       // a dot never stands on a line
    const stem = stems.find(s => near(g.x, s.x, 0.35 * s.gap) && (near(g.y, s.y0, 1.2 * s.gap) || near(g.y, s.y1, 1.2 * s.gap)));
    if (stem) { move(g, stem.dy); continue; }
    if (u < 0x7F || u >= 0xE040 && u < 0xE0A0 || u >= 0xE500 && u < 0xE550 || u >= 0xE650 && u < 0xE680) continue;           // numbers, repeats, times, loudness and pedal signs stay
    const n = notes.find(n => { if (!near(c, middle(n), n.gap) || c < start.get(n.line) - n.gap) return false; const s = stems.filter(s => near(s.x, middle(n), n.gap) && n.y > s.y0 - n.gap && n.y < s.y1 + n.gap); return g.y > Math.min(n.y, ...s.map(s => s.y0)) - 3.5 * n.gap && g.y < Math.max(n.y, ...s.map(s => s.y1)) + 3.5 * n.gap; });
    if (n) move(g, rise(n));                                   // ornaments, accents, and the rest of another voice at the same moment
  }

  /* the key signatures: behind the clef at the start of each staff, and where the key changes */
  const first = new Map(), places = [], used = new Set(), solid = glyphs.filter(g => (g.kind || isMusic(g)) && g.text.trim() && !keySigns.has(g));
  const nextTo = (s, x) => Math.min(s.x1, ...solid.filter(g => g.x > x && g.y > s.bottom - 5 * s.gap && g.y < s.bottom + 9 * s.gap).map(g => g.x));
  const place = (s, key, sign, bottom, x, room) => places.push({ s, key, sign, bottom, x, room, need: key ? Math.max(0, (Math.abs(key) + 0.9) * s.gap - room) : 0 });
  for (const c of read.clefs.toSorted((a, b) => a.x - b.x)) if (!first.has(c.line)) first.set(c.line, c);
  for (const [line, c] of first) {
    const s = staves[line], old = read.signatures.find(q => q.line === line && q.signs[0].x > c.x && q.signs[0].x - c.x < 5 * s.gap), x = old ? old.signs[0].x : c.x + c.w + 0.6 * s.gap;
    const mates = notes.filter(n => n.system === s.system), was = old ? old.key : (mates.find(n => n.line === line) || mates[0])?.key ?? 0, key = shiftedKey(was, shift).key;
    if (old) used.add(old);
    place(s, key, Math.sign(key), c.bottom, x, nextTo(s, c.x + c.w + 0.2 * s.gap) - x);
  }
  for (const q of read.signatures) if (!used.has(q)) {
    const s = staves[q.line], key = shiftedKey(q.key, shift).key, was = shiftedKey(q.was, shift).key, x = q.signs[0].x;
    place(s, key || was, Math.sign(key), q.bottom, x, nextTo(s, x) - x);                    // to a key without signs: naturals take the old ones away
  }

  /* room for a longer key signature: the bars behind it are pressed together a little */
  const zones = [], isStem = new Set(stems.map(s => s.x));
  for (const system of new Set(places.map(q => q.s.system))) {
    const group = staves.filter(s => s.system === system), g = group[0].gap, top = group[0].bottom + 4 * g, low = group.at(-1).bottom, others = staves.filter(s => s.system !== system), heaps = [];
    const y0 = Math.max(low - 9 * g, ...others.filter(s => s.bottom < low).map(s => (s.bottom + 4 * s.gap + low) / 2)), y1 = Math.min(top + 9 * g, ...others.filter(s => s.bottom > top).map(s => (s.bottom + top) / 2));
    const bars = paths.flatMap(p => p.parts).filter(q => q.x1 - q.x0 < 2.6 && q.y0 < group[0].bottom + 0.4 * g && q.y1 > top - 0.4 * g).map(q => (q.x0 + q.x1) / 2).filter(x => !isStem.has(x)).sort((x, y) => x - y);
    for (const q of places.filter(q => q.s.system === system).sort((a, b) => a.x - b.x)) { const heap = heaps.at(-1); if (heap && q.x - heap[0].x < 5 * g) heap.push(q); else heaps.push([q]); }       // the staves of one line change key at the same moment
    heaps.forEach((heap, i) => {
      const need = Math.max(...heap.map(q => q.need));
      if (need < 0.1) return;
      const a = Math.min(...heap.map(q => q.x + q.room)) - 0.1 * g, end = heaps[i + 1] ? heaps[i + 1][0].x - 0.2 * g : group[0].x1, here = bars.filter(x => x > a + g && x <= end), b = here.find(x => x - a > 5 * need) ?? here.at(-1) ?? end;
      const zone = { a, b, need: Math.min(need, 0.3 * (b - a)), y0, y1, under: group[0].bottom };
      zones.push(zone); for (const q of heap) q.more = zone.need;
    });
  }
  for (const { s, key, sign, bottom, x, room, more = 0 } of places) {
    const n = Math.abs(key), step = Math.min(s.gap, (room + more - 0.3 * s.gap) / Math.max(1, n));
    if (step < 0.7 * s.gap) info.tight = true;
    let off = (((30 - bottom) % 7) + 7) % 7; if (off > 3) off -= 7;
    keySteps(key, "treble").forEach((q, i) => draw.push({ what: "sign", fixed: true, sign, x: x + i * step, y: s.bottom + (q + off) * s.gap / 2, gap: s.gap }));
  }
  const aside = (x, y) => { const z = zones.find(z => x >= z.a && x < z.b - 0.3 && y > z.y0 && y < z.y1); return z ? z.need * (z.b - x) / (z.b - z.a) : 0; };
  for (const d of draw) if (!d.fixed) d.x += aside(d.x + (d.what === "sign" ? d.gap / 2 : 0), d.y);

  /* the chord names above the staff */
  const slide = new Map(), pen = new OffscreenCanvas(1, 1).getContext("2d"), row = [];                                              // letters that stand close together are one word
  for (const g of glyphs.filter(g => free(g) && g.text.trim() && (!isMusic(g) || /chord|text/i.test(g.font) || g.kind in signKinds) && !(g.kind in signKinds && !/chord|text/i.test(g.font) && staves.some(s => g.y > s.bottom - 2 * s.gap && g.y < s.bottom + 5 * s.gap))).toSorted((a, b) => a.x - b.x)) {
    const w = row.findLast(w => g.x - w.x1 < 0.25 * w.size && g.x > w.x0 && near(g.y, w.y, 0.45 * w.size));
    if (w) { w.glyphs.push(g); w.x1 = Math.max(w.x1, g.x + g.w); } else row.push({ glyphs: [g], x0: g.x, x1: g.x + g.w, y: g.y, size: g.size });
  }
  const signText = { sharp: "♯", flat: "♭", natural: "♮", "\uED60": "♭", "\uED61": "♮", "\uED62": "♯" };
  for (const w of row) { w.text = tidyChord(w.glyphs.map(g => signText[g.kind] || signText[g.text] || g.text).join("")); w.chord = /^[A-G]/.test(w.text) && !!readChord(w.text); }
  for (const s of staves) {
    const above = staves[staves.indexOf(s) - 1], top = above ? (above.bottom + s.bottom + 4 * s.gap) / 2 : Infinity, words = row.filter(w => w.y > s.bottom + 4.3 * s.gap && w.y < Math.min(top + 2 * s.gap, s.bottom + 14 * s.gap) && w.x0 > s.x0 - s.gap);
    for (const w of words.filter(w => w.chord)) {
      const beside = words.filter(o => near(o.y, w.y, 0.3 * w.size)), mine = new Set(w.glyphs);
      if (beside.filter(o => o.chord || o.text === "N.C.").length < 0.7 * beside.length || beside.length === 1 && w.text.length === 1 && !row.some(o => o !== w && o.chord && near(o.size, w.size, 0.1) && o.glyphs[0].font === w.glyphs[0].font)) continue;
      if (glyphs.some(g => mine.has(g) && goal.has(g))) continue;
      for (const g of w.glyphs) gone.add(g);
      const n = notes.filter(n => n.system === s.system && n.x <= w.x1).at(-1) || notes[0], local = shiftedKey(n.key, shift);
      const text = shiftChord(w.text, { letters: local.letters, halves: shift.halves }, local.key), wide = t => { pen.font = shiftFont(w.glyphs[0].font, w.size); return pen.measureText(t).width; };
      draw.push({ what: "text", text, x: w.x0 + aside(w.x0, w.y), y: w.y, size: w.size, font: w.glyphs[0].font }); info.texts++;
      let x1 = w.x1;                                           // the small raised 7 behind a name moves along with the end of the name
      for (const g of glyphs) if (!mine.has(g) && !gone.has(g) && g.text.trim() && g.x > w.x0 + 0.3 * w.size && g.x - x1 < 0.35 * w.size && g.x + g.w > x1 - 0.2 * w.size && g.y > w.y - 0.1 * w.size && g.y < w.y + w.size && g.y > s.bottom + 4.3 * s.gap && !notes.some(n => same(g, n))) { goal.delete(g); slide.set(g, aside(w.x0, w.y) + w.x0 + wide(text) - w.x1); x1 = Math.max(x1, g.x + g.w); }
    }
  }

  /* the words and the loudness signs under a staff follow the notes, a phrase at a time */
  const phrases = [], isText = o => o.glyph && (/text/i.test(o.font) || !o.kind && !isMusic(o));
  for (const g of glyphs.filter(g => isText(g) && free(g) && !slide.has(g) && g.text.trim() && zones.some(z => g.y > z.y0 && g.y < z.under)).toSorted((a, b) => a.x - b.x)) {
    const w = phrases.findLast(w => g.x - w.x1 < 0.6 * w.size && near(g.y, w.y, 0.3 * w.size));
    if (w) { w.glyphs.push(g); w.x1 = Math.max(w.x1, g.x + g.w); } else phrases.push({ glyphs: [g], x0: g.x, x1: g.x + g.w, y: g.y, size: g.size });
  }
  for (const w of phrases.toReversed()) {
    const next = phrases.filter(o => o.x0 > w.x0 && near(o.y, w.y, 0.3 * w.size)).sort((a, b) => a.x0 - b.x0)[0];
    w.dx = Math.max(0, Math.min(aside(w.x0, w.y), next ? next.x0 + next.dx - w.x1 - 0.3 * w.size : Infinity));
    for (const g of w.glyphs) slide.set(g, w.dx);
  }

  /* what each drawing instruction must do */
  const moves = new Map(), out = new Set(), byOp = new Map();
  for (const o of got.every) byOp.set(o.op, [...(byOp.get(o.op) || []), o]);
  for (const [op, list] of byOp) {
    const parts = list.map(o => {
      if (gone.has(o)) return { o, gone: true };
      const dy = goal.get(o) || 0, y = o.glyph ? o.y : (o.y0 + o.y1) / 2;
      if (o.glyph) return { o, dy, dx: slide.get(o) ?? (goal.has(o) || !isText(o) ? aside(o.x, y) : 0), k: 1 };
      if (staffLine(o) || !zones.length) return { o, dy, dx: 0, k: 1 };
      if (o.x1 - o.x0 < 2.6) return { o, dy, dx: aside((o.x0 + o.x1) / 2, y), k: 1 };
      const x0 = o.x0 + aside(o.x0, y), k = (o.x1 + aside(o.x1, y) - x0) / (o.x1 - o.x0);
      return { o, dy, dx: x0 - k * o.x0, k };
    });
    const [a] = parts, alike = parts.every(p => p.gone ? a.gone : !a.gone && near(p.dy, a.dy, 0.01) && near(p.dx, a.dx, 0.01) && near(p.k, a.k, 0.001));
    if (alike) { if (a.gone) out.add(op); else if (a.dy || a.dx || a.k !== 1) moves.set(op, { dx: a.dx, dy: a.dy, k: a.k }); }
    else moves.set(op, { parts: parts.filter(p => !p.gone).map(({ o, dx, dy, k }) => ({ dx, dy, k, x0: o.glyph ? o.x : o.x0, x1: o.glyph ? o.x + o.w : o.x1 })) });
  }
  return { moves, gone: out, draw, info, notes: notes.map(({ to, ...n }) => ({ ...n, x: n.x + aside(n.x, n.y), y: n.y + (to.pitch - n.pitch) * n.gap / 2, pitch: to.pitch, sign: to.sign, key: to.key })) };
}

/* A font of the computer that looks like the one the chord names were printed in. */
const shiftFont = (font, size) => `${/bold/i.test(font) ? "bold " : ""}${/italic|oblique/i.test(font) ? "italic " : ""}${size}px ${/sans|arial|helvet|segoe|calibri|jazz/i.test(font) ? "Arial, sans-serif" : "'Times New Roman', 'Liberation Serif', serif"}`;

/* Draws the page as planned. large = how many times as large as an A4 page it was made; view = the viewport of pdf.js. */
async function paintShift({ page, ops, large }, plan, canvas, view, OPS) {
  const ctx = canvas.getContext("2d"), paints = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.constructPath]), z = view.scale * large, left = page.view[0];
  let now = null;                                              // what must happen to the instruction that is being drawn
  const matrix = m => new DOMMatrix([m.k, 0, 0, 1, m.dx * z + (m.k - 1) * left * view.scale, -m.dy * z]), wrapped = ["fill", "stroke", "fillText", "strokeText"];
  const flatX = x => (x * large - left) * view.scale;
  for (const name of wrapped) {
    const real = CanvasRenderingContext2D.prototype[name];
    ctx[name] = function (...args) {
      if (!now) return real.apply(this, args);
      const was = this.getTransform();
      for (const m of now.parts || [now]) {
        this.save();
        if (now.parts) { const edge = new Path2D(), a = m.k * flatX(m.x0) + m.dx * z, b = m.k * flatX(m.x1) + m.dx * z; edge.rect(a - 0.5, 0, b - a + 1, canvas.height); this.setTransform(1, 0, 0, 1, 0, 0); this.clip(edge); }
        this.setTransform(matrix(m).multiply(was)); real.apply(this, args); this.restore();
      }
    };
  }
  try {
    await page.render({ canvas, canvasContext: ctx, viewport: view, operationsFilter: i => { now = plan.moves.get(i) || null; return !(plan.gone.has(i) && paints.has(ops.fnArray[i])); } }).promise;
  } finally { for (const name of wrapped) delete ctx[name]; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = "#000"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const at = (x, y) => view.convertToViewportPoint(x * large, y * large);
  for (const d of plan.draw) {
    const [x, y] = at(d.x, d.y), g = (d.gap || 0) * z;
    if (d.what === "ledger") { const h = Math.max(1, 0.15 * g); ctx.fillRect(x - d.half * z, y - h / 2, 2 * d.half * z, h); }
    if (d.what === "text") { ctx.font = shiftFont(d.font, d.size * z); ctx.fillText(d.text, x, y); }
    if (d.what === "sign") {
      const one = (name, x) => { const k = g / 250; ctx.save(); ctx.translate(x, y); ctx.scale(k, -k); ctx.fill(new Path2D(SYMBOLS[name].path)); ctx.restore(); };
      if (d.sign === 2) { ctx.save(); ctx.strokeStyle = "#000"; ctx.lineWidth = 0.22 * g; ctx.beginPath(); ctx.moveTo(x, y - 0.45 * g); ctx.lineTo(x + 0.9 * g, y + 0.45 * g); ctx.moveTo(x, y + 0.45 * g); ctx.lineTo(x + 0.9 * g, y - 0.45 * g); ctx.stroke(); ctx.restore(); }
      else if (d.sign === -2) { one("flat", x - 0.35 * g); one("flat", x + 0.4 * g); }
      else one({ 1: "sharp", "-1": "flat", 0: "natural" }[d.sign] || "natural", x);
    }
  }
}
