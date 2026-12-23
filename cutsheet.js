/* DropNote – finds the lines of music on a printed page, for Play view. It looks at a picture of the page: which rows have ink, which of those hold a
   staff, and where the bar lines are. The white around the music can then be left out, and a line can be cut at a bar line to show it larger.
   Pure calculation, nothing is drawn here. When a page is not clear (a scan, or music that touches), it stays in one piece. */

/* data = the picture (four numbers a pixel), w and h = its size, gap = the distance between two staff lines, notes = [{ x, y, w }], all in pixels.
   Gives { left, right, blocks: [{ top, bottom, staff: true or false, bars: [x where the line may be cut] }] } */
function cutSheet(data, w, h, gap, notes) {
  const ink = (x, y) => { const i = (y * w + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 215; };
  let left = w, right = 0;
  const full = new Uint32Array(h);                             // how much ink each row has
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink(x, y)) { full[y]++; if (x < left) left = x; if (x > right) right = x; }
  if (right <= left) return { left: 0, right: w, blocks: [] };
  right++;
  const runs = [], wide = right - left;
  for (let y = 0; y < h; y++) if (full[y]) { const last = runs.at(-1); if (last && last.bottom === y) last.bottom = y + 1; else runs.push({ top: y, bottom: y + 1 }); }
  for (const r of runs) {
    const lines = []; for (let y = r.top; y < r.bottom; y++) if (full[y] > wide * 0.4) lines.push(y);
    r.staff = lines.length > 0 && lines.at(-1) - lines[0] > 3 * gap; if (r.staff) { r.first = lines[0]; r.last = lines.at(-1); r.lines = lines; }
  }
  /* Words, chord names and stray notes go with the staff they stand closest to. What stands further off, such as the title, stays apart. */
  const staves = runs.filter(r => r.staff).map(r => ({ ...r, first0: r.top })), blocks = [...staves], far = gap * 3.5;
  const distance = (r, s) => r.bottom <= s.top ? (s.first0 - r.bottom < far ? s.top - r.bottom : Infinity) : r.top - s.bottom;      // above a staff only what is close to the staff itself: a title is not music
  let loose = runs.filter(r => !r.staff);
  for (let again = true; again;) {
    again = false;
    for (const r of loose) {
      const near = staves.map(s => ({ s, d: distance(r, s) })).sort((a, b) => a.d - b.d || a.s.top - b.s.top)[0];
      if (!near || near.d > far) continue;
      near.s.top = Math.min(near.s.top, r.top); near.s.bottom = Math.max(near.s.bottom, r.bottom); loose = loose.filter(o => o !== r); again = true; break;
    }
  }
  for (const r of loose) { const last = blocks.find(b => !b.staff && r.top - b.bottom < gap * 3 && r.top >= b.bottom && !staves.some(s => s.top >= b.bottom && s.bottom <= r.top)); if (last) last.bottom = r.bottom; else blocks.push({ ...r }); }
  blocks.sort((a, b) => a.top - b.top);
  return { left, right, blocks: blocks.map(b => ({ top: b.top, bottom: b.bottom, staff: !!b.staff, bars: b.staff ? barsOf(b) : [] })) };

  function barsOf(b) {
    const own = notes.filter(n => n.y > b.top - gap && n.y < b.bottom + gap), out = [], tall = b.last - b.first + 1, staffAt = x => x > 0 && x < w && b.lines.filter(y => ink(Math.round(x), y)).length > b.lines.length * 0.7;
    if (!own.length) return out;                               // without the notes, a stem cannot be told from a bar line
    for (let x = left; x < right; x++) {
      let dark = 0; for (let y = b.first; y <= b.last; y++) if (ink(x, y) || (x + 1 < w && ink(x + 1, y))) dark++;
      if (dark < tall * 0.97 || own.some(n => x > n.x - 0.7 * gap && x < n.x + n.w + 0.7 * gap)) continue;
      if (out.length && x - out.at(-1) < gap * 1.5) out[out.length - 1] = x; else out.push(x);
    }
    return out.map(x => x + 2).filter(x => staffAt(x - gap * 2.5) && staffAt(x + gap * 1.5));      // the lines at the very start and end of a staff are no place to cut
  }
}

/* Cuts a line in as few parts as possible, none wider than most, and makes the parts about the same width. bars = where it may be cut. */
function cutLine(from, to, bars, most) {
  const ends = [...bars.filter(x => x > from && x < to), to];
  const cut = limit => { const out = []; let start = from, end = from; for (const x of ends) { if (x - start > limit && end > start) { out.push([start, end]); start = end; } end = x; } out.push([start, to]); return out; };
  const few = cut(most), widths = [...new Set([from, ...ends].flatMap((a, i, all) => all.slice(i + 1).map(b => b - a)))].sort((a, b) => a - b);
  for (const limit of widths) { const parts = cut(limit); if (parts.length <= few.length) return parts; }
  return few;
}
