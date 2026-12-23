/* Drawing and editing. Reads every option from SETUP and every rule from music.js. */
{
  /* Changes made on the Setup screen are kept apart from the songs and put into SETUP before anything is drawn. */
  const choicesKey = SETUP.app.saveKey + "-setup", allOptions = OPTIONS.flatMap(g => g.items);
  let changed = {};
  try { changed = JSON.parse(localStorage.getItem(choicesKey)) || {}; } catch { /* nothing saved */ }
  for (const path in changed) if (!allOptions.some(item => item.path === path)) delete changed[path];     // an option that is no longer on the Setup screen
  for (const item of allOptions) if (item.path in changed && !writeOption(item, changed[item.path])) delete changed[item.path];

  const { staff: S, notes: N, colours: C, chords: K, noteList: L, editing, choices, modes } = SETUP;
  const gap = S.lineGap, half = gap / 2, off = S.furthestStepOff, lowest = -S.mostStepOff, highest = 8 + S.mostStepOff;     // off = where a note is dropped or placed; lowest and highest = the very most
  const $ = id => document.getElementById(id), menu = document.getElementById("menu");
  const svg = $("sheet"), palette = $("quarter"), float = $("float"), rows = $("rows"), chordBox = $("chordbox"), titleBox = $("title");
  const escape = t => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  /* ---- what is saved ----
     The library is a list of songs, in the order of the songs page:
     song = { id, title, remark, mode, print, notes: sheet, bars: sheet }   remark = your own text about the song
     Each song has one sheet per mode. They are never mixed.
     Notes only:    note = { id, staff, place, pitch, sign, tile }   place = 1st, 2nd, 3rd ... no length at all
     Bars and time: note = { id, staff, start, length, pitch, sign } start and length in ticks
     chord = { id, place or start, text }
     tiles = the list above the staff: rows of { id, letter, sign, free }   every blob on the staff is in it. free = it was put on the staff first, so it may be dragged to any letter
     pairs = on a piano staff the rows go two by two: the treble row of a staff, then the bass row of the same staff. tidy = this sheet was made without stray empty staves
     A song with pdf = { key, name, letters, signs, size } is a PDF sheet: only its page is shown, without blobs or tools. The PDF is found with the key.
     The title belongs to the song, so both modes share it. library.open = the tools are showing; closed is for playing. */
  const blank = () => ({ staff: SETUP.sheet.staff, key: SETUP.sheet.key, time: SETUP.sheet.time, lines: SETUP.sheet.staves, notes: [], chords: [], tiles: [[]], tidy: true });
  const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const newSong = () => ({ id: makeId(), title: "", remark: "", mode: SETUP.mode, print: true, notes: blank(), bars: blank() });
  const library = { version: 2, count: 0, perStaff: SETUP.sheet.notesPerStaff, open: true, sound: SETUP.sound.on, keyWidth: SETUP.keyboard.width, keys: SETUP.keyboard.show && innerWidth >= SETUP.keyboard.leastWidth, remarks: SETUP.remarks.show, printRemarks: SETUP.remarks.print, newPage: SETUP.songs.newPage, current: "", songs: [] };
  let book = newSong(), showSongs = false, showSetup = false;                     // book = the song that is open
  const histories = new Map();                                 // undo and redo, for each sheet of each song
  let drag = null, page = null, message = "", typing = false, editChord = null, menuFor = null, litId = 0, nextAt = null, heldKey = null, skipClick = false, guess = null, shifting = null;    // nextAt = the place the next pressed key goes to (null = after the last note); litId = the note whose piano key is lit
  let mark = null, markNext = null;                             // mark = { place, clef }: the place that was clicked, where a space goes in or out. Any other change clears it
  let box = { row: 0, col: 0 }, justTyped = false;             // the note box being typed in

  const M = () => modes[book.mode], sheet = () => book[book.mode], past = () => { const k = book.id + book.mode; if (!histories.has(k)) histories.set(k, { undo: [], redo: [] }); return histories.get(k); };
  const noun = () => M().head === "square" ? "blob" : "note";
  const staves = () => STAVES[sheet().staff];
  const clamp = s => Math.max(lowest, Math.min(highest, s));
  const newId = list => 1 + Math.max(0, ...list.map(n => n.id));
  const ticks = () => barTicks(sheet().time);
  const perBar = () => M().bars ? Math.max(1, Math.floor(ticks() / QUARTER)) : 1;         // places in one bar
  const placeOf = n => M().bars ? Math.floor(n.start / ticks()) * perBar() + Math.min(perBar() - 1, Math.floor(n.start % ticks() / QUARTER)) : n.place;
  const at = place => M().bars ? { start: Math.floor(place / perBar()) * ticks() + place % perBar() * QUARTER } : { place };
  const noteAt = place => M().bars ? { ...at(place), length: QUARTER } : at(place);
  const tileOf = id => sheet().tiles.flat().find(t => t.id === id);

  function clean(saved, mode) {                                // keep only what can be drawn
    const where = n => Number.isInteger(mode === "bars" ? n?.start : n?.place) && (mode === "bars" ? n.start : n.place) >= 0;
    const out = blank();
    delete out.tidy; if (saved?.tidy === true || !saved) out.tidy = true;
    if (saved?.pairs === true) out.pairs = true;
    if (STAVES[saved?.staff]) out.staff = saved.staff;
    if (KEY_NAMES[saved?.key]) out.key = saved.key;
    if (saved?.noKey === true && out.key === 0) out.noKey = true;                          // "No key" was chosen: drawn like C major, but not called that
    if (/^[1-9]\d*\/(2|4|8|16)$/.test(saved?.time)) out.time = saved.time;
    if (Number.isInteger(saved?.lines) && saved.lines > 0 && saved.lines < 500) out.lines = saved.lines;
    if (saved?.short === true) out.short = true;               // Bars and time: blank staves were taken away, so do not fill up to the usual number of bars
    if (Array.isArray(saved?.notes)) out.notes = saved.notes.filter(n => where(n) && STAVES.piano.includes(n.staff) && Number.isInteger(n.pitch) && n.pitch >= 0);
    if (Array.isArray(saved?.chords)) out.chords = saved.chords.filter(c => where(c) && typeof c.text === "string");
    if (Array.isArray(saved?.tiles) && saved.tiles.every(Array.isArray)) {
      out.tiles = saved.tiles.map(row => row.filter(t => LETTER_ORDER.includes(t?.letter) && Number.isInteger(t.id)).map(({ id, letter, sign, free }) => ({ id, letter, sign: [1, 0, -1].includes(sign) ? sign : null, ...(free === true ? { free } : {}) })));
      if (!out.tiles.length) out.tiles = [[]];
    }
    return out;
  }
  const cleanShift = s => [s?.from, s?.to].every(k => Number.isInteger(k) && Math.abs(k) <= 7) && Number.isInteger(s.letters) && Math.abs(s.letters) <= 8 && Number.isInteger(s.halves) && Math.abs(s.halves) <= 11 ? { shift: { from: s.from, to: s.to, letters: s.letters, halves: s.halves } } : {};     // a transposed copy: the same PDF, drawn in another key
  const cleanPdf = p => typeof p?.key === "string" ? { pdf: { key: p.key, name: String(p.name || "").slice(0, 200), letters: p.letters !== false, signs: p.signs !== false, size: p.size > 0.1 && p.size < 5 ? p.size : 1, ...cleanShift(p.shift) } } : {};
  function cleanSong(saved) {
    return { ...newSong(), ...cleanPdf(saved?.pdf), ...(typeof saved?.id === "string" ? { id: saved.id } : {}), title: typeof saved?.title === "string" ? saved.title.slice(0, 80) : "", remark: typeof saved?.remark === "string" ? saved.remark.slice(0, SETUP.remarks.longest) : "",
      mode: modes[saved?.mode] ? saved.mode : SETUP.mode, print: saved?.print !== false, notes: clean(saved?.notes, "notes"), bars: clean(saved?.bars, "bars") };
  }
  /* When the number of places on a staff changes, every note keeps its own staff. Staves that run on into each other
     (the first one full, the next one starting at its first place) are treated as one long row and flow on. */
  function reflow(sheet, from, to) {
    if (from === to) return sheet;
    const items = [...sheet.notes, ...sheet.chords], rows = Math.max(sheet.lines, 1, ...items.map(n => Math.floor(n.place / from) + 1));
    const filled = new Set(items.map(n => n.place)), start = [], shift = [];
    let line = 0, row = 0;
    while (row < rows) {
      const first = row;
      while (row + 1 < rows && filled.has(row * from + from - 1) && filled.has((row + 1) * from)) row++;
      const last = Math.max(0, ...items.filter(n => n.place >= first * from && n.place < (row + 1) * from).map(n => n.place - first * from));
      for (let i = first; i <= row; i++) { start[i] = first * from; shift[i] = line * to; }
      line += Math.floor(last / to) + 1; row++;
    }
    const move = n => { const i = Math.floor(n.place / from); return { ...n, place: n.place - start[i] + shift[i] }; };
    return { ...sheet, lines: line, notes: sheet.notes.map(move), chords: sheet.chords.map(move) };
  }
  function load() {
    const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
    const saved = read(SETUP.app.saveKey), old = read(SETUP.app.oldSaveKey);
    if (Array.isArray(saved?.songs) && saved.songs.length) {
      library.count = Number.isInteger(saved.count) ? saved.count : 0;
      library.songs = saved.songs.map(cleanSong);
      for (const song of library.songs) song.notes = settled(reflow(song.notes, saved.perStaff || 14, SETUP.sheet.notesPerStaff));
      library.open = saved.open !== false; if (typeof saved.sound === "boolean") library.sound = saved.sound; if (typeof saved.keys === "boolean") library.keys = saved.keys; if (saved.keyWidth > 0 && saved.keyWidth <= 1) library.keyWidth = saved.keyWidth; if (typeof saved.printRemarks === "boolean") library.printRemarks = saved.printRemarks; if (typeof saved.remarks === "boolean") library.remarks = saved.remarks; library.newPage = !!saved.newPage;
      book = library.songs.find(b => b.id === saved.current) || library.songs[0];
      return;
    }
    if (saved?.notes && !Array.isArray(saved.notes)) { book = cleanSong({ ...saved, id: undefined }); library.open = saved.open !== false; }   // from when there was one song
    else if (saved) { book.bars = clean(saved, "bars"); book.mode = "bars"; }              // from before there were two modes
    else if (Array.isArray(old)) { book.bars = clean({ notes: old.map(n => ({ id: n.id, staff: "treble", start: n.place * QUARTER, length: QUARTER, pitch: n.pitch })) }, "bars"); book.mode = "bars"; }
    book.notes = settled(book.notes);
    library.songs = [book];
  }
  let inRow = false;                                           // true while the list itself is being edited: then the empty row with the cursor in it stays
  function change(next, text = "", typingNow = false) {        // every edit goes through here
    if (!(typingNow && typing)) past().undo.push(sheet());     // a run of typing is one undo
    typing = typingNow; guess = shifting = null;
    const before = sheet().notes.length;
    past().redo = []; book[book.mode] = { ...sheet(), ...next };
    if (M().noteList) {
      keepBox(() => book.notes = listed(book.notes, inRow));
      const room = makeRoom(book.notes, inRow);
      book.notes = room.sheet;
      if (nextAt !== null) nextAt = room.to(nextAt);
      if (markNext) markNext.place = room.to(markNext.place);
      const shut = closeUp(book.notes, inRow);
      if (shut.count) {
        book.notes = shut.sheet;
        if (nextAt !== null) nextAt = shut.to(nextAt);
        if (markNext) markNext.place = shut.to(markNext.place);
        text ||= `${shut.count > 1 ? "Empty staves were" : "An empty staff was"} taken out. Undo brings ${shut.count > 1 ? "them" : "it"} back.`;
      }
    }
    inRow = false;
    mark = markNext; markNext = null;
    if (!M().bars && sheet().notes.length > before) {          // the last staff has just been filled: a blank one follows
      const end = 1 + Math.max(...sheet().notes.map(placeOf));
      if (end % perStaff() === 0) book[book.mode].lines = Math.max(sheet().lines, end / perStaff() + 1);
    }
    finish(text);
  }
  function save() {
    library.current = book.id; library.count++;
    try { localStorage.setItem(SETUP.app.saveKey, JSON.stringify(library)); } catch { /* storage is switched off */ }
    fileSoon();
  }
  function finish(text = "") {
    message = text;
    save();
    draw();
  }
  function travel(from, to) {
    const h = past();
    if (!h[from].length) return;
    nextAt = mark = null; h[to].push(sheet()); book[book.mode] = h[from].pop(); typing = false; keepBox(() => {}); closeChord(false); finish();
  }

  function changeStaff(name) {                                 // notes whose staff disappears move to the one that is left
    const now = STAVES[name];
    let moved = 0;
    const notes = sheet().notes.map(n => {
      if (now.includes(n.staff)) return n;
      const clef = now[0];
      if (editing.whenClefChanges === "keepPosition") return { ...n, staff: clef, pitch: pitchFromStep(stepFromPitch(n.pitch, n.staff), clef) };
      let pitch = n.pitch;
      while (stepFromPitch(pitch, clef) > 8 + off) pitch -= 7;
      while (stepFromPitch(pitch, clef) < -off) pitch += 7;
      if (pitch !== n.pitch) moved++;
      return { ...n, staff: clef, pitch };
    });
    change({ staff: name, notes }, moved ? `${moved} ${moved > 1 ? "notes were" : "note was"} too far off this staff and moved by an octave. Undo puts ${moved > 1 ? "them" : "it"} back.` : "");
  }

  /* ---- the tools stay at the top while the sheet scrolls under them ---- */
  const toolsEnd = () => Math.max(0, $("toolbox").getBoundingClientRect().bottom);
  const roomEnd = () => Math.min(innerHeight, $("piano").getBoundingClientRect().top);
  const head = document.querySelector("header");
  let stuck = 0;                                               // how much of the top of the tools slides out of view, less the header, which always stays
  function stickTools() {                                      // on a low window only the typed row stays, so one whole staff still fits
    const el = $("toolbox"), height = el.offsetHeight + head.offsetHeight, need = Math.max(...page.starts.slice(1).map((s, i) => s - page.starts[i])) * page.zoom;
    const steps = $("list").hidden || guess || shifting ? [0] : [0, $("list").offsetTop + 8, rows.offsetTop - 4];
    const slide = steps.find(s => height - s <= innerHeight * SETUP.tools.mostHeight && roomEnd() - (height - s) >= need) ?? steps.at(-1);
    stuck = slide - head.offsetHeight; el.style.top = -stuck + "px";
  }
  function reveal(line) {                                      // scrolls so that this staff is between the tools and the piano
    if (showSongs || showSetup || !(line >= 0) || line >= page.lines) return;
    const top = svg.getBoundingClientRect().top, from = top + page.starts[line] * page.zoom, to = top + page.starts[line + 1] * page.zoom;
    const by = Math.min(Math.max(0, to - roomEnd()), from - (library.open ? $("toolbox").offsetHeight - stuck : head.offsetHeight));
    if (Math.abs(by) > 1) scrollBy(0, by);
  }

  /* ---- the typed note list: one box per note. The box is also the blob you drag ---- */
  const tileSign = t => t.sign === null && !t.free && L.plainLetters === "typed" ? 0 : t.sign;
  const tileText = t => noteLabel(LETTER_ORDER.indexOf(t.letter), tileSign(t), sheet().key, { ...N, showLetter: true, showOctave: false });
  const newTile = (letter, sign = null) => ({ id: 1 + Math.max(0, ...sheet().tiles.flat().map(t => t.id), ...sheet().notes.map(n => n.tile || 0)), letter, sign });
  const EMPTY = "\u200b";                                       // keeps one invisible character in a box, so phones report Backspace

  /* The list and the staff are one thing: removing or changing a typed note does the same to its blob on the staff.
     make(rows) changes a copy; to = the box to go to next; moved = the notes and chords, if whole staves have to move. */
  function editRows(make, to, typedNow = false, moved = sheet()) {
    const next = sheet().tiles.map(row => row.map(t => ({ ...t })));
    make(next);
    const now = new Map(next.flat().map(t => [t.id, t])), gone = n => tileOf(n.tile) && !now.has(n.tile), lost = moved.notes.some(gone);
    const newRow = next.length !== sheet().tiles.length;
    if (newRow) nextAt = null;
    box = to; justTyped = typedNow; inRow = true;
    change({ tiles: next, chords: moved.chords, notes: moved.notes.filter(n => !gone(n)).map(n => {
      const t = now.get(n.tile), old = t && tileOf(n.tile);
      if (!old || (t.sign === old.sign && t.letter === old.letter)) return n;
      const step = stepFromPitch(n.pitch, n.staff);            // another letter: the blob goes to the nearest place for it
      return { ...n, sign: tileSign(t), pitch: t.letter === old.letter ? n.pitch : pitchFromStep(nearest(stepsOf(t.letter, n.staff), step), n.staff) }; }) },
      lost ? REMOVED : "", !lost);
    focusBox();
    if (newRow) reveal(rowLine(box.row));
  }
  const REMOVED = "Removed from the list and the staff. Undo brings it back.";
  const nearest = (list, wanted) => list.reduce((a, b) => Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a);
  function removeNote(id) {                                    // from the staff, and from the list if it was typed there
    const tile = sheet().notes.find(n => n.id === id)?.tile, typed = tile && tileOf(tile), tiles = typed ? without(tile) : sheet().tiles;
    box = { row: Math.min(box.row, tiles.length - 1), col: Math.min(box.col, tiles[Math.min(box.row, tiles.length - 1)].length) }; justTyped = false;
    change({ notes: sheet().notes.filter(n => n.id !== id), tiles }, typed ? REMOVED : "");
  }

  /* A blob that is put on the staff goes into the list too, between its neighbours. On a piano staff every staff has two rows,
     right under each other: the treble row and the bass row. Both have the number of that staff. */
  /* A sheet is never changed in place, so what is worked out about it is kept for as long as it is in use. Long songs stay quick. */
  const known = new WeakMap();
  function facts() {
    const s = sheet();
    if (!known.has(s)) known.set(s, { note: new Map(s.notes.filter(n => n.tile).map(n => [n.tile, n])), row: new Map(s.tiles.flatMap((row, r) => row.map(t => [t.id, r]))), lines: null, size: 0 });
    return known.get(s);
  }
  const noteOf = t => facts().note.get(t.id);
  const step = () => sheet().pairs ? 2 : 1, first = r => r - r % step(), group = r => sheet().tiles.slice(first(r), first(r) + step());   // group = the rows of the same staff
  const lowAt = r => !!sheet().pairs && r % 2 === 1;
  const rowOf = id => facts().row.get(id) ?? -1;
  const without = id => sheet().tiles.map(row => row.filter(t => t.id !== id));
  function intoList(note, tile) {                              // a copy of the list with this tile in it, where its blob is on the staff
    const tiles = sheet().tiles.map(row => [...row]), line = staffOf(note), low = !!sheet().pairs && note.staff === "bass" ? 1 : 0, by = step();
    const near = sheet().notes.filter(n => n.id !== note.id && staffOf(n) === line && rowOf(n.tile) >= 0).sort((a, b) => a.place - b.place);
    const same = near.filter(n => by === 1 ? n.staff === note.staff : lowAt(rowOf(n.tile)) === !!low), before = same.filter(n => n.place < note.place).at(-1), next = before || same.find(n => n.place > note.place);
    if (next) { const r = rowOf(next.tile); tiles[r].splice(tiles[r].findIndex(t => t.id === next.tile) + (before ? 1 : 0), 0, tile); return tiles; }
    const starts = tiles.map((_, r) => rowLine(r)), here = near.length ? first(rowOf(near[0].tile)) : starts.findIndex((l, r) => r % by === 0 && line >= l && line < l + staffCount(r));
    if (here >= 0) {                                           // the row may run over two staves: go after the blobs that come before this one
      const row = tiles[here + low], at = row.findLastIndex(t => noteOf(t)?.place < note.place);
      row.splice(at >= 0 ? at + 1 : row.some(noteOf) ? row.findIndex(noteOf) : row.length, 0, tile);
      return tiles;
    }
    const after = starts.findIndex(l => l > line);
    tiles.splice(after < 0 ? tiles.length : after, 0, ...(by === 2 ? low ? [[], [tile]] : [[tile], []] : [[tile]]));
    return tiles;
  }
  function inPairs(given) {                                    // from one row per phrase to a treble and a bass row per staff
    const rows = given.tiles.map((row, r) => { const on = placedIn(row), own = on.map(staffOf); return { row, start: rowLine(r), end: own.length ? Math.max(...own) + 1 : rowLine(r) + staffCount(r), low: on.length > 0 && on.every(n => n.staff === "bass"), waits: !on.length }; });
    let last = null;                                           // a typed row that still waits, right after a bass row, is the bass of the next staff
    for (const x of rows) { if (!x.row.length) continue; if (last && x.waits) x.low = x.follows = true; last = x.low ? x : null; }
    const pairs = rows.filter(x => !x.low && x.row.length).map(x => ({ start: x.start, end: x.end, rows: [x.row, []] })).sort((a, b) => a.start - b.start);
    let before = null;                                         // the staff that the bass row before this one went to
    for (const x of rows.filter(x => x.low)) {
      let p = x.follows ? pairs[pairs.indexOf(before) + 1] : pairs.find(p => x.start >= p.start && x.start < p.end);
      if (p) p.rows[1].push(...x.row);
      else {
        p = { start: x.follows ? before.end : x.start, end: x.follows ? before.end + 1 : x.end, rows: [[], [...x.row]] };
        pairs.push(p); pairs.sort((a, b) => a.start - b.start);
      }
      before = p;
    }
    return { ...given, pairs: true, tiles: pairs.length ? pairs.flatMap(p => p.rows) : [[], []] };
  }
  function outOfPairs({ pairs, ...given }) {
    const tiles = [], at = t => given.notes.find(n => n.tile === t.id)?.place ?? Infinity;  // one staff has one row, so the bass row joins the treble row, in the order they are played
    for (let r = 0; r < given.tiles.length; r += 2) { const low = given.tiles[r + 1] || []; tiles.push(low.length ? [...given.tiles[r], ...low].sort((a, b) => at(a) === at(b) ? 0 : at(a) - at(b)) : given.tiles[r]); }
    return { ...given, tiles: tiles.length ? tiles : [[]] };
  }
  const letterOf = n => LETTER_ORDER[n.pitch % 7];
  function listed(given, typingIn = false) {                                     // makes the list agree with the staff: every blob is in it, with the letter it has now
    const keep = book;
    book = { ...book, mode: "notes", notes: given };
    if (staves().length > 1 && !given.pairs) book.notes = given = inPairs(given);
    if (staves().length < 2 && given.pairs) book.notes = given = outOfPairs(given);
    if (given.pairs && given.tiles.length % 2) book.notes = given = { ...given, tiles: [...given.tiles, []] };
    const has = new Set(given.tiles.flat().map(t => t.id));
    for (const n of given.notes.filter(n => !has.has(n.tile)).sort((a, b) => a.place - b.place || b.pitch - a.pitch)) {
      const tile = { ...newTile(letterOf(n), n.sign ?? null), free: true };
      book.notes = { ...sheet(), tiles: intoList(n, tile), notes: sheet().notes.map(o => o.id === n.id ? { ...o, tile: tile.id } : o) };
    }
    const wrong = (t, n) => t.free && n && (t.letter !== letterOf(n) || t.sign !== (n.sign ?? null));
    if (sheet().tiles.flat().some(t => wrong(t, noteOf(t)))) book.notes = { ...sheet(), tiles: sheet().tiles.map(row => row.map(t => { const n = noteOf(t); return wrong(t, n) ? { ...t, letter: letterOf(n), sign: n.sign ?? null } : t; })) };
    for (let r = first(sheet().tiles.length - 1) - step(); r >= 0; r -= step())            // an empty row with notes after it is taken away, unless the cursor is in it
      if (!group(r).flat().length && !(typingIn && first(box.row) === r) && sheet().tiles.slice(r + step()).flat().length) {
        if (box.row > r) box.row = Math.max(0, box.row - step());
        book.notes = { ...sheet(), tiles: sheet().tiles.filter((_, i) => first(i) !== r) };
      }
    const out = sheet();
    book = keep;
    return out;
  }
  /* A staff without blobs, chords or typed notes can only be at the end, where "Add a staff" puts it. One that is left empty
     between the others is closed up. to = where a place has gone. */
  function closeUp(given, typingIn = false) {
    const keep = book, size = perStaff();
    book = { ...book, mode: "notes", notes: given };
    const busy = new Set([...given.notes, ...given.chords].map(staffOf));
    given.tiles.forEach((row, r) => {
      if (r % step()) return;
      const waits = group(r).flat().some(t => !noteOf(t)) || (typingIn && first(box.row) === r);
      if (waits) for (let l = rowLine(r), end = l + staffCount(r); l < end; l++) busy.add(l);
    });
    book = keep;
    const gone = [], last = Math.max(-1, ...busy);
    for (let l = 0; l < last; l++) if (!busy.has(l)) gone.push(l);
    const to = place => place - gone.filter(l => l < Math.floor(place / size)).length * size, move = n => ({ ...n, place: to(n.place) });
    return { count: gone.length, to, sheet: gone.length ? { ...given, lines: Math.max(1, given.lines - gone.length), notes: given.notes.map(move), chords: given.chords.map(move) } : given };
  }
  /* A typed row that still waits has a staff to itself. If blobs of another row are there already, those staves move down, so
     two rows never have the same number. */
  function makeRoom(given, typingIn = false) {
    const keep = book, size = perStaff(), shifts = [];
    book = { ...book, mode: "notes", notes: given };
    for (let r = 0; r < sheet().tiles.length; r += step()) {
      const row = group(r).flat();
      if (placedIn(row).length || (!row.length && !(typingIn && first(box.row) === r))) continue;
      const from = rowLine(r) * size, by = staffCount(r) * size;
      if (!sheet().notes.some(n => n.place >= from && n.place < from + by)) continue;
      const move = n => n.place >= from ? { ...n, place: n.place + by } : n;
      shifts.push([from, by]);
      book.notes = { ...sheet(), notes: sheet().notes.map(move), chords: sheet().chords.map(move) };
    }
    const out = sheet();
    book = keep;
    return { sheet: out, to: place => shifts.reduce((p, [from, by]) => p >= from ? p + by : p, place) };
  }
  function settled(given) {                                    // a sheet that is opened. Once only, blank staves that an older version left at the end go too
    const out = closeUp(makeRoom(listed(given)).sheet).sheet;
    return out.tidy ? out : { ...out, tidy: true, lines: 1 };
  }
  function moved(note) {                                       // a blob was moved to another place: its box moves along in the list
    const others = sheet().notes.filter(n => n.id !== note.id), tile = tileOf(note.tile), old = sheet().notes.find(n => n.id === note.id);
    if (!M().noteList || !tile || !old || (old.place === note.place && old.staff === note.staff)) return { notes: [...others, note] };
    const keep = book;
    book = { ...book, notes: { ...sheet(), notes: others, tiles: without(tile.id) } };
    const tiles = intoList(note, tile);
    book = keep;
    return { notes: [...others, note], tiles };
  }
  function placed(note) {                                      // a new blob. A typed note that lands on the staff of another row goes to that row
    const notes = [...sheet().notes, note], tile = note.tile && tileOf(note.tile);
    if (!tile || !M().noteList) return { notes };
    const r = rowOf(tile.id), line = staffOf(note), start = rowLine(r), empty = !placedIn(group(r).flat()).length;
    const others = sheet().notes.some(n => staffOf(n) === line);
    if ((!sheet().pairs || (note.staff === "bass") === lowAt(r)) && (empty ? line === start || !others : line >= start && line < Math.max(rowEnd(r), start + staffCount(r)))) return { notes };
    const keep = book;
    book = { ...book, notes: { ...sheet(), tiles: without(tile.id) } };
    const tiles = intoList(note, tile);
    book = keep;
    return { notes, tiles };
  }
  function keepBox(work) {                                     // the box being typed in stays the same one when boxes are added in front of it
    const row = sheet().tiles[box.row] || [], here = row[box.col]?.id, last = row.at(-1)?.id;
    work();
    const find = id => sheet().tiles.findIndex(r => r.some(t => t.id === id)), r = find(here ?? last);
    if (here && r >= 0) box = { row: r, col: sheet().tiles[r].findIndex(t => t.id === here) };
    else if (r >= 0) box = { row: r, col: sheet().tiles[r].findIndex(t => t.id === last) + 1 };
    box.row = Math.min(box.row, sheet().tiles.length - 1); box.col = Math.min(box.col, sheet().tiles[box.row].length);
  }

  /* ---- spaces: everything after a place moves one place to the right or to the left ----
     In Notes only, just the run that the place belongs to moves; other staves keep their places. A run is one staff, or more
     if it carries on over the next one. Blobs pushed off the end get a staff of their own when the next one is in use. */
  const hits = clef => n => editing.spaceMoves === "both" || (n.text !== undefined ? clef === staves()[0] : n.staff === clef);
  function runEnd(line, inScope) {
    const size = perStaff(), on = l => sheet().notes.filter(n => inScope(n) && staffOf(n) === l), phrase = n => first(rowOf(n.tile));
    for (;; line++) {
      const here = on(line), next = on(line + 1), lead = next.find(n => n.place % size === 0);
      const goesOn = here.some(n => next.some(o => phrase(o) === phrase(n))) || (lead && tileOf(lead.tile)?.free && here.some(n => n.place % size === size - 1 && n.staff === lead.staff));
      if (!goesOn) return line;
    }
  }
  function space({ place, clef }, by) {
    const s = sheet(), inScope = hits(clef), all = [...s.notes, ...s.chords], mine = all.filter(inScope), filled = new Set(mine.map(placeOf)), bars = M().bars, size = perStaff();
    const line = bars ? 0 : Math.floor(place / size), last = bars ? Infinity : runEnd(line, inScope), end = bars ? Infinity : (last + 1) * size;
    if (by < 0 && filled.has(place)) place--;                  // a blob was clicked: the space in front of it goes
    const from = place + (by < 0 ? 1 : 0), moving = n => inScope(n) && placeOf(n) >= from && placeOf(n) < end;
    if (by < 0 && (place < line * size || filled.has(place))) return say("There is no space in front of this one.");
    if (!mine.some(moving)) return say(by > 0 ? `There is no ${noun()} after this place to move.` : "There is nothing after this space to move back.");
    let below = 0;                                             // whole staves that make room, or close up
    if (!bars && by > 0 && filled.has(end - 1) && mine.some(n => staffOf(n) === last + 1)) below = 1;
    if (!bars && by < 0 && last > line && !all.some(n => staffOf(n) === last && !(moving(n) && n.place === last * size))) below = -1;
    const shift = n => moving(n) ? { ...n, ...(bars ? { start: n.start + by * QUARTER } : { place: n.place + by }) } : below && staffOf(n) > last ? { ...n, place: n.place + below * size } : n;
    const heard = new Map(s.notes.map(n => [n.id, signOf(n)]));
    let notes = s.notes.map(shift);
    if (bars) {                                                // a sharp or flat lasts to the end of its bar, so a note that lands in another bar may need its own sign to sound the same
      const keep = book;
      for (const n of [...notes].sort((a, b) => a.start - b.start)) {
        book = { ...book, bars: { ...s, notes } };
        const now = notes.find(o => o.id === n.id);
        if (signOf(now) !== heard.get(n.id)) notes = notes.map(o => o.id === n.id ? { ...o, sign: heard.get(n.id) } : o);
      }
      book = keep;
    }
    markNext = { place, clef }; nextAt = place;                // the next pressed key fills the new space
    change({ notes, chords: s.chords.map(shift), ...(below ? { lines: Math.max(1, page.lines + below) } : {}) });
    reveal(lineOf(place));
  }
  function spaceButton(by) {                                   // the buttons work on the box being typed in, or on the place that was clicked
    const d = document.activeElement?.dataset, tile = d?.row !== undefined ? sheet().tiles[d.row]?.[d.col] : null, n = tile && noteOf(tile);
    if (n) return space({ place: placeOf(n), clef: n.staff }, by);
    if (tile) return say("Put this blob on the staff first. Then you can add a space in front of it.");
    if (mark) return space(mark, by);
    say(by > 0 ? `Click the ${noun()} that must move first. The space goes in front of it.` : `Click the space, or the ${noun()} after it, first.`);
  }
  for (const b of document.querySelectorAll("[data-space]")) {
    b.addEventListener("pointerdown", e => e.preventDefault());                            // keep the cursor in its box
    b.addEventListener("click", () => { closeChord(true); spaceButton(Number(b.dataset.space)); });
  }

  /* Every row of the list has its own staff (or more than one, if it is longer than a staff). Only in Notes only. */
  const perStaff = () => SETUP.sheet.notesPerStaff, staffOf = n => Math.floor(n.place / perStaff());
  const staffCount = r => Math.max(1, ...group(r).map(row => Math.ceil((row.filter(t => !noteOf(t)).length + new Set(placedIn(row).map(placeOf)).size) / perStaff())));      // blobs of one chord share a place      // for all the rows of that staff
  const placedIn = row => row.map(noteOf).filter(Boolean);
  function rowLine(r) {                                        // the staff a row starts on: where its blobs already are, or the first one after the rows above it
    const f = facts();
    if (!f.lines || f.size !== perStaff()) {
      let next = 0;
      f.lines = []; f.size = perStaff();
      for (let i = 0; i < sheet().tiles.length; i += step()) {
        const own = placedIn(group(i).flat()).map(staffOf), start = own.length ? Math.min(...own) : next;
        f.lines.push(start);
        next = Math.max(next, start + staffCount(i), ...own.map(l => l + 1));
      }
      f.lines.push(next);
    }
    return f.lines[Math.min(first(r) / step(), f.lines.length - 1)];
  }
  function rowEnd(r) {                                         // the number of staves used up to the end of this row
    const row = group(r).flat(), own = placedIn(row);
    return row.length && own.length === row.length ? Math.max(...own.map(staffOf)) + 1 : rowLine(r) + staffCount(r);
  }
  function tilePlace(tile, clef) {                             // where a typed note goes when it is placed with a key
    const r = sheet().tiles.findIndex(row => row.some(t => t.id === tile.id)), row = sheet().tiles[r], before = placedIn(row.slice(0, row.findIndex(t => t.id === tile.id))).at(-1);
    const taken = new Set(sheet().notes.filter(n => n.staff === clef).map(placeOf));
    let line = rowLine(r), p = before ? before.place + 1 : line * perStaff();
    if (!before && !placedIn(row).length) for (;; line++) {     // a new row starts after anything that is already on its staff
      const on = sheet().notes.filter(n => n.staff === clef && staffOf(n) === line).map(placeOf);
      p = on.length ? Math.max(...on) + 1 : line * perStaff();
      if (p < (line + 1) * perStaff()) break;
    }
    while (taken.has(p)) p++;
    return p;
  }
  function lowCut(row, cut) {                                  // the bass notes from the same place on go along to the new staff
    const own = placedIn(cut).map(placeOf), low = sheet().pairs && !lowAt(row) ? sheet().tiles[row + 1] : [], at = own.length ? low.findIndex(t => noteOf(t)?.place >= Math.min(...own)) : -1;
    return at < 0 ? [] : low.slice(at);
  }
  function splitStaff(row, cut) {                              // Enter: the notes after the cursor move to a new staff, and the staves below make room
    const s = sheet(), size = perStaff(), ids = new Set([...cut, ...lowCut(row, cut)].map(t => t.id)), moving = s.notes.filter(n => ids.has(n.tile)), kept = placedIn(s.tiles[row].filter(t => !ids.has(t.id))).map(staffOf);
    const line = kept.length ? Math.max(...kept) : rowLine(row) + staffCount(row) - 1, from = Math.min(...moving.map(placeOf));
    const follows = n => ids.has(n.tile) || (n.text !== undefined && staffOf(n) === line && n.place >= from);
    const room = moving.length ? Math.ceil((Math.max(...moving.map(placeOf)) - from + 1) / size) : 1;
    const by = [...s.notes, ...s.chords].some(n => !follows(n) && staffOf(n) > line && staffOf(n) <= line + room) ? room * size : 0;
    const move = n => follows(n) ? { ...n, place: n.place - from + (line + 1) * size } : staffOf(n) > line ? { ...n, place: n.place + by } : n;
    return { notes: s.notes.map(move), chords: s.chords.map(move) };
  }
  function closeStaff(row) {                                   // an empty row is taken away: the staves below move up, if its staff is empty too
    const s = sheet(), line = rowLine(row), all = [...s.notes, ...s.chords];
    if (first(row) + step() >= s.tiles.length || all.some(n => staffOf(n) === line)) return s;
    const move = n => staffOf(n) > line ? { ...n, place: n.place - perStaff() } : n;
    return { notes: s.notes.map(move), chords: s.chords.map(move) };
  }
  const clefFor = t => t && lowAt(rowOf(t.id)) ? "bass" : staves()[0];                      // the staff that a typed note belongs to
  const waitingNote = () => M().noteList ? sheet().tiles.flat().find(t => !sheet().notes.some(n => n.tile === t.id)) : undefined;
  function afterPlacing(tile) {                                // when a row is finished, the list and the staff move on to the next row
    const next = waitingNote();
    if (!tile || !next || rowOf(next.id) === rowOf(tile)) return;
    nextAt = null; draw();
    showBox(rows.querySelector(`[data-tile="${next.id}"]`));
    reveal(lineOf(keyPlace(clefFor(next))));
  }

  function goTo(row, col) { const other = row !== box.row; box = { row, col }; justTyped = false; drawRows(); focusBox(); if (other) reveal(rowLine(row)); }
  function showBox(el) {                                       // scrolls the list itself, so this box can be seen
    if (!el) return;
    const start = el.getBoundingClientRect().top - rows.getBoundingClientRect().top + rows.scrollTop, top = start - 4, bottom = start + el.offsetHeight + 4;
    if (top < rows.scrollTop) rows.scrollTop = top; else if (bottom > rows.scrollTop + rows.clientHeight) rows.scrollTop = bottom - rows.clientHeight;
  }
  function focusBox() {
    const el = rows.querySelector(`input[data-row="${box.row}"][data-col="${box.col}"]`);
    if (!el) return;
    el.focus({ preventScroll: true }); el.setSelectionRange(1, 1);
    showBox(el.parentElement);
  }
  function typeKey(ch) {
    const { row, col } = box, list = sheet().tiles[row], tile = list[col];
    const sign = { "#": 1, "♯": 1, "♭": -1, n: 0, N: 0, "♮": 0 }[ch] ?? (ch === "b" && tile && tile.sign === null && justTyped ? -1 : undefined);
    if (sign !== undefined) return setBoxSign(sign);
    if (/^\s$/.test(ch)) return tile ? goTo(row, col + 1) : undefined;
    if (!/^[A-Ga-g]$/.test(ch)) return say(`"${ch}" is not a note. Use the letters A to G.`);
    const letter = ch.toUpperCase();
    if (!tile) return editRows(t => t[row].push(newTile(letter)), { row, col }, true);
    if (justTyped) return editRows(t => t[row].splice(col + 1, 0, newTile(letter)), { row, col: col + 1 }, true);
    editRows(t => t[row][col] = { ...tile, letter, sign: null }, { row, col }, true);   // typing over a note changes it, on the staff too
  }
  function setBoxSign(sign, toggle = false) {
    const { row } = box, list = sheet().tiles[row] || [], col = list[box.col] ? box.col : list.length - 1;
    if (!list[col]) { say("Type a letter first, then the sign."); return focusBox(); }
    editRows(t => t[row][col].sign = toggle && list[col].sign === sign ? null : sign, { row, col }, true);
  }
  function backspace() {
    const { row, col } = box, list = sheet().tiles[row], tile = list[col];
    if (tile?.sign !== null && tile) return editRows(t => t[row][col].sign = null, { row, col }, true);
    if (tile) return editRows(t => t[row].splice(col, 1), { row, col: justTyped && col ? col - 1 : col }, justTyped && col > 0);
    if (col) return editRows(t => t[row].splice(col - 1, 1), { row, col: col - 1 });
    if (!row) return;
    if (lowAt(row)) return goTo(row - 1, sheet().tiles[row - 1].length);
    const up = row - step(), end = sheet().tiles[up].length;
    if (group(row).flat().length) return goTo(up, end);        // its bass row still has notes
    editRows(t => t.splice(row, step()), { row: up, col: end }, false, closeStaff(row));
  }
  rows.addEventListener("click", e => {
    const d = e.target.closest("[data-gap]")?.dataset;
    if (d) { setMark(Number(d.gap), d.clef); reveal(lineOf(Number(d.gap))); }
  });
  function setMark(place, clef) { mark = { place, clef }; nextAt = place; message = ""; draw(); }
  rows.addEventListener("focusin", e => {
    const d = e.target.dataset;
    if (d.row !== undefined && (Number(d.row) !== box.row || Number(d.col) !== box.col)) { const other = Number(d.row) !== box.row; box = { row: Number(d.row), col: Number(d.col) }; justTyped = false; if (other) reveal(rowLine(box.row)); }
  });
  rows.addEventListener("input", e => {
    if (e.target.dataset.row === undefined) return;
    const text = e.target.value.replaceAll(EMPTY, "");
    if (e.target.value === "") return backspace();
    e.target.value = EMPTY;
    for (const ch of text) typeKey(ch);
    focusBox();
  });
  rows.addEventListener("paste", e => {                        // a whole list can be pasted in
    if (e.target.dataset.row === undefined) return;
    e.preventDefault();
    const pasted = readList(e.clipboardData.getData("text")).map(r => r.filter(t => t.letter)).filter(r => r.length);
    if (!pasted.length) return say("There are no notes in what you pasted.");
    const { row, col } = box, first = newTile("C").id;
    let id = first;
    const fresh = pasted.map(r => r.map(t => ({ id: id++, letter: t.letter, sign: t.sign })));
    editRows(t => { t[row].splice(col + (t[row][col] ? 1 : 0), 0, ...fresh[0]); fresh.slice(1).forEach((f, i) => { const to = row + (i + 1) * step(); if (lowAt(row)) { if (!t[to]) t.push([], []); t[to].push(...f); } else t.splice(to, 0, f, ...(step() === 2 ? [[]] : [])); }); },
      { row: row + (fresh.length - 1) * step(), col: (fresh.length > 1 ? lowAt(row) ? (sheet().tiles[row + (fresh.length - 1) * 2] || []).length : 0 : col) + fresh.at(-1).length });
  });
  rows.addEventListener("keydown", e => {
    if (e.target.dataset.row === undefined) return;
    if (e.ctrlKey && e.key === "Enter") { e.preventDefault(); return placeByKey(sheet().tiles[box.row][box.col]); }
    if (e.ctrlKey || e.metaKey) return;
    const { row, col } = box, all = sheet().tiles, list = all[row], done = () => e.preventDefault();
    if (e.key === "Tab" && !e.shiftKey && list[col]) { done(); goTo(row, col + 1); }
    else if (e.key === "Tab" && e.shiftKey && col) { done(); goTo(row, col - 1); }
    else if (e.key === "Enter") { done(); 
      const by = step(), cut = list[col] ? col + 1 : col;
      if (lowAt(row)) return all[row + 2] ? goTo(row + 2, all[row + 2].length) : editRows(t => t.push([], []), { row: row + 2, col: 0 });     // from bass row to bass row
      const lower = new Set(lowCut(row, list.slice(cut)).map(t => t.id));
      editRows(t => {                                          // the bass row under this one is cut at the same place
        const right = t[row].splice(cut);
        if (by === 1) return t.splice(row + 1, 0, right);
        const under = t[row + 1]; t[row + 1] = under.filter(x => !lower.has(x.id));
        t.splice(row + 2, 0, right, under.filter(x => lower.has(x.id)));
      }, { row: row + by, col: 0 }, false, splitStaff(row, list.slice(cut)));
    }
    else if (e.key === "Backspace") { done(); backspace(); }
    else if (e.key === "Delete" && list[col]) { done(); editRows(t => t[row].splice(col, 1), { row, col }); }
    else if (e.key === "Insert" && list[col]) { done(); justTyped = true; say(`The next letter goes in after this ${tileText(list[col])}.`); }
    else if (e.key === "ArrowRight") { done(); if (list[col]) goTo(row, col + 1); else if (all[row + 1]) goTo(row + 1, 0); }
    else if (e.key === "ArrowLeft") { done(); if (col) goTo(row, col - 1); else if (row) goTo(row - 1, all[row - 1].length); }
    else if (e.key === "ArrowDown" && all[row + 1]) { done(); goTo(row + 1, Math.min(col, all[row + 1].length)); }
    else if (e.key === "ArrowUp" && row) { done(); goTo(row - 1, Math.min(col, all[row - 1].length)); }
  });
  for (const b of document.querySelectorAll("[data-sign]")) {
    b.addEventListener("pointerdown", e => e.preventDefault());                            // keep the cursor in its box
    b.addEventListener("click", () => editChord ? chordSign(Number(b.dataset.sign)) : setBoxSign(Number(b.dataset.sign), true));   // while a chord is being typed, the sign goes into the chord
  }

  /* Takes away the row with the cursor in it, with its blobs. If nothing is left on that staff, the staff and its chords go too. */
  function deleteRow() {
    if (document.activeElement?.dataset?.row === undefined) return say("Click a box in the row that must go. Then press Delete row.");
    const s = sheet(), row = box.row, by = step(), start = first(row), ids = new Set(s.tiles[row].map(t => t.id)), whole = !group(row).flat().some(t => !ids.has(t.id));
    const mine = new Set(placedIn(s.tiles[row]).map(staffOf)), others = new Set(s.notes.filter(n => !ids.has(n.tile)).map(staffOf));
    if (!whole) return editRows(t => { t[row] = []; }, { row, col: 0 });
    const left = s.tiles.length - by, to = left ? Math.min(start, left - by) + row - start : row;
    editRows(t => { t.splice(start, by); if (!t.length) t.push(...Array.from({ length: by }, () => [])); }, { row: to, col: left ? s.tiles[to < start ? to : to + by].length : 0 }, false,
      { notes: s.notes, chords: s.chords.filter(c => others.has(staffOf(c)) || !mine.has(staffOf(c))) });
  }
  $("deleterow").addEventListener("pointerdown", e => e.preventDefault());                  // keep the cursor in its box
  $("deleterow").addEventListener("click", deleteRow);
  function fitHelp() {                                         // the instructions stand next to the rows, if a full row of blobs still fits
    const full = 44 + (perStaff() + 1) * 54 + 24, room = $("list").clientWidth - 2 * parseFloat(getComputedStyle($("list")).paddingLeft) - full - 24;
    $("listmain").style.flexBasis = full + "px";
    $("help").hidden = !SETUP.tools.help || room < SETUP.tools.helpWidth;
  }

  function drawRows() {
    const open = M().noteList;
    $("list").hidden = !open;
    if (!open) return;
    fitHelp();
    const used = new Set(sheet().notes.map(n => n.tile)), typingHere = document.activeElement?.dataset?.row !== undefined, scroll = rows.scrollTop;
    const input = (r, c, name) => `<input data-row="${r}" data-col="${c}" value="${EMPTY}" aria-label="${name}" autocomplete="off" autocapitalize="characters" spellcheck="false">`;
    const clefMark = low => `<svg class="clef" viewBox="${low ? "0 -280 720 900" : "0 -1120 680 1780"}" aria-hidden="true"><path d="${SYMBOLS[low ? "bass" : "treble"].path}" transform="scale(1 -1)" fill="currentColor"/></svg>`;
    const gaps = new Map();                                    // the open places in front of a blob, on its own staff, less the typed notes that still have to go there
    for (const row of sheet().tiles) {
      let from = 0, waiting = 0;
      for (const t of row) {
        const n = noteOf(t);
        if (!n) { waiting++; continue; }
        const start = Math.max(from, staffOf(n) * perStaff()) + waiting;
        gaps.set(t.id, Array.from({ length: Math.max(0, n.place - start) }, (_, i) => { const p = start + i; return `<button class="space${mark?.place === p && mark.clef === n.staff ? " here" : ""}" data-gap="${p}" data-clef="${n.staff}" tabindex="-1" aria-label="Space" title="Space. Click it, then add or remove a space"></button>`; }).join(""));
        from = n.place + 1; waiting = 0;
      }
    }
    rows.innerHTML = sheet().tiles.map((row, r) => `<div class="phrase${sheet().pairs ? lowAt(r) ? " two low" : " two" : ""}" data-line="${rowLine(r) + 1}" role="group" aria-label="${lowAt(r) ? "Bass notes" : sheet().pairs ? "Treble notes" : "Notes"} for staff ${rowLine(r) + 1}">${sheet().pairs ? clefMark(lowAt(r)) : ""}${row.map((t, c) => {
      const label = tileText(t), name = escape(label), on = used.has(t.id);
      return (gaps.get(t.id) || "") + `<span class="box ${on ? "used" : "blob"}" ${on ? "" : `data-tile="${t.id}"`} data-label="${name}" style="background:${on ? C.placed : C.head}">`
        + `<svg viewBox="-22 -22 44 44" aria-hidden="true">${richText(0, 0, label, fitSize(label, 24, 38), on ? C.placedLetter : C.letter)}</svg>${input(r, c, `${name}, ${on ? "on the staff" : "drag to the staff, or press Ctrl and Enter"}`)}</span>`;
    }).join("")}<span class="box">${input(r, row.length, "Next note")}</span></div>`).join("");
    rows.scrollTop = scroll;
    if (typingHere) focusBox();
  }

  /* ---- layout: where everything sits ---- */
  function layout(client = svg.parentElement.clientWidth, tight = !library.open) {
    const m = M(), clefs = staves(), key = sheet().key, digits = m.bars ? sheet().time.split("/") : [];
    const headSpace = gap * 3.4 + Math.abs(key) * S.signSpace * gap + (key ? gap * 0.5 : 0);
    const timeWidth = m.bars ? gap * (0.6 + 0.76 * S.timeSize * Math.max(...digits.map(d => d.length))) : 0;
    const padBar = m.bars ? gap * S.barPadding * 2 : 0;
    const first = S.sideMargin + headSpace + timeWidth + (m.bars ? S.timeSpace * gap : 0);
    const least = (m.bars ? perBar() : SETUP.sheet.notesPerStaff) * m.placeWidth + padBar;       // one bar, or one whole staff of blobs
    const size = tight ? S.playSize : S.size, width = Math.max(client / size, first + least + S.sideMargin), zoom = client / width;   // a narrow screen shrinks the sheet to fit one bar
    const right = width - S.sideMargin;
    const perLine = m.bars ? S.barsPerLine || Math.max(1, Math.floor((right - first) / least)) : SETUP.sheet.notesPerStaff;
    const used = Math.max(0, ...sheet().notes.concat(sheet().chords).map(n => 1 + Math.floor(placeOf(n) / perBar())));
    const needed = Math.max(1, Math.ceil((tight ? used : m.bars ? Math.max(sheet().short ? 1 : SETUP.sheet.bars, used) : used) / perLine),
      tight || !m.noteList || !sheet().tiles.flat().length ? 0 : rowEnd(sheet().tiles.length - 1));   // each typed row has a staff
    const lines = tight ? needed : Math.max(needed, sheet().lines);                        // staves the user added stay, filled or not
    /* Each line takes only the height its own notes and chords need. */
    const lineOfNote = n => Math.floor(placeOf(n) / perBar() / perLine);
    const starts = [0], tops = [], between = [];               // between = the space from treble to bass on each line; it grows where low treble and high bass notes need it
    for (let l = 0; l < lines; l++) {
      const here = sheet().notes.filter(n => lineOfNote(n) === l), reach = (clef, f) => here.filter(n => n.staff === clef).map(n => f(stepFromPitch(n.pitch, clef)));
      const high = Math.max(8, ...reach(clefs[0], s => m.stems && s < N.stemDownFrom ? s + N.stemLength * 2 : s + 1));
      const low = Math.min(0, ...reach(clefs.at(-1), s => m.stems && s >= N.stemDownFrom ? s - N.stemLength * 2 : s - 1));
      const chords = K.show && (!tight || sheet().chords.some(c => lineOfNote(c) === l));   // while editing there is always room to add a chord
      const above = Math.max(1.8, (high - 8) / 2 + (chords ? K.space + K.size * 1.7 / gap : 0.6)), below = Math.max(S.lineSpace, -low / 2 + 0.7);
      const under = Math.max(0, ...reach(clefs[0], s => -(m.stems && s >= N.stemDownFrom ? s - N.stemLength * 2 : s) / 2)), over = Math.max(0, ...reach(clefs.at(-1), s => ((m.stems && s < N.stemDownFrom ? s + N.stemLength * 2 : s) - 8) / 2));
      between.push(clefs.length > 1 ? Math.max(S.pianoGap, under + over + m.headHeight + 0.1) : 0);
      tops.push(starts[l] + above * gap);
      starts.push(tops[l] + (clefs.length > 1 ? 4 + between[l] : 0) * gap + (4 + below) * gap);
    }
    const barWidth = Math.min((right - first) / perLine, m.widestPlace || Infinity);
    return { clefs, digits, width, zoom, right, perLine, lines, needed, starts, padBar, headSpace, timeWidth, first, barWidth,
      height: starts[lines],
      bottom: (line, clef) => tops[line] + clefs.indexOf(clef) * (4 + between[line]) * gap + 4 * gap,
      barX: col => first + col * barWidth };
  }
  const xOf = place => {
    const bar = Math.floor(place / perBar()), room = page.barWidth - page.padBar;
    return page.barX(bar % page.perLine) + page.padBar / 2 + (place % perBar() + 0.5) * room / perBar();
  };
  const lineOf = place => Math.floor(place / perBar() / page.perLine);
  const allPlaces = () => page.lines * page.perLine * perBar();

  function freePlace(wanted, clef, ignoreId) {                 // nearest open place to the one wanted
    const taken = new Set(sheet().notes.filter(n => n.id !== ignoreId && n.staff === clef).map(placeOf));
    for (let d = 0; d < allPlaces(); d++)
      for (const p of [wanted + d, wanted - d]) if (p >= 0 && p < allPlaces() && !taken.has(p)) return p;
    return -1;
  }
  function placeAt(x, y) {
    const next = page.starts.findIndex(s => s > y);
    let line = next < 0 ? page.lines - 1 : Math.max(0, next - 1);
    if (drag && drag.line < page.lines) {                      // a dragged note stays with its staff line until it is clearly on another one
      const reach = (off / 2 + 0.2) * gap;
      if (y > page.bottom(drag.line, page.clefs[0]) - 4 * gap - reach && y < page.bottom(drag.line, page.clefs.at(-1)) + reach) line = drag.line;
    }
    if (drag) drag.line = line;
    const col = Math.max(0, Math.min(page.perLine - 1, Math.floor((x - page.first) / page.barWidth)));
    const beat = Math.max(0, Math.min(perBar() - 1, Math.floor((x - page.barX(col) - page.padBar / 2) / ((page.barWidth - page.padBar) / perBar()))));
    return { line, place: (line * page.perLine + col) * perBar() + beat };
  }
  function stepsOf(letter, clef) {                             // every step where this letter sits
    const out = [];
    for (let s = lowest; s <= highest; s++) if (LETTER_ORDER[pitchFromStep(s, clef) % 7] === letter) out.push(s);
    return out;
  }
  function target(x, y) {                                      // pointer position -> where the dragged thing would land
    const spare = (off / 2) * gap;                             // the highest and lowest notes may reach past the edge of the sheet
    if (x < 0 || y < -spare || x > page.width || y > page.height + spare) return null;
    const { line, place } = placeAt(x, y);
    if (drag.kind === "chord") return { place, line };
    const middle = c => page.bottom(line, c) - 2 * gap;
    const clef = page.clefs.reduce((a, b) => Math.abs(y - middle(b)) < Math.abs(y - middle(a)) ? b : a);
    const raw = (page.bottom(line, clef) - y) / half;
    const step = drag.letter ? stepsOf(drag.letter, clef).reduce((a, b) => Math.abs(b - raw) < Math.abs(a - raw) ? b : a) : clamp(stepFromHeight(page.bottom(line, clef), y, gap));
    const pitch = pitchFromStep(step, clef), twice = sheet().notes.some(n => n.id !== drag.id && n.staff === clef && n.pitch === pitch && placeOf(n) === place);
    const spot = twice ? freePlace(place, clef, drag.id) : place;       // above or below another note it joins that note as a chord; on top of the same note it goes to the nearest open place
    return spot < 0 ? null : { staff: clef, ...noteAt(spot), pitch, sign: drag.sign ?? null };
  }

  /* ---- drawing ---- */
  const symbol = (name, x, y, unit) => `<path data-symbol="${name}" d="${SYMBOLS[name].path}" fill="${C.signs}" transform="translate(${x} ${y}) scale(${unit} ${-unit})"/>`;
  const stroke = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.staff}" stroke-width="${w}"/>`;

  function staffStart(clef, key, x, b, g) {                    // clef and key signature; also used by the chart
    const unit = g * 4 / 1000, signs = key >= 0 ? "sharp" : "flat";
    return symbol(clef, x + g * 0.4, b - CLEFS[clef].symbolStep * g / 2, unit * S.clefSize)
      + keySteps(key, clef).map((s, i) => symbol(signs, x + g * (3.5 + i * S.signSpace), b - s * g / 2, unit)).join("");
  }
  /* Words with a sharp, flat or natural in them: the letters are text, the signs are drawn as real music signs,
     raised a little and kept tight against the letter. */
  const ruler = document.createElement("canvas").getContext("2d");
  const textWidth = (t, size) => { ruler.font = `800 ${size}px Figtree, "Segoe UI", sans-serif`; return ruler.measureText(t).width; };
  function richParts(text, size) {
    const unit = size * N.signSize / 700, space = size * 0.05;
    return text.split(/([♯♭♮])/).filter(Boolean).map(t => {
      const name = { "♯": "sharp", "♭": "flat", "♮": "natural" }[t];
      return { t, name, unit, width: name ? SYMBOLS[name].width * unit + space * 2 : textWidth(t, size), space };
    });
  }
  const richWidth = (text, size) => richParts(text, size).reduce((w, p) => w + p.width, 0);
  const fitSize = (text, size, room) => Math.min(size, size * room / richWidth(text, size));   // long names such as Sol are made smaller to fit
  function richText(x, y, text, size, colour) {
    let at = x - richWidth(text, size) / 2;
    return `<g class="label" data-label="${escape(text)}">` + richParts(text, size).map(p => {
      const left = at; at += p.width;
      return p.name ? `<path d="${SYMBOLS[p.name].path}" fill="${colour}" transform="translate(${left + p.space} ${y - size * (p.name === "flat" ? N.signRaise - 0.1 : N.signRaise)}) scale(${p.unit} ${-p.unit})"/>`
        : `<text x="${left}" y="${y}" dy=".36em" font-size="${size}" fill="${colour}">${escape(p.t)}</text>`;
    }).join("") + `</g>`;
  }
  function headShape(x, y, colour, label = "", edge = "") {
    const m = M(), w = m.headWidth * gap, h = m.headHeight * gap;
    return (m.head === "square"
      ? `<rect class="head" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="${colour}" ${edge}/>`
      : `<ellipse class="head" cx="${x}" cy="${y}" rx="${w / 2}" ry="${h / 2}" transform="rotate(${m.headTilt} ${x} ${y})" fill="${colour}"/>`)
      + (label ? richText(x, y, label, fitSize(label, label.length > 1 ? N.longLetterSize : N.letterSize, w * 0.9), C.letter) : "");
  }
  function noteShape(x, b, s, label, colour) {
    const y = b - s * half, led = N.ledgerWidth * gap / 2, down = s >= N.stemDownFrom, stemX = x + (down ? -1 : 1) * (M().headWidth * half - N.stemWidth / 2 - 0.5);
    return ledgerSteps(s).map(l => stroke(x - led, b - l * half, x + led, b - l * half, S.lineWidth)).join("")
      + (M().stems ? `<line x1="${stemX}" x2="${stemX}" y1="${y}" y2="${y + (down ? 1 : -1) * N.stemLength * gap}" stroke="${colour}" stroke-width="${N.stemWidth}"/>` : "")
      + headShape(x, y, colour, label, `stroke="${C.edge}" stroke-width="1.5"`);
  }
  function signOf(n) {                                         // the sharp, flat or natural this note really has
    if (n.sign !== null && n.sign !== undefined) return n.sign;
    if (M().bars && M().signLasts === "bar") {                 // an earlier sign in the same bar still counts
      const bar = Math.floor(n.start / ticks());
      const before = sheet().notes.filter(o => o.id !== n.id && o.staff === n.staff && o.pitch === n.pitch && Number.isInteger(o.sign) && o.start < n.start && Math.floor(o.start / ticks()) === bar);
      if (before.length) return before.reduce((a, b) => b.start > a.start ? b : a).sign;
    }
    return signFromKey(n.pitch, sheet().key);
  }
  /* Neighbours in a chord, such as C and D, cannot stand on top of each other: the upper one moves aside. */
  function besideOf(n) {
    const p = placeOf(n), there = new Set(sheet().notes.filter(o => o.id !== n.id && o.staff === n.staff && !(drag?.moved && o.id === drag.id) && placeOf(o) === p).map(o => o.pitch));
    let run = 0;
    while (there.has(n.pitch - run - 1)) run++;
    return run % 2 ? M().headWidth * gap : 0;
  }
  const noteX = n => xOf(placeOf(n)) + besideOf(n);
  const shape = (n, colour) => { const p = placeOf(n); return noteShape(noteX(n), page.bottom(lineOf(p), n.staff), stepFromPitch(n.pitch, n.staff), noteLabel(n.pitch, signOf(n), sheet().key, N), colour); };
  const spoken = n => { const name = nameFromPitch(n.pitch), s = signOf(n); return name[0] + (s ? SIGNS[s] : "") + name.slice(1); };

  function chordY(line) {                                      // one height per line, clear of the highest note on it
    const clef = page.clefs[0], steps = sheet().notes.filter(n => n.staff === clef && lineOf(placeOf(n)) === line).map(n => {
      const s = stepFromPitch(n.pitch, clef); return M().stems && s < N.stemDownFrom ? s + N.stemLength * 2 : s + 1; });
    return page.bottom(line, clef) - Math.max(8, ...steps) * half - K.space * gap - K.size * 0.8;
  }
  function chordShape(x, y, text, colour) {
    const w = Math.max(K.size * 1.5, richWidth(text, K.size) + K.size * 0.7), h = K.size * 1.5;
    return (K.boxed && text !== "N.C." ? `<rect class="box" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" fill="${C.letter}" stroke="${colour}" stroke-width="1.5"/>` : `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" fill="transparent"/>`)
      + richText(x, y, text, K.size, colour);
  }

  function staffLine(l) {                                      // the empty staff of one line: lines, clefs, key, time, bars, brace
    const { clefs, right, perLine } = page;
    let out = "";
    for (const c of clefs) {
      const b = page.bottom(l, c);
      for (let s = 0; s <= 8; s += 2) out += stroke(S.sideMargin, b - s * half, right, b - s * half, S.lineWidth);
      out += staffStart(c, sheet().key, S.sideMargin, b, gap);
      if (!l) page.digits.forEach((number, row) => {           // the time signature is shown once, on the first line
        const high = S.timeSize * gap, middle = b - (row ? 2 : 6) * half;
        out += `<text class="time" x="${S.sideMargin + page.headSpace + page.timeWidth / 2}" y="${middle + high / 2}" text-anchor="middle" font-size="${high / 0.676}" style="font-family:${S.timeFont.replace(/"/g, "'")};font-weight:${S.timeWeight}" fill="${C.signs}">${number}</text>`;
      });
    }
    const y1 = page.bottom(l, clefs[0]) - 4 * gap, y2 = page.bottom(l, clefs.at(-1));
    if (M().bars) for (let col = 1; col <= perLine; col++) out += `<g class="bar">${stroke(page.barX(col), y1, page.barX(col), y2, S.barLineWidth)}</g>`;
    if (clefs.length > 1) {                                    // the brace that joins a piano staff
      const x = S.sideMargin, m = (y1 + y2) / 2, g = gap;
      out += stroke(x, y1, x, y2, S.barLineWidth)
        + `<path d="M${x - 5} ${y1}C${x - g * .95} ${y1 + g * 2} ${x - g * .1} ${m - g * 1.6} ${x - g * .8} ${m}C${x - g * .1} ${m + g * 1.6} ${x - g * .95} ${y2 - g * 2} ${x - 5} ${y2}C${x - g * .6} ${y2 - g * 2} ${x + g * .12} ${m + g * 1.6} ${x - g * .8} ${m}C${x + g * .12} ${m - g * 1.6} ${x - g * .6} ${y1 + g * 2} ${x - 5} ${y1}Z" fill="${C.staff}"/>`;
    }
    return out;
  }

  function songLines(song, mode = "notes", look) {                 // a sheet of any song, as one picture per line, for the songs page, for printing and for Play view
    const keep = [book, page];
    book = { ...song, mode };
    page = layout(0, true); look?.();
    const out = Array.from({ length: page.lines }, (_, l) => {
      const here = n => lineOf(placeOf(n)) === l;
      return `<svg class="line" viewBox="0 ${page.starts[l]} ${page.width} ${page.starts[l + 1] - page.starts[l]}" aria-hidden="true">${staffLine(l)}`
        + sheet().notes.filter(here).map(n => shape(n, C.head)).join("")
        + (K.show ? sheet().chords.filter(here).map(c => chordShape(xOf(placeOf(c)), chordY(l), c.text, C.head)).join("") : "") + `</svg>`;
    });
    [book, page] = keep;
    return out;
  }

  let rowsOf = null;                                           // the sheet that the list was drawn for
  function draw() {
    heldKey = null;
    if (playing && (showSongs || showSetup || playing.sheet !== sheet())) stopSong();          // the song was changed or left
    document.body.classList.toggle("songs", showSongs);
    document.body.classList.toggle("setup", showSetup);
    document.body.classList.toggle("pdf", !!book.pdf && !showSongs && !showSetup);
    $("pagename").textContent = showSetup ? "Setup" : "My songs";
    $("setup").textContent = showSetup ? "Back to the song" : "Setup";
    document.body.classList.toggle("closed", !library.open);
    $("songs").textContent = showSongs ? "Back to the song" : "Songs";
    if (showSetup) return drawSetup();
    if (showSongs) return drawSongs();
    if (book.pdf) return drawPdf();
    $("fullpage").disabled = false;
    page = layout();
    const { clefs, lines } = page, bars = M().bars, key = sheet().key;
    svg.setAttribute("viewBox", `0 0 ${page.width} ${page.height}`);
    svg.style.height = page.height * page.zoom + "px";
    let out = "";
    for (let l = 0; l < lines; l++) out += staffLine(l);
    if (library.open && M().noteList) for (let l = 0; l < lines; l++)                      // the same number stands in front of the typed row for this staff; not shown while playing or in print
      out += `<text class="number" x="${S.sideMargin / 2 - 3}" y="${page.bottom(l, clefs[0]) - (clefs.length > 1 ? 4.2 : 2) * gap}" dy=".36em" text-anchor="middle" font-size="${S.numberSize}" fill="${C.placedLetter}">${l + 1}</text>`;
    if (library.open && library.keys && SETUP.keyboard.press && !drag) {                   // a small arrow under the place where the next pressed key lands
      const p = Math.min(keyPlace(mark && nextAt === mark.place ? mark.clef : undefined), allPlaces() - 1), x = xOf(p), y = page.bottom(lineOf(p), clefs.at(-1)) + gap * 1.9;
      out += `<path class="next" d="M${x - 8} ${y}L${x} ${y - 11}L${x + 8} ${y}Z" fill="${C.dragging}"/>`;
    }
    if (library.open && mark && !drag && mark.place < allPlaces()) {                       // the place that was clicked
      const l = lineOf(mark.place), w = Math.min(M().placeWidth, page.barWidth - page.padBar) - 4, over = editing.spaceMoves === "both" ? clefs : [mark.clef];
      const y = page.bottom(l, over[0]) - 4.6 * gap;
      out += `<rect class="mark" x="${xOf(mark.place) - w / 2}" y="${y}" width="${w}" height="${page.bottom(l, over.at(-1)) + 0.6 * gap - y}" rx="6" fill="${C.dragging}" fill-opacity=".1" stroke="${C.dragging}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
    }
    if (drag?.letter && drag.at) {                             // show every place this letter can go
      const p = placeOf(drag.at), l = lineOf(p);
      for (const c of clefs) for (const s of stepsOf(drag.letter, c).filter(s => s >= -off && s <= 8 + off)) out += `<g class="guide" opacity=".22">${headShape(xOf(p), page.bottom(l, c) - s * half, C.dragging)}</g>`;
    }
    for (const n of [...sheet().notes].sort((a, b) => placeOf(a) - placeOf(b))) {
      if (drag?.moved && drag.kind === "note" && drag.id === n.id) continue;
      const p = placeOf(n), x = noteX(n), y = page.bottom(lineOf(p), n.staff) - stepFromPitch(n.pitch, n.staff) * half, w = sheet().notes.some(o => o !== n && o.staff === n.staff && placeOf(o) === p) ? M().headWidth * gap : M().placeWidth;
      out += `<g class="note" data-id="${n.id}" data-staff="${n.staff}" tabindex="0" role="button" aria-label="${spoken(n)}, ${bars ? `quarter note, bar ${Math.floor(p / perBar()) + 1}` : `blob ${p + 1}`}. Arrow keys move it, hash, b and n change the sign, Delete removes it, Space adds a space in front of it, Shift and Space removes one.">`
        + `<rect class="hit" x="${x - w / 2}" y="${y - gap * (w < M().placeWidth ? .5 : .9)}" width="${w}" height="${gap * (w < M().placeWidth ? 1 : 1.8)}" rx="6" fill="transparent"/>${shape(n, C.head)}</g>`;
    }
    if (K.show) for (const c of sheet().chords) {
      if ((drag?.moved && drag.kind === "chord" && drag.id === c.id) || editChord?.id === c.id) continue;
      out += `<g class="chord" data-chord="${c.id}" tabindex="0" role="button" aria-label="Chord ${escape(c.text)}. Enter changes it, Delete removes it.">${chordShape(xOf(placeOf(c)), chordY(lineOf(placeOf(c))), c.text, C.head)}</g>`;
    }
    if (drag?.at) out += drag.kind === "chord" ? chordShape(xOf(drag.at.place), chordY(drag.at.line), drag.text || "+", C.dragging) : shape(drag.at, C.dragging);
    const a = document.activeElement?.dataset, focused = a?.id ? `[data-id="${a.id}"]` : a?.chord ? `[data-chord="${a.chord}"]` : "";
    svg.innerHTML = out;
    if (focused) svg.querySelector(focused)?.focus({ preventScroll: true });

    $("tools").innerHTML = `${SETUP.tools.title} ${chevron(library.open)}`; $("tools").setAttribute("aria-expanded", library.open);
    $("undo").disabled = !past().undo.length; $("redo").disabled = !past().redo.length; $("clear").disabled = !sheet().notes.length && !sheet().chords.length && !sheet().tiles.flat().length;
    $("staff").value = sheet().staff; $("key").value = sheet().noKey ? "none" : key; $("time").value = sheet().time; $("timebox").hidden = !bars;
    for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", b.dataset.mode === book.mode);
    $("chordtile").hidden = !K.show;
    if (!drag?.moved || rowsOf !== sheet()) drawRows();        // the list does not change while a blob is on its way
    rowsOf = sheet();
    placeChordBox();
    placeMenu();
    if (asking !== sheet()) asking = null;                     // anything that changed since the question makes it out of date
    $("lessstaff").hidden = page.lines < 2 || !!asking; $("addstaff").hidden = !!asking; $("askstaff").hidden = !asking;
    drawKeys();
    drawGuess();
    drawShift();
    drawSound();
    drawPlay();
    drawRemark();
    say();
    if (!drag) stickTools();
  }

  /* ---- the piano keyboard: the key of the note being dragged, pointed at or just placed is lit ---- */
  const chevron = up => `<svg viewBox="0 0 20 12" width="18" height="11" aria-hidden="true"><path d="${up ? "M2 10L10 2L18 10" : "M2 2L10 10L18 2"}" fill="none" stroke="currentColor" stroke-width="3"/></svg>`;
  function drawKeys() {
    const B = SETUP.keyboard, open = library.keys, pad = $("keypad");
    $("keytab").innerHTML = `Keyboard ${chevron(!open)}`; $("keytab").setAttribute("aria-expanded", open);
    pad.parentElement.hidden = !open;
    if (!open) return;
    const clefs = staves(), low = Math.floor(Math.min(pitchFromStep(-off, clefs.at(-1)), ...sheet().notes.map(n => n.pitch)) / 7) * 7, high = Math.ceil((Math.max(pitchFromStep(8 + off, clefs[0]), ...sheet().notes.map(n => n.pitch)) + 1) / 7) * 7;     // longer when the song goes further
    const count = high - low, room = keyRoom(), h = B.height;
    const width = Math.min(room, Math.max(count * B.leastKey, room * library.keyWidth)), w = width / count, black = w * 0.6;
    keySizes = { count, width, least: Math.min(1, count * B.leastKey / room), real: count * h * B.keyShape / room };
    for (const end of document.querySelectorAll(".keyend")) { end.setAttribute("aria-valuenow", Math.round(width / room * 100)); end.setAttribute("aria-valuetext", lengthName()); }
    const sounding = new Map((playing?.now || []).map(n => [keyFromPitch(n.pitch, signOf(n)), noteLabel(n.pitch, signOf(n), sheet().key, { ...N, showLetter: true, showOctave: false })]));   // while the song plays, every key of this moment is lit
    const now = playing ? null : drag?.kind === "note" && drag.moved ? drag.at : sheet().notes.find(n => n.id === litId), lit = now ? keyFromPitch(now.pitch, signOf(now)) : heldKey;
    const used = new Set(B.markUsed ? sheet().notes.map(n => keyFromPitch(n.pitch, signOf(n))) : []);
    const label = now ? noteLabel(now.pitch, signOf(now), sheet().key, { ...N, showLetter: true, showOctave: false }) : heldKey === null ? "" : (w => noteLabel(w.pitch, w.sign, sheet().key, { ...N, showLetter: true, showOctave: false }))(noteFromKey(heldKey, sheet().key));
    const size = Math.min(17, w * 0.62), mark = (x, y, dark) => `<rect class="mark" x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1.5" fill="${dark ? C.letter : C.head}"/>`;
    let whites = "", blacks = "";
    for (let p = low; p < high; p++) {
      const x = (p - low) * w, key = keyFromPitch(p, 0), on = key === lit || sounding.has(key);
      whites += `<g data-key="${key}" ${on ? `class="lit"` : ""}><rect x="${x + 0.5}" y="0" width="${w - 1}" height="${h - 1}" rx="3" fill="${on ? C.dragging : C.letter}" stroke="${C.staff}"/>`
        + (on ? richText(x + w / 2, h - 18, sounding.get(key) || label, fitSize(sounding.get(key) || label, size, w * 0.86), C.letter) : B.letters && w > 17 ? richText(x + w / 2, h - 18, N.letters[p % 7], fitSize(N.letters[p % 7], size, w * 0.86), p === 28 ? C.head : C.placedLetter) : "")
        + (p === 28 && !on && w > 17 ? `<rect x="${x + w / 2 - size / 2}" y="${h - 8}" width="${size}" height="2.5" fill="${C.dragging}"/>` : "")
        + (used.has(key) && !on ? mark(x + w / 2, h - 36) : "") + `</g>`;
      if ([0, 1, 3, 4, 5].includes(p % 7)) {
        const b = key + 1, at = b === lit || sounding.has(b);
        blacks += `<g data-key="${b}" ${at ? `class="lit"` : ""}><rect x="${x + w - black / 2}" y="0" width="${black}" height="${h * 0.6}" rx="2" fill="${at ? C.dragging : C.staff}"/>`
          + (at ? richText(x + w, h * 0.6 - 14, sounding.get(b) || label, fitSize(sounding.get(b) || label, 15, black * 0.86), C.letter) : used.has(b) ? mark(x + w, h * 0.6 - 12, true) : "") + `</g>`;
      }
    }
    pad.innerHTML = `<svg viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" role="img" aria-label="Piano keyboard${now ? `, ${spoken(now)} is lit` : ""}">${whites}${blacks}</svg>`;
  }
  /* The two ends of the keyboard are handles: dragging one makes it longer or shorter. It stays in the middle, and catches at three handy lengths. */
  let keySizes = {};
  const keyRoom = () => $("piano").clientWidth - 2 * document.querySelector(".keyend").offsetWidth;
  const keyStops = () => [[1, "full length"], [2 / 3, "two thirds"], [keySizes.real, "in proportion, like a real piano"]].filter(([v]) => v <= 1 && v >= keySizes.least);
  const lengthName = () => keyStops().find(([v]) => Math.abs(v - library.keyWidth) < 0.002)?.[1] || `${Math.round(library.keyWidth * 100)}% of the window`;
  function setKeyWidth(part, snap = 0) {
    const stop = keyStops().find(([v]) => Math.abs(v - part) <= snap);
    library.keyWidth = stop ? stop[0] : Math.max(keySizes.least, Math.min(1, part));
    drawKeys(); say(`Keyboard: ${lengthName()}.`);
  }
  for (const end of document.querySelectorAll(".keyend")) {
    let grab = null;
    end.addEventListener("pointerdown", e => { if (e.button) return; e.preventDefault(); end.setPointerCapture(e.pointerId); grab = { x: e.clientX, width: keySizes.width, way: end.dataset.end === "left" ? -2 : 2 }; });
    end.addEventListener("pointermove", e => { if (grab) setKeyWidth((grab.width + (e.clientX - grab.x) * grab.way) / keyRoom(), SETUP.keyboard.snap / keyRoom()); });
    for (const type of ["pointerup", "pointercancel"]) end.addEventListener(type, () => { if (grab) { grab = null; save(); } });
    end.addEventListener("dblclick", () => { setKeyWidth(1); save(); });
    end.addEventListener("keydown", e => {
      const step = { ArrowLeft: -0.02, ArrowRight: 0.02, Home: -1, End: 1 }[e.key];
      if (step) { e.preventDefault(); setKeyWidth(keySizes.width / keyRoom() + step); save(); }
    });
  }
  const light = e => { const g = e.target.closest?.(".note"); if (g && !drag && !playing && litId !== Number(g.dataset.id)) { litId = Number(g.dataset.id); heldKey = null; drawKeys(); } };
  for (const type of ["pointerover", "pointerdown", "focusin"]) svg.addEventListener(type, light);
  $("keytab").addEventListener("click", () => { library.keys = !library.keys; save(); draw(); });

  /* ---- sound ---- */
  const sound = key => { if (library.sound) playKey(key, SETUP.sound); };
  const hear = id => { const n = sheet().notes.find(n => n.id === id); if (n) sound(keyFromPitch(n.pitch, signOf(n))); };
  /* ---- playing the song ----
     Notes only has no note lengths, so every place is one beat, and a space is a silent beat (play.spaces in the setup).
     The open places after the last blob of a staff are not spaces: the next staff follows straight on.
     In Bars and time every note waits for its own beat. Notes on the same place sound together. */
  let playing = null;                                          // now = the notes that sound, chord = the chord block that sounds
  function moments() {
    const steps = new Map();
    const add = (n, kind) => { const at = M().bars ? n.start / QUARTER : n.place; if (!steps.has(at)) steps.set(at, { notes: [], chords: [], first: n }); steps.get(at)[kind].push(n); };
    for (const n of sheet().notes) add(n, "notes");
    if (K.show && SETUP.play.chords) for (const c of sheet().chords) if (chordKeys(c.text, SETUP.play)) add(c, "chords");
    const out = [];
    let before = null, beat = 0;
    for (const [at, step] of [...steps].sort((a, b) => a[0] - b[0])) {
      if (before !== null) {
        const newStaff = !M().bars && Math.floor(at / perStaff()) > Math.floor(before / perStaff());
        const wait = !M().bars && !SETUP.play.spaces ? 1 : newStaff ? at % perStaff() + 1 : at - before;
        if (wait > 1) out.push({ beat: beat + 1, notes: [], chords: [], first: out.at(-1).first });     // the note stops here, and the rest of the wait is silent
        beat += wait;
      }
      out.push({ beat, ...step }); before = at;
    }
    return out;
  }
  function playSong() {
    const steps = moments();
    if (!steps.length) return say(`Put a ${noun()} on the staff first. Then Play lets you hear it.`);
    closeChord(true); closeMenu();
    if (!library.sound) { library.sound = true; save(); drawSound(); }
    const unknown = K.show && SETUP.play.chords ? [...new Set(sheet().chords.filter(c => !chordKeys(c.text, SETUP.play)).map(c => c.text))] : [];
    message = ""; say(unknown.length ? `DropNote does not know ${unknown.join(", ")}, so ${unknown.length > 1 ? "those chords are" : "that chord is"} not played.` : "");
    playing = { sheet: sheet(), steps, at: 0, now: [], chord: null, chordKeys: [], line: -1, started: performance.now(), timer: 0 };
    nextStep();
  }
  function nextStep() {
    const p = playing, step = p.steps[p.at], beat = 60000 / SETUP.play.speed;
    if (!step) return stopSong(true);
    for (const n of p.now) releaseKey(keyFromPitch(n.pitch, signOf(n)));
    p.now = step.notes; p.at++;
    for (const n of step.notes) sound(keyFromPitch(n.pitch, signOf(n)));
    if (step.chords.length) playChord(step, beat);
    drawKeys(); drawPlay();
    const line = lineOf(placeOf(step.first));
    if (line !== p.line) { p.line = line; reveal(line); }
    const next = p.steps[p.at] ? p.steps[p.at].beat : step.beat + 1;
    p.timer = setTimeout(nextStep, Math.max(0, p.started + next * beat - performance.now()));     // counted from the start, so small delays do not add up
  }
  function playChord(step, beat) {                             // the chord rings until the next one; N.C. only ends it
    const p = playing, P = SETUP.play, following = p.steps.slice(p.at).find(s => s.chords.length), last = p.steps.at(-1).beat + 1;
    for (const key of p.chordKeys) releaseKey(key, "chord");
    p.chord = step.chords[0]; p.chordKeys = chordKeys(p.chord.text, P);
    const seconds = Math.min(P.chordLongest, Math.max(SETUP.sound.seconds, ((following ? following.beat : last) - step.beat) * beat / 1000));
    for (const key of p.chordKeys) playKey(key, { ...SETUP.sound, seconds, level: P.chordLevel }, "chord");
  }
  function stopSong(ended = false) {                           // at the end of the song the last notes ring on
    if (!playing) return;
    clearTimeout(playing.timer);
    if (!ended) for (const key of playing.chordKeys) releaseKey(key, "chord");
    if (!ended) for (const n of playing.now) releaseKey(keyFromPitch(n.pitch, soundingSign(n.pitch, n.sign, playing.sheet.key)));
    playing = null;
    if (!showSongs && !showSetup) drawKeys();
    drawPlay();
  }
  function drawPlay() {                                        // the button, and the red blob that is sounding
    $("playtab").innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${playing ? "M2 2H14V14H2Z" : "M3 1L15 8L3 15Z"}" fill="currentColor"/></svg> ${playing ? "Stop" : "Play"}`;
    for (const g of svg.querySelectorAll(".note")) g.classList.toggle("now", !!playing?.now.some(n => n.id === Number(g.dataset.id)));
    for (const g of svg.querySelectorAll(".chord")) g.classList.toggle("now", playing?.chord?.id === Number(g.dataset.chord));
  }
  $("playtab").addEventListener("click", () => playing ? stopSong() : playSong());
  addEventListener("keydown", e => { if (e.key === "Escape" && playing) stopSong(); });
  function drawSound() {
    $("soundtab").innerHTML = `<svg viewBox="0 0 24 20" width="22" height="18" aria-hidden="true"><path d="M2 7H6L12 2V18L6 13H2Z" fill="currentColor"/><path d="${library.sound ? "M15 6Q18 10 15 14M18 3Q23 10 18 17" : "M15 7L21 13M21 7L15 13"}" fill="none" stroke="currentColor" stroke-width="2.4"/></svg> Sound ${library.sound ? "on" : "off"}`;
    $("soundtab").setAttribute("aria-pressed", library.sound);
  }
  $("soundtab").addEventListener("click", () => { library.sound = !library.sound; save(); drawSound(); sound(60); });

  /* Pressing a key places a note in the next open place. If typed notes are waiting, the key places the next one
     of those, so the key only has to say which octave. */
  function keyPlace(clef) {
    const waiting = nextAt === null && waitingNote();
    if (waiting) return tilePlace(waiting, clef || clefFor(waiting));
    clef = clef || staves()[0];
    if (nextAt === null) return Math.max(-1, ...sheet().notes.map(placeOf)) + 1;
    const taken = new Set(sheet().notes.filter(n => n.staff === clef).map(placeOf));
    let p = nextAt;
    while (taken.has(p)) p++;
    return p;
  }
  function pressKey(number) {
    const waiting = waitingNote();
    let { pitch, sign } = noteFromKey(number, sheet().key);
    if (waiting) {
      const letter = LETTER_ORDER.indexOf(waiting.letter), s = tileSign(waiting) ?? signFromKey(letter, sheet().key);
      const octave = Math.floor((number - s) / 12) - 1;
      if (keyFromPitch(octave * 7 + letter, s) !== number) return say(`The next note in your list is ${tileText(waiting)}. Press one of those keys.`);
      pitch = octave * 7 + letter; sign = s;
    }
    const fits = c => stepFromPitch(pitch, c) >= -off && stepFromPitch(pitch, c) <= 8 + off;
    const clef = staves().length < 2 ? staves()[0] : waiting && fits(clefFor(waiting)) ? clefFor(waiting) : number >= 60 ? "treble" : "bass";     // a typed note goes on the staff of its row
    if (!fits(clef)) return say("That key is too far off this staff.");
    const place = keyPlace(clef), note = { id: newId(sheet().notes), staff: clef, ...noteAt(place), pitch, sign: waiting ? tileSign(waiting) : null };
    if (signOf(note) !== sign) note.sign = sign;               // only written down when the key signature does not already say it
    if (waiting) note.tile = waiting.id;
    litId = note.id; nextAt = nextAt === null ? null : place + 1;
    if (mark && nextAt !== null) markNext = { place: nextAt, clef };
    change(placed(note));
    reveal(lineOf(placeOf(sheet().notes.find(n => n.id === note.id))));
    afterPlacing(note.tile);
  }
  $("keypad").addEventListener("pointerdown", e => {
    const key = e.target.closest("[data-key]");
    if (key && e.pointerType === "mouse" && !e.button) sound(Number(key.dataset.key));
  });
  $("keypad").addEventListener("click", e => {
    const key = e.target.closest("[data-key]");
    if (!key || drag) return;
    const number = Number(key.dataset.key);
    if (e.pointerType !== "mouse") sound(number);              // a finger sounds when it lifts: browsers allow sound only then
    if (SETUP.keyboard.press && library.open) return pressKey(number);
    litId = 0; heldKey = number; drawKeys();                   // while playing, a key only sounds and lights up
  });

  function say(text) {
    const a = drag?.at, active = drag?.moved ? drag : null;
    $("status").textContent = text || (active?.kind === "chord" ? (a ? "Let go to put the chord here" : drag.id ? "Let go here to remove the chord" : "Move over the staff")
      : a ? `${spoken(a)}: ${placeName(stepFromPitch(a.pitch, a.staff))}${page.clefs.length > 1 ? `, ${a.staff} staff` : ""}`
      : active ? (drag.id ? `Let go here to remove the ${noun()}${drag.tile ? " from the staff and the list" : ""}` : "Move over the staff")
      : message || (mark && library.open ? `Marked. Space + moves everything from here one place on. Space − takes ${sheet().notes.some(n => placeOf(n) === mark.place) ? "out a space in front of it, if there is one" : "this space out"}.`
      : sheet().notes.length ? `Drag a ${noun()} to move it. Right-click it for sharp, flat or natural.`
      : M().noteList ? "Type your notes, then drag each blob to the staff, or press its key on the keyboard." : "Drag the note onto any line or space."));
  }
  function placeName(s) {
    if (s >= 0 && s <= 8) return s % 2 ? `space ${(s + 1) / 2} from the bottom` : `${["bottom", "second", "third", "fourth", "top"][s / 2]} line`;
    const count = ledgerSteps(s).length, where = s < 0 ? "below" : "above";
    return count ? `${s % 2 ? "just past" : "on"} ledger line ${count} ${where} the staff` : `just ${where} the staff`;
  }

  function drawChart() {                                       // every key signature on both clefs
    if (!SETUP.test.showKeyChart) return;
    const g = 9, w = 120;
    $("chart").innerHTML = [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7].map(k => {
      let o = "";
      ["treble", "bass"].forEach((c, i) => {
        const b = 62 + i * 76;
        for (let s = 0; s <= 8; s += 2) o += stroke(4, b - s * g / 2, w - 4, b - s * g / 2, 1);
        o += `<g data-chart="${c}${k}">${staffStart(c, k, 4, b, g)}</g>`;
      });
      return `<li><svg viewBox="0 0 ${w} 156" role="img" aria-label="${keyLabel(k)}">${o}</svg><b>${KEY_NAMES[k][0]} major</b><span>${KEY_NAMES[k][1]} minor</span></li>`;
    }).join("");
    $("keys").hidden = false;
  }

  /* ---- typing a chord ---- */
  function openChord(place, id = 0) {
    closeChord(true);
    const old = sheet().chords.find(c => id ? c.id === id : placeOf(c) === place);
    editChord = { place: old ? placeOf(old) : place, id: old?.id || 0 };
    chordBox.value = old?.text || ""; chordBox.maxLength = K.longest; $("chordedit").hidden = false; $("chordgone").hidden = !old;
    draw(); chordBox.focus(); chordBox.select();
  }
  function placeChordBox() {
    if (!editChord) return;
    const z = page.zoom, x = xOf(editChord.place), y = chordY(lineOf(editChord.place));
    const edit = $("chordedit"), size = K.size * z, h = size * 1.5, w = Math.max(h, richWidth(chordBox.value, K.size) * z + size * 0.7 + 4);   // the same size as the chord block, and it grows with the text
    Object.assign(chordBox.style, { width: w + "px", height: h + "px", fontSize: size + "px" });
    const turned = x * z - w / 2 + edit.offsetWidth > page.width * z - 4;                  // near the right edge the buttons go to the left of the box
    edit.style.flexDirection = turned ? "row-reverse" : "row";
    edit.style.left = Math.max(4, turned ? x * z + w / 2 - edit.offsetWidth : x * z - w / 2) + "px"; edit.style.top = y * z - h / 2 + "px";
  }
  function chordSign(sign) {                                   // puts a sharp, flat or natural at the cursor; the same one again takes it away
    const text = chordBox.value, mark = { 1: "♯", "-1": "♭", 0: "♮" }[sign], whole = chordBox.selectionStart !== chordBox.selectionEnd;
    const at = whole ? Math.min(1, text.length) : chordBox.selectionStart;                 // a chord that has just been opened: the sign goes to its first letter
    chordBox.focus();
    if (!at) return say("Type the letter of the chord first, then the sign.");
    const after = whole && /[♯♭♮#]/.test(text[at] || "") ? at + 1 : at, from = after > 1 && /[♯♭♮#]/.test(text[after - 1]) ? after - 1 : after, same = text.slice(from, after) === mark;
    const next = text.slice(0, from) + (same ? "" : mark) + text.slice(after);
    if (next.length > K.longest) return;
    chordBox.value = next;
    chordBox.setSelectionRange(from + (same ? 0 : 1), from + (same ? 0 : 1));
    placeChordBox(); say();
  }
  function closeChord(keep) {
    if (!editChord) return;
    const { place, id } = editChord, text = tidyChord(chordBox.value), old = sheet().chords.find(c => c.id === id);
    editChord = null; $("chordedit").hidden = true;
    if (!keep || text === (old?.text || "")) return draw();
    const rest = sheet().chords.filter(c => c.id !== id);
    change({ chords: text ? [...rest, { id: id || newId(sheet().chords), ...at(place), text }] : rest });
  }
  const dropChord = id => change({ chords: sheet().chords.filter(c => c.id !== id) });
  $("chordgone").addEventListener("pointerdown", e => e.preventDefault());
  $("chordgone").addEventListener("click", () => { const id = editChord?.id; closeChord(false); if (id) dropChord(id); });
  chordBox.addEventListener("input", placeChordBox);
  chordBox.addEventListener("blur", () => closeChord(true));
  chordBox.addEventListener("keydown", e => { if (e.key === "Enter") closeChord(true); if (e.key === "Escape") closeChord(false); });

  /* ---- the right-click menu: sharp, flat, natural ---- */
  const setSign = (id, sign) => change({ notes: sheet().notes.map(n => n.id === id ? { ...n, sign } : n),
    tiles: sheet().tiles.map(row => row.map(t => t.id === sheet().notes.find(n => n.id === id)?.tile ? { ...t, sign } : t)) });
  const signIcon = name => `<svg viewBox="-12 -20 24 40" aria-hidden="true"><path d="${SYMBOLS[name].path}" fill="currentColor" transform="translate(${-SYMBOLS[name].width * 0.02} ${name === "flat" ? 6 : 0}) scale(.04 -.04)"/></svg>`;
  function openMenu(kind, id) {
    if (drag) { drag = null; float.hidden = true; }
    closeChord(true);
    menuFor = { kind, id }; menu.hidden = false;
    menu.innerHTML = kind === "note" ? `<button data-set="1" aria-label="Sharp">${signIcon("sharp")}</button><button data-set="-1" aria-label="Flat">${signIcon("flat")}</button><button data-set="0" aria-label="Natural">${signIcon("natural")}</button><button data-do="remove">Remove</button>${spaceItems}`
      : kind === "place" ? spaceItems : `<button data-do="edit">Change</button><button data-do="remove">Remove</button>`;
    draw(); menu.querySelector("button").focus({ preventScroll: true });
  }
  const spaceItems = `<button data-do="space">Add space</button><button data-do="nospace">Remove space</button>`;
  function closeMenu() { if (menuFor) { menuFor = null; menu.hidden = true; } }
  const menuTarget = m => svg.querySelector(m.kind === "place" ? ".mark" : m.kind === "note" ? `[data-id="${m.id}"]` : `[data-chord="${m.id}"]`);
  function placeMenu() {
    if (!menuFor) return;
    const item = menuFor.kind === "place" ? mark && { ...at(mark.place), staff: mark.clef, pitch: pitchFromStep(0, mark.clef) } : (menuFor.kind === "note" ? sheet().notes : sheet().chords).find(n => n.id === menuFor.id);
    if (!item) return closeMenu();
    const z = page.zoom, p = placeOf(item), y = menuFor.kind !== "chord" ? page.bottom(lineOf(p), item.staff) - stepFromPitch(item.pitch, item.staff) * half : chordY(lineOf(p));
    for (const b of menu.querySelectorAll("[data-set]")) b.setAttribute("aria-pressed", Number(b.dataset.set) === signOf(item));
    menu.style.left = Math.max(4, Math.min(page.width * z - menu.offsetWidth - 4, xOf(p) * z - menu.offsetWidth / 2)) + "px";
    menu.style.top = (y + gap) * z + "px";
  }
  svg.addEventListener("contextmenu", e => {
    if (!library.open) return;
    const g = e.target.closest(".note, .chord");
    if (held && !held.letGo) return e.preventDefault();        // a held finger is handled by the timer above
    if (g) { e.preventDefault(); g.dataset.chord ? openMenu("chord", Number(g.dataset.chord)) : openMenu("note", Number(g.dataset.id)); }
    else { const spot = clicked(e); if (spot && !spot.chord) { e.preventDefault(); mark = { place: spot.place, clef: spot.clef }; nextAt = spot.place; openMenu("place", 0); } }
  });
  menu.addEventListener("click", e => {
    const b = e.target.closest("button"), m = menuFor;
    if (!b) return;
    closeMenu();
    if (b.dataset.do === "space" || b.dataset.do === "nospace") {
      const n = sheet().notes.find(n => m.kind === "note" && n.id === m.id), spot = n ? { place: placeOf(n), clef: n.staff } : mark;
      if (spot) space(spot, b.dataset.do === "space" ? 1 : -1);
    }
    else if (b.dataset.set) { setSign(m.id, Number(b.dataset.set)); hear(m.id); menuTarget(m)?.focus({ preventScroll: true }); }
    else if (b.dataset.do === "edit") openChord(0, m.id);
    else if (m.kind === "chord") dropChord(m.id);
    else removeNote(m.id);
  });
  menu.addEventListener("contextmenu", e => e.preventDefault());
  addEventListener("pointerdown", e => { if (menuFor && !menu.contains(e.target)) closeMenu(); }, true);
  addEventListener("keydown", e => { if (menuFor && e.key === "Escape") { const m = menuFor; closeMenu(); menuTarget(m)?.focus(); } });

  /* ---- dragging: mouse, pen and finger ---- */
  function startDrag(e, what) {
    if (e.button) return;
    e.preventDefault();
    if (document.activeElement?.matches("input")) document.activeElement.blur();
    message = "";
    drag = { id: 0, ...what, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false, lift: e.pointerType === "touch" ? editing.touchLift : 0, at: null };
    float.innerHTML = floating();
    moveDrag(e);
  }
  function floating() {
    if (drag.kind === "chord") return `<svg width="90" height="44" viewBox="-45 -22 90 44">${chordShape(0, 0, drag.text || "+", C.dragging)}</svg>`;
    const n = sheet().notes.find(n => n.id === drag.id), w = M().headWidth * gap + 8;
    const label = n ? noteLabel(n.pitch, signOf(n), sheet().key, N) : drag.tile ? tileText(tileOf(drag.tile)) : "";
    return `<svg width="${w}" height="${w}" viewBox="${-w / 2} ${-w / 2} ${w} ${w}">${headShape(0, 0, C.dragging, label)}</svg>`;
  }
  function moveDrag(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    const edge = 48;                                           // near the top or bottom of the window, the page scrolls along
    if (drag.moved && e.clientY - drag.lift > $("piano").getBoundingClientRect().top - edge / 2) scrollBy(0, 14);
    else if (drag.moved && drag.seen && Math.abs(e.clientY - drag.lift - toolsEnd()) < edge / 2 && scrollY > 0) scrollBy(0, -14);
    const area = svg.getBoundingClientRect(), y = e.clientY - drag.lift, covered = area.top < toolsEnd() - 1 && y < toolsEnd();   // the staff under the tools cannot be seen, so nothing lands there
    drag.at = drag.moved && !covered ? target((e.clientX - area.left) / page.zoom, (e.clientY - drag.lift - area.top) / page.zoom) : null;
    if (drag.at) drag.seen = true;
    float.hidden = !!drag.at || !drag.moved;
    float.style.transform = `translate(${e.clientX}px, ${e.clientY - drag.lift}px)`;
    draw();
  }
  let held = null;
  addEventListener("pointerup", e => { if (held?.pointer === e.pointerId) held.letGo = true; }, true);
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (e.type === "pointerup") moveDrag(e);                   // use the exact spot where it was let go
    const d = drag, cancelled = e.type === "pointercancel";
    skipClick = true; setTimeout(() => skipClick = false, 60);  // the click that follows belongs to this drag
    drag = null; float.hidden = true;
    if (cancelled) return draw();
    if (d.kind === "chord") {
      if (!d.moved) { draw(); return d.id ? openChord(0, d.id) : openChord(nextChordPlace()); }
      const rest = sheet().chords.filter(c => c.id !== d.id);
      if (!d.at) return d.id ? change({ chords: rest }) : draw();
      if (!d.id) { draw(); return openChord(d.at.place); }
      return change({ chords: [...rest.filter(c => placeOf(c) !== d.at.place), { id: d.id, ...at(d.at.place), text: d.text }] });
    }
    const old = sheet().notes.find(n => n.id === d.id);
    if (!d.moved || (!d.at && !d.id) || (old && d.at && old.staff === d.at.staff && placeOf(old) === placeOf(d.at) && old.pitch === d.at.pitch)) {
      if (d.id && !d.moved && old) mark = { place: placeOf(old), clef: old.staff };          // a click on a blob marks its place
      draw(); if (d.id && !d.moved) hear(d.id);
      if (d.spot && !d.moved) return goTo(...d.spot);       // a click on a box is for typing in it
      if (!d.moved && !d.id) say(`Hold the ${noun()} and drag it to the staff.`); return;
    }
    const rest = sheet().notes.filter(n => n.id !== d.id);
    nextAt = null;
    litId = d.at ? d.id || newId(sheet().notes) : 0;
    if (!d.at) return removeNote(d.id);
    change(old ? moved({ ...old, ...d.at }) : placed({ id: newId(sheet().notes), ...(d.tile ? { tile: d.tile } : {}), ...d.at }));
    hear(litId);
    if (d.at && !d.id) afterPlacing(d.tile);
  }
  const nextChordPlace = () => { const taken = sheet().chords.map(placeOf); return taken.length ? Math.min(allPlaces() - 1, Math.max(...taken) + 1) : 0; };
  const lockTo = tile => tile && !tileOf(tile)?.free && L.snapTo === "letter" ? tileOf(tile)?.letter : undefined;
  palette.addEventListener("pointerdown", e => startDrag(e, { kind: "note" }));
  $("chordtile").addEventListener("pointerdown", e => startDrag(e, { kind: "chord" }));
  $("chordtile").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openChord(nextChordPlace()); } });
  rows.addEventListener("pointerdown", e => {
    const el = e.target.closest("[data-tile]"), tile = Number(el?.dataset.tile);
    if (!tile) return;
    const { row, col } = el.querySelector("input").dataset;
    startDrag(e, { kind: "note", tile, spot: [Number(row), Number(col)], letter: lockTo(tile), sign: tileSign(tileOf(tile)) });
  });
  svg.addEventListener("pointerdown", e => {
    if (!library.open) return;                                    // while playing, nothing can be moved by accident
    const g = e.target.closest(".note, .chord");
    if (!g) return;
    g.focus({ preventScroll: true });
    if (g.dataset.chord) { const c = sheet().chords.find(c => c.id === Number(g.dataset.chord)); return startDrag(e, { kind: "chord", id: c.id, text: c.text }); }
    const n = sheet().notes.find(n => n.id === Number(g.dataset.id));
    startDrag(e, { kind: "note", id: n.id, line: lineOf(placeOf(n)), tile: n.tile, letter: lockTo(n.tile), sign: n.sign });
    if (e.pointerType === "touch") { 
      const hold = drag; held = hold;                          // the browser may cancel the touch itself, so only "let go" stops this
      setTimeout(() => { if (!hold.moved && !hold.letGo) openMenu("note", n.id); }, editing.longPress);
    }
  });
  svg.addEventListener("click", e => {                         // a click above the staff starts a chord there
    if (skipClick) return;
    const hit = e.target.closest(".note");
    if (hit) return hear(Number(hit.dataset.id));
    if (!library.open || e.target.closest(".chord")) return;
    const spot = clicked(e);
    if (spot?.chord) K.show && openChord(spot.place);
    else if (spot) setMark(spot.place, spot.clef);             // a click on the staff says where the next pressed key goes, and where a space goes in or out
  });
  function clicked(e) {                                        // the place under the pointer; chord = above the staff
    const area = svg.getBoundingClientRect(), x = (e.clientX - area.left) / page.zoom, y = (e.clientY - area.top) / page.zoom, { line, place } = placeAt(x, y);
    if (x < page.first - gap) return null;
    const middle = c => Math.abs(y - page.bottom(line, c) + 2 * gap);
    return { place, clef: page.clefs.reduce((a, b) => middle(b) < middle(a) ? b : a), chord: y < page.bottom(line, page.clefs[0]) - 4.6 * gap };
  }
  addEventListener("pointermove", moveDrag);
  addEventListener("pointerup", endDrag);
  addEventListener("pointercancel", endDrag);

  /* ---- keyboard ---- */
  function addByKey(clef, pitch, extra = {}) {
    const on = sheet().notes.filter(n => n.staff === clef).map(placeOf), place = extra.tile ? tilePlace(tileOf(extra.tile), clef) : freePlace(on.length ? Math.max(...on) + 1 : 0, clef), id = newId(sheet().notes);
    if (place < 0) return say("The sheet is full. Remove a note first.");
    litId = id;
    change(placed({ id, staff: clef, ...noteAt(place), pitch, sign: null, ...extra }));
    svg.querySelector(`[data-id="${id}"]`).focus({ preventScroll: true });
    reveal(lineOf(placeOf(sheet().notes.find(n => n.id === id))));
    hear(id);
  }
  palette.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    addByKey(staves()[0], pitchFromStep(editing.newNoteStep, staves()[0]));
  });
  function placeByKey(t) {                                     // Ctrl+Enter in a note box; the arrows then change the octave
    if (!t || sheet().notes.some(n => n.tile === t.id)) return;
    const clef = clefFor(t), step = stepsOf(t.letter, clef).reduce((a, b) => Math.abs(b - editing.newNoteStep) < Math.abs(a - editing.newNoteStep) ? b : a);
    addByKey(clef, pitchFromStep(step, clef), { tile: t.id, sign: tileSign(t) });
  }
  svg.addEventListener("keydown", e => {
    if (!library.open) return;
    const gone = e.key === "Delete" || e.key === "Backspace", chord = sheet().chords.find(c => c.id === Number(e.target.dataset?.chord));
    if (chord) {
      if (gone) { e.preventDefault(); change({ chords: sheet().chords.filter(c => c !== chord) }); }
      if (e.key === "Enter") { e.preventDefault(); openChord(0, chord.id); }
      return;
    }
    const note = sheet().notes.find(n => n.id === Number(e.target.dataset?.id));
    if (!note) return;
    const others = sheet().notes.filter(n => n !== note), up = { ArrowUp: 1, ArrowDown: -1 }[e.key], side = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (up) {
      e.preventDefault();
      const s = stepFromPitch(note.pitch, note.staff), to = s + up * (lockTo(note.tile) ? 7 : 1);
      if (to >= lowest && to <= highest) { change({ notes: [...others, { ...note, pitch: pitchFromStep(to, note.staff) }] }); hear(note.id); }
    } else if (side) {
      e.preventDefault();
      const taken = new Set(others.filter(n => n.staff === note.staff).map(placeOf));
      let p = placeOf(note) + side;
      while (taken.has(p)) p += side;
      if (p >= 0 && p < allPlaces()) change(moved({ ...note, ...at(p) }));
    } else if (e.key === " ") { e.preventDefault(); space({ place: placeOf(note), clef: note.staff }, e.shiftKey ? -1 : 1);
    } else if (gone) { e.preventDefault(); removeNote(note.id); }
    else if (!e.ctrlKey && !e.metaKey && { "#": 1, b: 1, n: 1 }[e.key.toLowerCase()]) { e.preventDefault(); setSign(note.id, { "#": 1, b: -1, n: 0 }[e.key.toLowerCase()]); hear(note.id); }
  });
  svg.addEventListener("keyup", e => { const n = sheet().notes.find(n => n.id === Number(e.target.dataset?.id)); if (n) reveal(lineOf(placeOf(n))); });
  addEventListener("resize", () => { if (page && !showSongs && !showSetup && !book.pdf) { if (M().noteList) fitHelp(); stickTools(); } });
  addEventListener("keydown", e => {
    if (showSongs || showSetup || book.pdf || !library.open || !(e.ctrlKey || e.metaKey) || drag || e.target === chordBox || e.target === titleBox || e.target.matches?.("textarea")) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); travel("undo", "redo"); }
    if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); travel("redo", "undo"); }
  });
  $("undo").addEventListener("click", () => travel("undo", "redo"));
  $("redo").addEventListener("click", () => travel("redo", "undo"));
  $("clear").addEventListener("click", () => { box = { row: 0, col: 0 }; justTyped = false; nextAt = null; change({ notes: [], chords: [], tiles: [[]], lines: SETUP.sheet.staves, short: false }, "Everything is cleared. Undo brings it back."); });
  $("staff").addEventListener("change", e => changeStaff(e.target.value));
  $("key").addEventListener("change", e => change({ key: Number(e.target.value) || 0, noKey: e.target.value === "none" }));
  $("time").addEventListener("change", e => change({ time: e.target.value }));
  $("tools").addEventListener("click", () => { closeChord(true); closeMenu(); library.open = !library.open; save(); draw(); scrollTo(0, 0); });
  /* The + button under the last staff. The next pressed key then starts on the new staff. */
  $("addstaff").addEventListener("click", () => {
    const first = page.lines * page.perLine * perBar();
    nextAt = first;
    change({ lines: page.lines + 1 });
    reveal(page.lines - 1);
  });
  /* Takes away the last staff with everything on it, and the typed notes that belong to it. */
  let asking = null;                                           // the sheet for which "remove this staff?" is being asked
  $("lessstaff").addEventListener("click", () => removeStaff(false));
  $("staffyes").addEventListener("click", () => removeStaff(true));
  $("staffno").addEventListener("click", () => { asking = null; draw(); $("lessstaff").focus({ preventScroll: true }); });
  function removeStaff(sure) {
    const s = sheet(), last = page.lines - 1, on = n => lineOf(placeOf(n)) >= last, gone = new Set(s.notes.filter(on).map(n => n.tile)), placed = new Set(s.notes.map(n => n.tile));
    let tiles = s.tiles;
    if (M().noteList) {
      const starts = s.tiles.map((_, r) => rowLine(r));
      tiles = s.tiles.map((row, r) => row.filter((t, c) => !gone.has(t.id) && (placed.has(t.id) || starts[r] + Math.floor(c / perStaff()) < last)));
      tiles = tiles.filter((_, r) => tiles.slice(first(r), first(r) + step()).flat().length || starts[r] < last);
      if (!tiles.length) tiles = step() === 2 ? [[], []] : [[]];
    }
    const blobs = s.notes.filter(on).length, chords = s.chords.filter(on).length, waiting = s.tiles.flat().filter(t => !placed.has(t.id)).length - tiles.flat().filter(t => !placed.has(t.id)).length;
    const some = (n, word) => n ? [`${n} ${word}${n > 1 ? "s" : ""}`] : [], busy = blobs || chords || waiting;
    if (busy && !sure) {
      const parts = [...some(blobs, noun()), ...some(chords, "chord"), ...some(waiting, "typed note")];
      asking = s; $("asktext").textContent = `The last staff has ${parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0]}. Remove ${blobs + chords + waiting > 1 ? "them" : "it"} too?`;
      draw(); $("askstaff").scrollIntoView({ block: "nearest" }); return $("staffno").focus({ preventScroll: true });
    }
    nextAt = null; justTyped = false;
    box = { row: Math.min(box.row, tiles.length - 1), col: 0 }; box.col = tiles[box.row].length;
    change({ lines: last, notes: s.notes.filter(n => !on(n)), chords: s.chords.filter(c => !on(c)), tiles, ...(M().bars ? { short: true } : {}) },
      busy ? "The last staff and everything on it is removed. Undo brings it back." : "");
    reveal(page.lines - 1);
  }
  function setMode(mode) { closeChord(true); closeMenu(); guess = shifting = null; book.mode = mode; litId = 0; nextAt = mark = null; typing = false; drawPalette(); finish(); }

  /* ---- Find the key: a guess from the notes on the staff and the typed ones still waiting ---- */
  function enteredNotes() {
    const s = sheet(), used = new Set(s.notes.map(n => n.tile)), placed = [...s.notes].sort((a, b) => placeOf(a) - placeOf(b) || a.pitch - b.pitch);
    const waiting = M().noteList ? s.tiles.flat().filter(t => !used.has(t.id)) : [];
    return [...placed.map(n => ({ letter: n.pitch % 7, sign: signOf(n) })),
      ...waiting.map(t => { const letter = LETTER_ORDER.indexOf(t.letter); return { letter, sign: tileSign(t) ?? signFromKey(letter, s.key) }; })];
  }
  function drawGuess() {
    const el = $("guess"), F = SETUP.findKey;
    el.hidden = !guess;
    if (!guess) return;
    if (!guess.total) { el.innerHTML = `<p><b>Enter some notes first.</b> DropNote works out the key from the notes you type or place.</p><button data-close>Close</button>`; return; }
    const use = (g, i) => `<button data-use="${i}" class="${i ? "" : "best"}">${i ? "" : "Use "}${g.name}</button>`, [best, ...others] = guess.list;
    el.innerHTML = `<p><b>Most likely ${best.name}</b>: ${best.fits} of ${guess.total} notes fit.${guess.total < F.fewNotes ? ` With only ${guess.total} note${guess.total > 1 ? "s" : ""}, this is a weak guess.` : ""}<br><span class="warn">${F.warning}</span></p>`
      + `<div>${use(best, 0)}<span>Or:</span>${others.map((g, i) => use(g, i + 1)).join("")}<button data-use="none">${F.noKey}</button><button data-close>Close</button></div>`;
  }
  $("findkey").addEventListener("click", () => {
    const heard = enteredNotes();
    shifting = null; drawShift();
    guess = { total: heard.length, list: heard.length ? findKeys(heard).slice(0, 1 + SETUP.findKey.others) : [] };
    drawGuess();
  });
  /* Using a key never changes how the song sounds: a note gets its own sharp, flat or natural where the new key would change it. */
  function useKey(key, noKey = false) {
    const s = sheet(), keep = (letter, sign) => sign === signFromKey(letter, key) ? null : sign;
    let notes = s.notes.map(n => ({ ...n, sign: signOf(n) }));
    if (!M().bars || M().signLasts !== "bar") notes = notes.map(n => ({ ...n, sign: keep(n.pitch % 7, n.sign) }));
    const tiles = s.tiles.map(row => row.map(t => { const letter = LETTER_ORDER.indexOf(t.letter); return { ...t, sign: keep(letter, tileSign(t) ?? signFromKey(letter, s.key)) }; }));
    change({ key, noKey, notes, tiles }, `${noKey ? "No key is set" : "The key is set"}. Every note still sounds the same.`);
  }
  $("guess").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.use === "none") return useKey(0, true);
    if (b.dataset.use) return useKey(guess.list[Number(b.dataset.use)].key);
    guess = null; drawGuess(); $("findkey").focus();
  });

  /* ---- Transpose: the whole sheet to another key. Every note stays on its own staff and in its own place ---- */
  const keyList = [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7];
  const ways = () => ({ up: shiftBetween(shifting.from, shifting.to, true), down: shiftBetween(shifting.from, shifting.to, false) });
  const nameOfKey = key => shifting.minor === null ? `${KEY_NAMES[key][0]} major` : `${KEY_NAMES[key][shifting.minor ? 1 : 0]} ${shifting.minor ? "minor" : "major"}`;
  function shiftedNotes(shift, key) {                          // sounds = what each note must sound like afterwards
    return sheet().notes.map(n => { const to = shiftNote(n.pitch, signOf(n), shift, key); return { note: { ...n, pitch: to.pitch }, sounds: to.sign, explicit: Number.isInteger(n.sign) }; });
  }
  function reachOf(shift) {                                    // how far off the staff the notes would go
    const steps = shiftedNotes(shift, shifting.to).map(({ note }) => stepFromPitch(note.pitch, note.staff));
    return { over: steps.filter(s => s < lowest || s > highest).length, many: steps.filter(s => ledgerSteps(s).length > SETUP.transpose.manyLedgers).length };
  }
  $("transpose").addEventListener("click", () => {
    guess = null; drawGuess();
    if (shifting) shifting = null;
    else {
      const heard = enteredNotes(), best = heard.length ? findKeys(heard)[0] : null, now = sheet().key;
      const fits = key => heard.filter(n => n.sign === signFromKey(n.letter, key)).length;
      const wrong = best && best.key !== now && fits(best.key) > fits(now), from = wrong ? best.key : now;       // the song may be set to another key than it is written in
      shifting = { from, to: from, way: "", minor: best && best.key === from ? best.minor : null, wrong, empty: !heard.length };
      $("shiftcopy").checked = SETUP.transpose.copy;
    }
    drawShift(); if (shifting) $("shiftto").focus(); stickTools();
  });
  function drawShift() {
    $("shift").hidden = !shifting;
    if (!shifting) return;
    const { from, to } = shifting, w = ways(), half = n => `${Math.abs(n)} half step${Math.abs(n) === 1 ? "" : "s"}`, same = w.up.halves === 0;
    const way = shifting.way || (w.up.halves <= 6 ? "up" : "down"), other = way === "up" ? "down" : "up";      // the shorter way, unless chosen
    for (const [id, v] of [["shiftfrom", from], ["shiftto", to]]) $(id).innerHTML = keyList.map(k => `<option value="${k}" ${k === v ? "selected" : ""}>${keyLabel(k)}</option>`).join("");
    $("shiftway").innerHTML = same ? `<option>no change in sound</option>` : ["up", "down"].map(d => `<option value="${d}" ${d === way ? "selected" : ""}>${d} ${half(w[d].halves)}</option>`).join("");
    $("shiftway").disabled = same;
    const here = reachOf(w[way]), there = same ? null : reachOf(w[other]), notes = n => `${n} ${noun()}${n > 1 ? "s" : ""}`, limit = SETUP.transpose.manyLedgers;
    const better = there && !there.over && there.many < (here.over || here.many) ? ` Going ${other} needs ${there.many ? `it for only ${notes(there.many)}` : "no more than that"}.` : "";
    $("shiftgo").disabled = from === to || here.over > 0 || shifting.empty;
    $("shiftnote").innerHTML = shifting.empty ? "Enter some notes first."
      : here.over ? `<span class="warn">${notes(here.over)} would go too far off the staff, so this way is not possible.</span>${there && !there.over ? ` Choose ${other} instead.` : ""}`
      : here.many ? `<span class="warn">${notes(here.many)} would need more than ${limit} ledger lines, which is hard to read.</span>${better}`
      : from === to ? (shifting.wrong ? `This song is set to ${sheet().noKey ? SETUP.findKey.noKey.toLowerCase() : keyLabel(sheet().key)}, but its notes fit <b>${nameOfKey(from)}</b> better, so it starts from there. Change From if that is wrong. Then choose the new key.` : "Choose the new key. Every note stays on its own staff.")
      : `Every note stays on its own staff. The chords and the typed notes go along.`;
  }
  for (const [id, field] of [["shiftfrom", "from"], ["shiftto", "to"], ["shiftway", "way"]]) $(id).addEventListener("change", e => {
    shifting[field] = field === "way" ? e.target.value : Number(e.target.value);
    if (field !== "way") shifting.way = "";
    if (field === "from") { shifting.wrong = false; shifting.minor = null; }
    drawShift();
  });
  $("shiftno").addEventListener("click", () => { shifting = null; drawShift(); stickTools(); $("transpose").focus(); });
  $("shiftgo").addEventListener("click", () => {
    const { to } = shifting, w = ways(), way = $("shiftway").disabled ? "up" : $("shiftway").value, shift = w[way], name = nameOfKey(to), old = sheet(), typed = L.plainLetters === "typed";
    const list = shiftedNotes(shift, to), bars = M().bars && M().signLasts === "bar";
    const tiles = old.tiles.map(row => row.map(t => { const from = LETTER_ORDER.indexOf(t.letter), n = shiftNote(35 + from, tileSign(t) ?? signFromKey(from, old.key), shift, to); return { ...t, letter: LETTER_ORDER[n.pitch % 7], sign: !typed && n.sign === signFromKey(n.pitch, to) ? null : n.sign }; }));
    const chords = old.chords.map(c => ({ ...c, text: shiftChord(c.text, shift, to).slice(0, K.longest) })), odd = [...new Set(old.chords.filter(c => c.text !== "N.C." && !readChord(c.text)).map(c => c.text))];
    let notes = list.map(({ note, sounds, explicit }) => ({ ...note, sign: sounds === signFromKey(note.pitch, to) && !(bars && explicit) ? null : sounds }));
    if (bars) {                                                // an earlier sign in the bar may still count
      const keep = book, want = new Map(list.map(x => [x.note.id, x.sounds]));
      for (const n of [...notes].sort((a, b) => a.start - b.start)) {
        book = { ...book, bars: { ...old, key: to, notes } };
        if (signOf(notes.find(o => o.id === n.id)) !== want.get(n.id)) notes = notes.map(o => o.id === n.id ? { ...o, sign: want.get(n.id) } : o);
      }
      book = keep;
    }
    const copy = $("shiftcopy").checked;
    if (copy) {
      const song = { ...JSON.parse(JSON.stringify(book)), id: makeId(), title: `${(book.title || SETUP.songs.untitled).slice(0, 60)} (${name})` };
      library.songs.splice(library.songs.indexOf(book) + 1, 0, song);
      openSong(song);
    }
    change({ key: to, noKey: false, notes, chords, tiles }, `${copy ? "This is a copy, now" : "Now"} in ${name}${shift.halves ? `, ${Math.abs(shift.halves)} half step${Math.abs(shift.halves) > 1 ? "s" : ""} ${way}` : ""}.${odd.length ? ` DropNote does not know the chord ${odd.join(", ")}, so that stays as it was.` : ""}`);
  });

  /* ---- the Setup screen ---- */
  const sample = { ...newSong(), notes: { ...blank(), staff: "treble", key: 1, notes: [30, 32, 34, 36, 38, 36, 34, 32].map((pitch, place) => ({ id: place + 1, staff: "treble", place, pitch, sign: null })), chords: [{ id: 1, place: 0, text: "G" }, { id: 2, place: 4, text: "D7" }] } };
  const shown = (item, v) => item.unit === "%" ? Math.round(v * 100) + "%" : String(v);
  function optionRow(item, i) {
    const v = readOption(item.path), id = `opt-${i}`, at = Array.isArray(v) ? v.join(",") : String(v);
    const control = item.kind === "switch" ? `<input type="checkbox" id="${id}" data-option="${i}" ${v ? "checked" : ""}>`
      : item.kind === "range" ? `<span><output>${shown(item, v)}</output><input type="range" id="${id}" data-option="${i}" min="${item.min}" max="${item.max}" step="${item.step}" value="${v}"></span>`
      : `<select id="${id}" data-option="${i}">${item.choices.map(c => `<option value="${escape(c[0])}" ${c[0] === at ? "selected" : ""}>${c[1]}</option>`).join("")}</select>`;
    return `<div class="option"><label for="${id}">${item.label}</label>${control}</div>`;
  }
  function drawSetup() {
    let i = 0;
    $("options").innerHTML = OPTIONS.map(g => { const rowsOf = g.items.map(item => optionRow(item, i++)).join(""); return g.group ? `<details><summary>${g.group}</summary>${rowsOf}</details>` : rowsOf; }).join("");
    drawSample();
  }
  function drawSample() {
    $("sample").innerHTML = songLines(sample)[0];
    const count = Object.keys(changed).length;
    $("resetnote").textContent = count ? `${count} option${count > 1 ? "s are" : " is"} changed from the default.` : "Everything is on its default.";
  }
  function setOption(item, value) {
    const before = SETUP.sheet.notesPerStaff;
    if (!writeOption(item, value)) return;
    const now = readOption(item.path);
    if (JSON.stringify(now) === JSON.stringify(readOption(item.path, FACTORY))) delete changed[item.path]; else changed[item.path] = Array.isArray(now) ? now.join(",") : now;
    afterSetup(before);
  }
  function afterSetup(placesBefore) {
    const places = SETUP.sheet.notesPerStaff;
    if (places !== placesBefore) {                             // the songs follow the new staff length; undo would bring back the old one, so it starts afresh
      for (const song of library.songs) song.notes = reflow(song.notes, placesBefore, places);
      library.perStaff = places; histories.clear(); nextAt = mark = null; save();
    }
    try { localStorage.setItem(choicesKey, JSON.stringify(changed)); } catch { /* storage is switched off */ }
    setPaper(); drawPalette(); drawChart();
  }
  $("setup").addEventListener("click", () => { closeChord(true); closeMenu(); showSetup = !showSetup; showSongs = false; showTitle(); draw(); scrollTo(0, 0); });
  $("options").addEventListener("input", e => {
    const item = allOptions[Number(e.target.dataset.option)];
    if (!item) return;
    if (item.path === "sheet.notesPerStaff" && e.type === "input") { e.target.parentElement.querySelector("output").textContent = e.target.value; return; }   // the songs move only once the slider is let go
    setOption(item, item.kind === "switch" ? e.target.checked : e.target.value);
    const out = e.target.parentElement.querySelector("output");
    if (out && item.kind === "range") out.textContent = shown(item, readOption(item.path));
    drawSample();
  });
  $("options").addEventListener("change", e => {
    const item = allOptions[Number(e.target.dataset.option)];
    if (item?.path === "sheet.notesPerStaff") { setOption(item, e.target.value); drawSample(); }
    if (item?.path.startsWith("sound.")) sound(60);
  });
  $("reset").addEventListener("click", () => {
    const before = SETUP.sheet.notesPerStaff, opened = [...$("options").querySelectorAll("details")].map(d => d.open);
    for (const item of allOptions) { const v = readOption(item.path, FACTORY); writeOption(item, Array.isArray(v) ? v.join(",") : v); }
    changed = {}; afterSetup(before); drawSetup();
    $("options").querySelectorAll("details").forEach((d, i) => d.open = opened[i]);
  });

  /* ---- your own text about the song. The arrow hides it here; whether it prints is a tick on the songs page ---- */
  function drawRemark() {
    $("remarktab").innerHTML = `${SETUP.remarks.title} ${chevron(library.remarks)}`; $("remarktab").setAttribute("aria-expanded", library.remarks);
    $("remark").hidden = !library.remarks;
    if ($("remark").value !== book.remark) $("remark").value = book.remark;
  }
  $("remark").placeholder = SETUP.remarks.hint; $("remark").maxLength = SETUP.remarks.longest;
  $("remark").addEventListener("input", e => { book.remark = e.target.value; save(); });
  $("remarktab").addEventListener("click", () => { library.remarks = !library.remarks; save(); drawRemark(); });

  /* ---- the songs page: every song, its order, what to print, and backups ---- */
  let deleted = null, note = "";
  const unfolded = new Set();                                  // the songs that show their full detail; the page opens as a list of titles
  const nameOf = song => song.title || SETUP.songs.untitled;
  const groupOf = song => song.pdf ? "sheets" : "blobs";       // the list a song stands in; all songs stay together in library.songs, so nothing changes in how they are kept
  const inGroup = group => library.songs.filter(song => groupOf(song) === group);
  const hasMusic = song => !song.pdf && song.notes.notes.length > 0;
  function drawSongs() {
    const focus = document.activeElement?.closest?.("#songlist [data-do]"), back = focus && [focus.closest(".song").dataset.song, focus.dataset.do];
    const item = (song, i, group) => {
      const lines = hasMusic(song) ? songLines(song) : [], name = escape(nameOf(song)), full = unfolded.has(song.id);
      return `<li class="song${song.print && lines.length ? " chosen" : ""}${full ? "" : " folded"}" data-song="${escape(song.id)}">
        <div class="songbar"><button data-do="grip" class="grip" aria-label="Move ${name}. Drag, or use the up and down arrows">⠿</button>
          <button data-do="open" class="name" title="Open this song">${name}</button>
          <label><input type="checkbox" data-do="print" ${song.print ? "checked" : ""} ${lines.length ? "" : "disabled"}> Print</label>
          <button data-do="more" class="more" aria-expanded="${full}" aria-label="Full detail of ${name}">${chevron(full)}</button></div>
        <div class="songbuttons"><button data-do="up" ${i ? "" : "disabled"}>Up</button><button data-do="down" ${i < group.length - 1 ? "" : "disabled"}>Down</button><button data-do="delete">Delete</button></div>
        <div class="first"><h2>${name}</h2>${lines[0] || `<p>${song.pdf ? "PDF sheet music. Open it to see it or print it." : "No blobs on the staff yet."}</p>`}</div>${lines.slice(1).join("")}<div class="remark${song.remark.trim() ? "" : " empty"}"><label>${SETUP.remarks.title}<textarea data-remark rows="2" maxlength="${SETUP.remarks.longest}" placeholder="${escape(SETUP.remarks.hint)}">${escape(song.remark)}</textarea></label><p>${escape(song.remark)}</p></div></li>`;
    };
    $("songlist").innerHTML = Object.entries(SETUP.songs.sections).map(([name, { title, empty }]) => {
      const group = inGroup(name);
      return `<section aria-labelledby="group-${name}"><h2 class="group" id="group-${name}">${escape(title)}</h2>${name === "sheets" ? `<div id="folderline" aria-live="polite"></div>` : ""}${group.length ? "" : `<p class="nosongs">${escape(empty)}</p>`}<ol class="songgroup" data-group="${name}">${group.map(item).join("")}</ol></section>`;
    }).join("");
    const chosen = library.songs.filter(song => song.print && hasMusic(song)).length;
    $("printsongs").textContent = chosen ? `Print ${chosen} song${chosen > 1 ? "s" : ""}` : "Print";
    $("printremarks").checked = library.printRemarks; document.body.classList.toggle("noremarks", !library.printRemarks);
    $("newpage").checked = library.newPage; document.body.classList.toggle("newpage", library.newPage);
    drawFolder();
    $("undelete").hidden = !deleted;
    $("songnote").textContent = note;
    if (back) { const el = $("songlist").querySelector(`[data-song="${back[0]}"] [data-do="${back[1]}"]`); (el?.disabled ? el.closest(".song").querySelector(".grip") : el)?.focus({ preventScroll: true }); }
  }
  function changeSongs(text = "") { note = text; save(); drawSongs(); }
  function openSong(song) { closeChord(true); closeMenu(); book = song; litId = 0; nextAt = mark = null; box = { row: 0, col: 0 }; justTyped = typing = false; message = ""; showSongs = showSetup = false; guess = shifting = null; showTitle(); drawPalette(); save(); draw(); scrollTo(0, 0); }
  function putInOrder(group, order) {                          // a new order for one list; the songs of the other list keep their places
    let next = 0;
    library.songs = library.songs.map(song => groupOf(song) === group ? order[next++] : song);
  }
  function moveSong(song, by) {                                // up (-1) or down (1) in its own list
    const group = groupOf(song), order = inGroup(group), from = order.indexOf(song), to = from + by;
    if (to < 0 || to >= order.length) return false;
    order.splice(to, 0, order.splice(from, 1)[0]);
    putInOrder(group, order);
    return true;
  }
  $("songs").addEventListener("click", () => { closeChord(true); closeMenu(); showSongs = !showSongs; showSetup = false; note = ""; showTitle(); draw(); scrollTo(0, 0); if (showSongs) storeSheets(); });
  $("newsong").addEventListener("click", () => { const song = newSong(); library.songs.push(song); library.open = true; openSong(song); titleBox.focus(); });
  $("newpage").addEventListener("change", e => { library.newPage = e.target.checked; changeSongs(); });
  $("printremarks").addEventListener("change", e => { library.printRemarks = e.target.checked; changeSongs(); });
  $("songlist").addEventListener("input", e => {
    if (!e.target.matches("[data-remark]")) return;
    const block = e.target.closest(".remark"), song = library.songs.find(x => x.id === e.target.closest(".song").dataset.song);
    song.remark = e.target.value; save();
    block.querySelector("p").textContent = song.remark; block.classList.toggle("empty", !song.remark.trim());      // the paragraph is what prints
  });
  $("undelete").addEventListener("click", () => { library.songs.splice(deleted.at, 0, deleted.song); const name = nameOf(deleted.song); deleted = null; changeSongs(`${name} is back.`); });
  $("printsongs").addEventListener("click", () => {
    if (!document.querySelector(".song.chosen")) { note = "Tick at least one song that has blobs on the staff."; return drawSongs(); }
    print();
  });
  $("songlist").addEventListener("click", e => {
    const b = e.target.closest("[data-do]"), song = b && library.songs.find(x => x.id === b.closest(".song").dataset.song);
    if (!song) return;
    const what = b.dataset.do, i = library.songs.indexOf(song);
    if (what === "print") { song.print = b.checked; changeSongs(); }
    if (what === "up" && moveSong(song, -1)) changeSongs();
    if (what === "down" && moveSong(song, 1)) changeSongs();
    if (what === "open") openSong(song);
    if (what === "more") {
      const full = !unfolded.has(song.id);
      if (full) unfolded.add(song.id); else unfolded.delete(song.id);
      b.closest(".song").classList.toggle("folded", !full); b.setAttribute("aria-expanded", full); b.innerHTML = chevron(full);
    }
    if (what === "delete") {
      deleted = { song, at: i }; library.songs.splice(i, 1);
      if (!library.songs.length) library.songs.push(newSong());
      if (book === song) book = library.songs[Math.min(i, library.songs.length - 1)];
      changeSongs(`${nameOf(song)} is deleted.`);
    }
  });
  $("songlist").addEventListener("keydown", e => {
    if (e.target.dataset.do !== "grip" || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const song = library.songs.find(x => x.id === e.target.closest(".song").dataset.song);
    if (moveSong(song, e.key === "ArrowUp" ? -1 : 1)) changeSongs();
  });
  /* Dragging a song by its grip: the music folds away so the whole list is in reach, and opens again afterwards. */
  let carry = null;
  $("songlist").addEventListener("pointerdown", e => {
    const grip = e.target.closest(".grip");
    if (!grip || e.button) return;
    e.preventDefault();
    const item = grip.closest(".song"), from = item.getBoundingClientRect().top;
    carry = { id: item.dataset.song, pointer: e.pointerId };
    document.body.classList.add("sorting"); item.classList.add("carried");
    scrollBy(0, item.getBoundingClientRect().top - from);
  });
  addEventListener("pointermove", e => {
    if (!carry || e.pointerId !== carry.pointer) return;
    const item = $("songlist").querySelector(".carried"), list = item?.parentElement;      // a song stays in its own list
    if (!item) return;                                         // the list was drawn again in the meantime
    if (e.clientY < head.offsetHeight + 20) scrollBy(0, -12); else if (e.clientY > innerHeight - 60) scrollBy(0, 12);
    const after = [...list.children].filter(x => x !== item).find(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    if (after ? item.nextElementSibling !== after : item !== list.lastElementChild) list.insertBefore(item, after || null);
  });
  function drop(e) {
    if (!carry || e.pointerId !== carry.pointer) return;
    const id = carry.id, list = $("songlist").querySelector(".carried")?.parentElement;
    carry = null; document.body.classList.remove("sorting");
    if (!list) return drawSongs();
    putInOrder(list.dataset.group, [...list.children].map(x => library.songs.find(s => s.id === x.dataset.song)));
    changeSongs();
    $("songlist").querySelector(`[data-song="${id}"]`)?.scrollIntoView({ block: "nearest" });
  }
  addEventListener("pointerup", drop); addEventListener("pointercancel", drop);

  /* What came from a backup: { time: when that backup was made, songs: { id: the sum of the song as it came } } */
  function backupMarks() { let m = null; try { m = JSON.parse(localStorage.getItem(SETUP.songs.backupMark)); } catch { /* none yet */ } return { time: Number(m?.time) || 0, songs: m?.songs && typeof m.songs === "object" ? m.songs : {} }; }
  const what = s => JSON.stringify(sorted([s.title, s.remark, s.notes, s.bars, s.pdf?.key, s.pdf?.shift]));
  function sum(song) { const t = what(song); let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) + c | 0; } return `${t.length}-${a >>> 0}-${b >>> 0}`; }
  $("backup").addEventListener("click", async () => {
    const pdfs = {}, known = backupMarks().songs;              // a backup holds the PDFs as well. unchanged = songs that only came from another backup, so they are never newer than the ones there
    for (const s of library.songs) if (s.pdf) { const bytes = await PdfFile.find(s.pdf.key).catch(() => null); if (bytes) pdfs[s.pdf.key] = PdfFile.toText(bytes); }
    const text = JSON.stringify({ ...JSON.parse(songsText()), saved: Date.now(), unchanged: library.songs.filter(s => known[s.id] === sum(s)).map(s => s.id), ...(Object.keys(pdfs).length ? { pdfs } : {}) }, null, 1);
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = `${SETUP.songs.backupName} ${day}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    note = "The backup is in your Downloads folder."; drawSongs();
  });
  $("restore").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    let data = null;
    try { data = JSON.parse(await file.text()); } catch { /* not a backup */ }
    if (!Array.isArray(data?.songs)) { note = "That file is not a DropNote backup."; return drawSongs(); }
    if (data.pdfs && typeof data.pdfs === "object") for (const [key, text] of Object.entries(data.pdfs)) try { if (!(await PdfFile.find(key))) await PdfFile.keep(key, PdfFile.fromText(text)); } catch { /* the page then asks for the PDF again */ }
    if (data.pdfs) navigator.storage?.persist?.().catch(() => {});                          // asks the browser not to clear them by itself
    /* A song that came from a backup and was not changed here since is brought up to date by a later backup. A song that was changed or made
       here is never written over: the one from the backup then comes next to it. */
    const { time: last, songs: known } = backupMarks(), time = Number.isFinite(data.saved) ? data.saved : 0, later = time > last, marks = { ...known }, echo = new Set(Array.isArray(data.unchanged) ? data.unchanged : []);
    let added = 0, updated = 0;
    for (const song of songsFrom(data)) {
      const at = library.songs.findIndex(x => x.id === song.id), mine = library.songs[at], id = song.id;
      if (mine && what(mine) !== what(song)) {
        if (later && known[id] === sum(mine) && !echo.has(id)) {
          if (song.pdf && mine.pdf) song.pdf = { ...song.pdf, letters: mine.pdf.letters, signs: mine.pdf.signs, size: mine.pdf.size };      // how large you look at it here stays
          song.print = mine.print; song.mode = mine.mode;
          library.songs[at] = song; updated++; marks[id] = sum(song);
          if (book === mine) book = song;
          for (const m of ["notes", "bars"]) histories.delete(id + m);                    // Undo would bring the old song back
        } else {
          song.id = makeId(); song.title = `${nameOf(song)} (backup)`;
          if (library.songs.some(x => what(x) === what(song))) continue;                   // it was put next to yours before
          library.songs.push(song); added++; continue;
        }
      } else if (!mine) { library.songs.push(song); added++; if (later) marks[id] = sum(song); }
    }
    if (later) try { localStorage.setItem(SETUP.songs.backupMark, JSON.stringify({ time, songs: marks })); } catch { /* storage is switched off */ }
    const many = (n, text) => n ? `${n} song${n > 1 ? "s" : ""} ${text}` : "";
    changeSongs(added || updated ? `${[many(updated, "brought up to date"), many(added, "added")].filter(Boolean).join(" and ")} from the backup.` : "Every song in that backup is already here.");
  });

  /* ---- PDF sheet music: the printed page as it is, with the letter written in every note ---- */
  let pdf = { key: "" }, pdfDrawn = 0;                         // pdf = the one that is open: { key, state: "busy" | "ready" | "missing" | "wrong", pages }
  const askKey = new Set(), keyOf = pages => sheetKey(pages, { sure: SETUP.pdf.keySure, few: SETUP.pdf.keyNotes });      // askKey = the sheets whose key panel is open
  function keyHere() {                                         // of the open sheet as it is kept; the preview of Transpose does not count
    const found = keyOf(pdf.pages), shift = book.pdf.shift;
    if (!found || !shift) return found;
    const { key } = shiftedKey(found.key, shift);
    return { ...found, key, list: found.list.map(k => ({ ...k, key, name: keyName(key, k.minor) })) };
  }
  /* One panel for the key: "This sheet is in" only corrects the name, "Transpose to" moves the notes */
  function drawKeyOf(ready) {                                  // the button, and the first half of the panel
    const now = titleKey(book.title), open = ready && askKey.has(book.id), notes = ready && pdf.pages.some(p => p.notes.length);
    $("pdfkey").textContent = (now ? `Key: ${now.name}` : "Set the key") + (notes ? " / Transpose" : ""); $("pdfkey").disabled = !ready; $("pdfkey").setAttribute("aria-expanded", open);
    $("keypanel").hidden = !open;
    if (!open) return;
    const found = keyHere(), signs = found && Math.abs(found.key), value = now ? `${now.key},${now.minor}` : "", option = (v, name) => `<option value="${v}" ${v === value ? "selected" : ""}>${name}</option>`;
    if (notes && !movingHere()) moving = { id: book.id, key: found.key, to: found.key, way: "" };
    $("homekey").innerHTML = option("", now ? "No key in the name" : "Choose the key") + [false, true].map(minor => keyList.map(k => option(`${k},${minor}`, keyName(k, minor))).join("")).join("");
    $("askkey").hidden = !!now;                                // without a key in the name it helps you to choose one
    const about = found ? `The sheet has ${signs ? `${signs} ${found.key > 0 ? "sharp" : "flat"}${signs > 1 ? "s" : ""}` : "no sharps or flats"} at the clef. That is ${found.list[0].name} or ${found.list[1].name}, and ${found.list[0].name} ${found.sure ? "fits the notes best" : "looks a little likelier"}.` : "The key cannot be read from this sheet, so choose it yourself.";
    $("askkey").innerHTML = `<p><b>Which key goes behind the name?</b> ${about}</p>${found ? found.list.map((k, i) => `<button data-home="${k.key},${k.minor}" class="${i ? "" : "best"}">${k.name}</button>`).join("") : ""}`;
  }
  function nameKey(value) {                                    // "1,false" = G major, "" = none
    const [key, minor] = value.split(",");
    book.title = titleWithKey(book.title, value ? keyName(Number(key), minor === "true") : "", 80);
    save(); showTitle(); drawPdf(); $("homekey").focus(); allowFolder().then(storeSheets);
  }
  function closeKey() { moving = null; askKey.delete(book.id); }
  $("pdfkey").addEventListener("click", () => { if (askKey.has(book.id)) closeKey(); else askKey.add(book.id); drawPdf(); });
  $("keyno").addEventListener("click", () => { closeKey(); drawPdf(); $("pdfkey").focus(); });
  $("askkey").addEventListener("click", e => { const b = e.target.closest("[data-home]"); if (b) nameKey(b.dataset.home); });
  $("homekey").addEventListener("change", e => nameKey(e.target.value));
  /* ---- Transpose for a PDF sheet: the page changes while you choose, and nothing is kept until you save it as a new sheet ---- */
  let moving = null;                                           // { id: the song, key, minor: as it is now (minor follows the name), to, way: "up" | "down" | "" }
  const movingHere = () => moving?.id === book.id ? moving : null;
  function movingShift(m = moving) {
    const w = { up: shiftBetween(m.key, m.to, true), down: shiftBetween(m.key, m.to, false) }, way = m.way || (w.up.halves <= 6 ? "up" : "down");
    return { w, way, shift: m.to === m.key ? book.pdf.shift : addShift(book.pdf.shift, m.key, m.to, w[way]) };
  }
  function shiftNow() { return movingHere() ? movingShift().shift : book.pdf?.shift; }
  function drawMoving(ready) {
    const m = ready && askKey.has(book.id) ? movingHere() : null;
    $("sheetshift").hidden = !m;
    if (!m) { $("sheetnote").textContent = ready ? "This changes only the name. The notes of this sheet cannot be read, so it cannot be transposed." : ""; return; }
    const named = titleKey(book.title), fits = named?.key === m.key;
    m.minor = fits ? named.minor : keyHere().list[0].minor;
    const { w, way, shift } = movingShift(), same = m.to === m.key, sound = w.up.halves === 0, half = n => `${Math.abs(n)} half step${Math.abs(n) === 1 ? "" : "s"}`, S = SETUP.pdf;
    $("sheetto").innerHTML = keyList.map(k => `<option value="${k}" ${k === m.to ? "selected" : ""}>${keyName(k, m.minor)}${k === m.key ? " (as it is now)" : k ? ` (${Math.abs(k)} ${k > 0 ? "sharp" : "flat"}${Math.abs(k) > 1 ? "s" : ""})` : ""}</option>`).join("");
    $("sheetway").innerHTML = sound ? `<option>no change in sound</option>` : ["up", "down"].map(d => `<option value="${d}" ${d === way ? "selected" : ""}>${d} ${half(w[d].halves)}</option>`).join(""); $("sheetway").disabled = sound;
    $("sheetsave").disabled = same;
    const plans = same || !shift ? [] : pdf.pages.map(p => PdfFile.shifted(p, shift).plan).filter(Boolean), many = plans.flatMap(p => p.info.ledgers).filter(n => n > S.manyLedgers).length, warn = [];
    if (many) warn.push(`${many} note${many > 1 ? "s need" : " needs"} more than ${S.manyLedgers} ledger lines, which is hard to read.`);
    if (!same && Math.abs(shift.letters) >= S.farSteps) warn.push(`The notes move far from where they were printed, so parts of the page may overlap.`);
    const other = way === "up" ? "down" : "up", there = addShift(book.pdf.shift, m.key, m.to, w[other]);
    if (warn.length && Math.abs(there.letters) < Math.abs(shift.letters)) warn.push(`Going ${other} is a smaller move.`);
    $("sheetnote").innerHTML = same ? `<b>This sheet is in</b> changes only the name. <b>Transpose to</b> moves the notes: the page shows it at once, and nothing is kept until you save it.${named && !fits ? ` The clef on the page shows ${keyLabel(m.key)}, not ${named.name}, so transposing starts from ${keyName(m.key, m.minor)}.` : ""}` : `${warn.length ? `<span class="warn">${warn.join(" ")}</span> ` : ""}This is how the new sheet will look. The title and other words printed on the page do not change.${!folder && SheetFolder.possible() ? " When you save it, the browser asks which folder it goes in. Choose your Sheet Music folder. You do this only once." : ""}`;
  }
  $("sheetto").addEventListener("change", e => { moving.to = Number(e.target.value); moving.way = ""; drawPdf(); });
  $("sheetway").addEventListener("change", e => { moving.way = e.target.value; drawPdf(); });
  $("sheetsave").addEventListener("click", async () => {
    const m = moving, { shift } = movingShift(), P = { ...book.pdf }; delete P.shift;
    const song = { ...JSON.parse(JSON.stringify(book)), id: makeId(), title: titleWithKey(titleWithKey(book.title || SETUP.songs.untitled, "", 80), keyName(m.to, m.minor), 80), pdf: { ...P, ...(shift.halves || shift.letters || shift.to !== shift.from ? { shift } : {}) } };
    library.songs.splice(library.songs.indexOf(book) + 1, 0, song);
    closeKey(); const allow = !folder && SheetFolder.possible() ? chooseFolder() : allowFolder(); openSong(song); await allow; storeSheets();       // the first time, the browser asks which folder
  });
  /* ---- Convert a scan: a message for Claude, ready to paste. DropNote sends nothing itself. It opens by itself for a sheet without notes ---- */
  const converting = new Map();                                // song id -> true or false: opened or closed by hand
  function convertText() {
    const V = SETUP.convert, record = folder?.files[idIn(folder.files, book)], file = record?.name || book.pdf.name || `${nameOf(book)}.pdf`;
    const place = record && V.folder.split(/[\\/]/).filter(Boolean).pop() !== folder.name ? `the folder "${folder.name}"` : V.folder;       // the sheets are stored in another folder than the one in setup.js
    const fill = { file, folder: place, title: nameOf(book), copy: `${file.replace(/\.pdf$/i, "")}${V.ending}.pdf` };
    return V.message.join("\n").replace(/\{(file|folder|title|copy)\}/g, (_, k) => fill[k]);
  }
  function drawConvert(ready, count) {
    const el = $("convert"), can = SETUP.convert.show && ready && !book.pdf.shift, open = can && (converting.get(book.id) ?? !count), box = $("converttext");
    $("pdfconvert").hidden = !can; $("pdfconvert").setAttribute("aria-expanded", open); el.hidden = !open;
    if (!open) return;
    const text = convertText();
    $("converthelp").textContent = `${count ? "Is this sheet a scan, or are notes missing?" : "DropNote cannot read the notes of a scan."} Claude can make a clean copy that it can read. Copy this message and paste it into your DropNote project in Claude.`;
    if (box.dataset.text !== text || box.dataset.song !== book.id) { box.value = box.dataset.text = text; box.dataset.song = book.id; $("convertnote").textContent = ""; }     // what you typed in it yourself stays
    $("convertpage").hidden = !SETUP.convert.page; $("convertpage").href = SETUP.convert.page;
  }
  $("pdfconvert").addEventListener("click", () => { closeKey(); converting.set(book.id, $("convert").hidden); drawPdf(); });
  $("convertno").addEventListener("click", () => { converting.set(book.id, false); drawPdf(); $("pdfconvert").focus(); });
  $("convertcopy").addEventListener("click", async () => {
    const box = $("converttext"); let done = false;
    try { await navigator.clipboard.writeText(box.value); done = true; } catch { box.select(); done = document.execCommand("copy"); }       // the second way is for a browser that does not allow the first
    if (!done) box.select();
    $("convertnote").textContent = done ? "Copied. Now paste it in Claude with Ctrl+V." : "The browser did not allow copying. The message is selected, so press Ctrl+C.";
  });
  /* The PDF of a sheet as it goes into the folder. A transposed one is a picture of each page, with the letters if they are on. */
  async function sheetBytes(song) {
    const bytes = await PdfFile.find(song.pdf.key), shift = song.pdf.shift;
    if (!bytes || !shift) return bytes;
    const { pages, doc } = await PdfFile.read(bytes), pictures = [];
    for (const p of pages) {
      const box = p.page.getViewport({ scale: 1 }), large = p.large || 1, view = p.page.getViewport({ scale: SETUP.pdf.saveDots / 72 / large }), canvas = document.createElement("canvas");
      canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
      await PdfFile.paint(p, shift, canvas, view);
      if (song.pdf.letters) {
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${box.width * 10} ${box.height * 10}" font-family="Figtree, 'Segoe UI', sans-serif" font-weight="800">${lettersOn(PdfFile.shifted(p, shift), box, song.pdf.signs)}</svg>`);
        await img.decode(); canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      }
      const blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", SETUP.pdf.saveQuality));
      pictures.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height, wide: box.width / large, high: box.height / large });
      canvas.width = canvas.height = 0;                        // gives the memory back
    }
    doc.loadingTask?.destroy?.();
    return PdfFile.fromPictures(pictures);
  }
  async function uploadPdf(files) {
    let last = null; const bad = [];
    await allowFolder();
    for (const file of files) {
      note = `Reading ${file.name} ...`; $("songnote").textContent = note;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer()), read = await PdfFile.read(bytes), key = makeId();
        await PdfFile.keep(key, bytes);
        const name = file.name.replace(/\.pdf$/i, "").replace(/_+/g, " ").trim().slice(0, 80), found = SETUP.pdf.keyInName && !titleKey(name) ? keyOf(read.pages) : null;
        const song = { ...newSong(), title: found?.sure ? titleWithKey(name, found.list[0].name, 80) : name, pdf: { key, name: file.name, letters: SETUP.pdf.letters, signs: SETUP.pdf.signs, size: 1 } };
        if (SETUP.pdf.keyInName && !found?.sure && !titleKey(name)) askKey.add(song.id);
        library.songs.push(song); last = song; pdf = { key, state: "ready", ...read };
      } catch (e) { console.warn(e); bad.push(file.name); }
    }
    navigator.storage?.persist?.().catch(() => {});            // asks the browser not to clear it by itself
    note = bad.length ? `${bad.join(", ")} could not be opened. Is it a PDF, without a password?` : "";
    if (last && !bad.length) openSong(last); else changeSongs(note);
    storeSheets();
  }
  $("pdfupload").addEventListener("change", e => { const files = [...e.target.files]; e.target.value = ""; if (files.length) uploadPdf(files); });
  async function findPdf(key) {
    pdf = { key, state: "busy" };
    let next = { key, state: "missing" };
    try { const bytes = await PdfFile.find(key); if (bytes) next = { key, state: "ready", ...await PdfFile.read(bytes) }; } catch (e) { console.warn(e); next.state = "wrong"; }
    if (pdf.key === key) { pdf = next; pdfDrawn = 0; if (book.pdf?.key === key && !showSongs && !showSetup) drawPdf(); }
  }
  $("pdfagainfile").addEventListener("change", async e => {    // the song is here, but its PDF is in another browser or was cleared
    const file = e.target.files[0], song = book; e.target.value = "";
    if (!file) return;
    try { const bytes = new Uint8Array(await file.arrayBuffer()), read = await PdfFile.read(bytes); await PdfFile.keep(song.pdf.key, bytes); pdf = { key: song.pdf.key, state: "ready", ...read }; pdfDrawn = 0; if (book === song) drawPdf(); }
    catch { $("pdfnote").textContent = `${file.name} could not be opened.`; }
  });
  function lettersOn(p, box, signs = book.pdf.signs) {                                 // the notes of one page with their letters, drawn over the printed ones
    const P = SETUP.pdf, k = 10, [ox, oy] = box.convertToViewportPoint(0, 0);              // k: drawn ten times as large, because letters cannot be measured well when they are small
    return p.notes.map(n => {
      const near = p.notes.filter(o => o !== n && Math.abs(o.x - n.x) < n.gap * 1.9 && Math.abs(o.y - n.y) < n.gap * P.noteSize), beside = near.some(o => Math.abs(o.x - n.x) > n.gap * 0.7 && Math.abs(o.y - n.y) < n.gap * 0.9);
      const free = Math.min(P.noteSize, ...near.filter(o => Math.abs(o.y - n.y) > n.gap * 0.7).map(o => Math.abs(o.y - n.y) / n.gap), beside ? 1 : 9);     // as high as the notes above and below leave room for
      const small = Math.min(1, n.w / n.gap / (n.kind === "black" ? 1.1 : 1.25)), h = n.gap * k * free * (small < 0.85 ? small : 1);   // a grace note stays small
      const text = noteLabel(((n.pitch % 7) + 7) % 7, 0, 0, { ...N, showLetter: true, showOctave: false, signInHead: "never" }) + (signs ? { 1: "♯", "-1": "♭", 2: "♯♯", "-2": "♭♭" }[n.sign] || "" : "");
      const wide = beside ? n.w * k : Math.max(n.w * k, h, richWidth(text, h * P.letterSize) + h * 0.42), open = n.kind !== "black";
      const x = (ox + n.x + n.w / 2) * k, y = (oy - n.y) * k, size = fitSize(text, h * P.letterSize, wide - h * 0.36);
      return `<rect x="${x - wide / 2}" y="${y - h / 2}" width="${wide}" height="${h}" rx="${h * 0.42}" fill="${open ? C.letter : C.head}" stroke="${open ? C.head : C.edge}" stroke-width="${h * (open ? 0.09 : 0.05)}"/>${richText(x, y, text, size, open ? C.head : C.letter)}`;
    }).join("");
  }
  const pageHtml = (p, box, i, shift) => `<canvas role="img" aria-label="Page ${i + 1} of ${pdf.pages.length}"></canvas><svg viewBox="0 0 ${box.width * 10} ${box.height * 10}" aria-hidden="true">${lettersOn(shift ? PdfFile.shifted(p, shift) : p, box)}</svg>`;
  async function paintPage(el, p, box, shift, width) {         // the printed page under the letters
    const canvas = el.firstChild, scale = Math.min(4000, width * Math.max(2, devicePixelRatio || 1)) / box.width, view = p.page.getViewport({ scale });
    canvas.width = Math.round(view.width); canvas.height = Math.round(view.height);
    try { await PdfFile.paint(p, shift, canvas, view); } catch (e) { console.warn(e); }
  }
  async function drawPdf() {
    const P = book.pdf, S = SETUP.pdf, holder = $("pdfpages");
    drawRemark();
    if (pdf.key !== P.key) findPdf(P.key);
    const ready = pdf.state === "ready", count = ready ? pdf.pages.reduce((n, p) => n + p.notes.length, 0) : 0, at = S.sizes.reduce((a, b, i) => Math.abs(b - P.size) < Math.abs(S.sizes[a] - P.size) ? i : a, 0);
    $("pdfletters").checked = P.letters; $("pdfsign").checked = P.signs;
    $("pdfletters").parentElement.hidden = $("pdfsigns").hidden = ready && !count;
    document.body.classList.toggle("noletters", !P.letters);
    $("pdfsize").textContent = Math.round(P.size * 100) + "%"; $("pdfless").disabled = at === 0; $("pdfmore").disabled = at === S.sizes.length - 1;
    $("pdfprint").disabled = !ready; $("fullpage").disabled = !ready || opening; $("pdfagain").hidden = pdf.state !== "missing" && pdf.state !== "wrong";
    $("pdfnote").textContent = pdf.state === "busy" ? "Reading the sheet ..." : pdf.state === "missing" ? "The PDF of this song is not in this browser." : pdf.state === "wrong" ? "The PDF of this song could not be opened."
      : count ? `${count} notes read.` : "No notes could be read, so there are no letters. This PDF is probably a scan, which is only a picture.";
    drawPlace(ready);
    drawKeyOf(ready); drawMoving(ready); drawConvert(ready, count); const shift = ready ? shiftNow() : null;
    if (!ready) { holder.replaceChildren(); pdfDrawn = 0; return; }
    const room = holder.clientWidth || innerWidth, width = Math.round(Math.min(room, S.widest) * P.size), mark = [P.key, width, P.signs, N.letters.join(), C.head, C.letter, JSON.stringify(shift || 0)].join("|");
    if (pdfDrawn === mark) return;
    pdfDrawn = mark;
    const old = holder.dataset.key === P.key ? holder.scrollHeight : 0, part = old ? scrollY / document.documentElement.scrollHeight : 0;
    const boxes = pdf.pages.map((p, i) => {
      const box = p.page.getViewport({ scale: 1 }), el = document.createElement("div"), h = width * box.height / box.width;
      el.className = "pdfpage"; el.style.width = width + "px"; el.style.height = h + "px"; el.style.aspectRatio = `${box.width} / ${box.height}`;
      el.innerHTML = pageHtml(p, box, i, shift);
      return { el, p, box };
    });
    holder.replaceChildren(...boxes.map(b => b.el)); holder.dataset.key = P.key;
    if (old) scrollTo(0, part * document.documentElement.scrollHeight);
    for (const { el, p, box } of boxes) {
      if (pdfDrawn !== mark) return;                           // something newer is being drawn
      await paintPage(el, p, box, shift, width);
    }
  }
  function setPdf(change) { Object.assign(book.pdf, change); save(); drawPdf(); }
  $("pdfletters").addEventListener("change", e => setPdf({ letters: e.target.checked }));
  $("pdfsign").addEventListener("change", e => setPdf({ signs: e.target.checked }));
  for (const [id, by] of [["pdfless", -1], ["pdfmore", 1]]) $(id).addEventListener("click", () => {
    const list = SETUP.pdf.sizes, now = list.reduce((a, b, i) => Math.abs(b - book.pdf.size) < Math.abs(list[a] - book.pdf.size) ? i : a, 0);
    setPdf({ size: list[Math.max(0, Math.min(list.length - 1, now + by))] });
  });
  $("pdfprint").addEventListener("click", () => print());

  /* ---- Play view ---- */
  let opening = false;
  $("fullpage").addEventListener("click", async () => {
    const after = () => { draw(); $("fullpage").focus({ preventScroll: true }); }, name = book.pdf ? "sheetSize" : "blobSize", item = allOptions.find(o => o.path === "fullPage." + name);
    const view = { size: SETUP.fullPage[name], sizes: SETUP.fullPage.sizes, keepSize: size => setOption(item, String(size)) };
    if (!book.pdf) { closeChord(true); closeMenu(); stopSong(); return FullPage.open({ ...view, blocks: lineBlocks(book) }, after); }
    if (opening || pdf.key !== book.pdf.key || pdf.state !== "ready") return;
    const song = book; opening = true; $("fullpage").disabled = true; $("pdfnote").textContent = "Opening Play view ...";
    await new Promise(done => setTimeout(done, 30));           // so that this is seen
    try { const blocks = await pageBlocks(shiftNow()); if (book === song && !showSongs && !showSetup) FullPage.open({ ...view, blocks }, after); } catch (e) { console.warn(e); }
    opening = false; if (!FullPage.isOpen()) draw();
  });
  function lineBlocks(song) {                                  // a blob song may be cut at every place, and Bars and time at a bar line
    const cuts = [], lines = songLines(song, song.mode, () => { for (let col = 1; col < page.perLine; col++) cuts.push(page.barX(col)); });
    return lines.map(line => {
      const [x0, y0, w, h] = line.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
      return { x0, x1: x0 + w, y0, y1: y0 + h, full: w, staff: true, bars: cuts, draw: (el, part) => { el.innerHTML = line.replace(/viewBox="[^"]+"/, `viewBox="${part.x0} ${part.y0} ${part.x1 - part.x0} ${part.y1 - part.y0}"`); } };
    });
  }
  /* A PDF: its pages are looked at once, to find the lines of music. In a block, 1 is a pixel of the page at the scale LOOK. */
  let looked = null;                                           // { mark, blocks }
  async function pageBlocks(shift) {
    const mark = [book.pdf.key, book.pdf.signs, N.letters.join(), C.head, C.letter, JSON.stringify(shift || 0)].join("|");
    if (looked?.mark === mark) return looked.blocks;
    const LOOK = 1200, pages = [], canvas = document.createElement("canvas"), middle = list => list.sort((a, b) => a - b)[list.length >> 1];
    for (const [i, p] of pdf.pages.entries()) {
      const box = p.page.getViewport({ scale: 1 }), k = LOOK / box.width, view = p.page.getViewport({ scale: k }), moved = shift ? PdfFile.shifted(p, shift) : p, [ox, oy] = box.convertToViewportPoint(0, 0);
      canvas.width = LOOK; canvas.height = Math.round(view.height);
      await PdfFile.paint(p, shift, canvas, view);
      const notes = moved.notes.map(n => ({ x: (ox + n.x) * k, y: (oy - n.y) * k, w: n.w * k })), gap = (middle(moved.notes.map(n => n.gap)) || 5) * k;
      const found = cutSheet(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, gap, notes);
      pages.push({ ...found, i, p, box, k, gap, high: canvas.height, letters: lettersOn(moved, box) });
    }
    canvas.width = canvas.height = 0;
    const some = pages.filter(q => q.blocks.length), x0 = Math.max(0, Math.min(...some.map(q => q.left - q.gap * 0.4))), x1 = Math.min(LOOK, Math.max(...some.map(q => q.right + q.gap * 0.4)));       // the same for every page, so the notes are as large everywhere
    let last = null, line = Promise.resolve();                 // last = { i, scale, canvas }: the page that was drawn last, because the next part is mostly on the same one
    const paint = (q, part, scale, gone, el) => line = line.then(async () => {
      if (gone()) return;
      const sharp = Math.min(3200 / LOOK, scale * Math.max(1.5, devicePixelRatio || 1));
      if (last?.i !== q.i || last.sharp !== sharp) {
        const big = last?.canvas || document.createElement("canvas"), view = q.p.page.getViewport({ scale: q.k * sharp }); last = null;
        big.width = Math.round(view.width); big.height = Math.round(view.height); await PdfFile.paint(q.p, shift, big, view); last = { i: q.i, sharp, canvas: big };
      }
      const c = el.querySelector("canvas"); if (!c) return;    // scrolled away in the meantime
      const w = part.x1 - part.x0, h = part.y1 - part.y0;
      c.width = Math.round(w * sharp); c.height = Math.round(h * sharp); c.getContext("2d").drawImage(last.canvas, part.x0 * sharp, part.y0 * sharp, w * sharp, h * sharp, 0, 0, c.width, c.height);
    }).catch(e => { last = null; console.warn(e); });
    const blocks = some.flatMap(q => q.blocks.map((b, n) => {
      const room = Math.min(q.gap, n ? (b.top - q.blocks[n - 1].bottom) / 2 : b.top), under = Math.min(q.gap, n < q.blocks.length - 1 ? (q.blocks[n + 1].top - b.bottom) / 2 : q.high - b.bottom), u = q.k / 10;       // a letter is a little higher than the note under it
      return { x0, x1, y0: b.top - room, y1: b.bottom + under, full: x1 - x0, staff: b.staff, bars: b.bars, draw: (el, part, scale, gone) => {
        el.innerHTML = `<canvas role="img" aria-label="Page ${q.i + 1}"></canvas><svg class="over" viewBox="${part.x0 / u} ${part.y0 / u} ${(part.x1 - part.x0) / u} ${(part.y1 - part.y0) / u}" preserveAspectRatio="none" aria-hidden="true">${q.letters}</svg>`;
        paint(q, part, scale, gone, el);
      } };
    }));
    looked = { mark, blocks };
    return blocks;
  }

  /* ---- the folder on the computer where every PDF sheet is stored as well, under the name of the song ---- */
  let folder = null, folderBusy = false, folderAgain = false;  // folder = { handle, name: as shown, files: { pdf key, or song id of a transposed copy: record }, state: "asking" | "saving" | "saved" | "trouble", text }
  const allowed = async (handle, ask) => { try { return await handle[ask ? "requestPermission" : "queryPermission"]({ mode: "readwrite" }) === "granted"; } catch { return false; } };
  async function allowFolder() {                               // the browser only shows its question right after a click
    if (folder?.state === "asking" && await allowed(folder.handle, true)) { folder.state = "saving"; drawFolder(); }
  }
  async function storeSheets() {
    if (!folder || folder.state === "asking") return;
    if (folderBusy) { folderAgain = true; return; }
    folderBusy = true; folderAgain = false;
    const now = folder; now.state = "saving"; showFolder();
    try {
      const place = await SheetFolder.inner(now.handle, SETUP.pdf.folder), inside = place !== now.handle;
      now.name = !inside ? place.name : `${now.handle.name} \\ ${place.name}`;
      for (const song of library.songs.filter(s => s.pdf)) {
        const id = idIn(now.files, song), was = now.files[id];
        if (was?.title === nameOf(song)) continue;
        const bytes = await sheetBytes(song);
        if (!bytes) continue;                                  // this browser does not have the PDF
        now.files[id] = await SheetFolder.store(place, nameOf(song), bytes, was);
        if (folder !== now) break;
        await SheetFolder.remember({ handle: now.handle, files: now.files });
      }
      now.state = "saved";
    } catch (e) {
      console.warn(e);
      if (e.name === "NotAllowedError") now.state = "asking";
      else Object.assign(now, { state: "trouble", text: e.name === "NotFoundError" ? "The folder is not where it was. Was it moved, renamed or deleted?" : "Another program may have a file open." });
    } finally { folderBusy = false; }
    showFolder();
    if (folderAgain) storeSheets();
  }
  function showFolder() { drawFolder(); if (book.pdf && !showSongs && !showSetup) drawPdf(); }
  function drawFolder() {
    const el = $("folderline");
    if (!el) return;
    const name = folder && `<b>${escape(folder.name)}</b>`, button = (act, text) => `<button data-folder="${act}">${text}</button>`, text = !SheetFolder.possible() ? ""
      : !folder ? `<span>The PDFs are kept in this browser only.</span>${button("choose", "Store them in a folder")}`
      : folder.state === "asking" ? `<span>New sheets are not being stored in the folder ${name} yet.</span>${button("allow", "Carry on storing")}${button("choose", "Change")}`
      : folder.state === "trouble" ? `<span>Not stored in the folder ${name}. ${folder.text}</span>${button("again", "Try again")}${button("choose", "Change")}`
      : `<span>${folder.state === "saving" ? "Storing the sheets in the folder" : "The sheets are stored in the folder"} ${name}.</span>${button("choose", "Change")}`;
    if (el.innerHTML !== text) el.innerHTML = text;
  }
  /* Under the buttons of an open sheet: where its file is, or what to do when it is not in the folder. */
  const idIn = (files, song) => files[song.id] || song.pdf.shift || library.songs.find(s => s.pdf?.key === song.pdf.key && !s.pdf.shift) !== song ? song.id : song.pdf.key;       // a transposed copy has the same PDF as its original
  function drawPlace(ready) {
    const el = $("pdffolder"), button = (act, text) => `<button data-folder="${act}">${text}</button>`, record = folder && book.pdf && folder.files[idIn(folder.files, book)], name = folder && `<b>${escape(folder.name)}</b>`;
    const text = !ready || !SheetFolder.possible() ? ""
      : !folder ? `<span>${folderNote || "This sheet is only in DropNote, not in a folder on the computer."}</span>${button("choose", "Store in a folder")}`
      : folder.state === "asking" ? `<span>Not saved in the folder ${name} yet, because the browser wants your permission again.</span>${button("allow", "Save it there")}`
      : folder.state === "trouble" ? `<span>Not saved in the folder ${name}. ${folder.text}</span>${button("again", "Try again")}${button("choose", "Choose another folder")}`
      : folder.state === "saving" ? `<span>Saving it in the folder ${name} ...</span>`
      : record ? `<span>Kept in the folder ${name} as <b>${escape(record.name)}</b></span>` : `<span>Not in the folder ${name}, because its PDF could not be found.</span>`;
    if (el.innerHTML !== text) el.innerHTML = text;
  }
  let folderNote = "";                                         // why no folder was linked, for the open sheet
  const tellFolder = text => { folderNote = text; if (showSongs) { note = text; drawSongs(); } else showFolder(); };
  async function chooseFolder() {                              // must come right after a click, or the browser does not open its window
    let handle;
    try { handle = await SheetFolder.pick(); } catch (e) { if (e.name !== "AbortError") tellFolder("The browser could not open that folder."); return; }
    if (!(await allowed(handle, false)) && !(await allowed(handle, true))) return tellFolder("The browser was not allowed to write in that folder, so nothing has changed.");
    const again = folder && await folder.handle.isSameEntry(handle).catch(() => false);
    folder = { handle, name: handle.name, files: again ? folder.files : {}, state: "saving", text: "" }; folderNote = "";
    await SheetFolder.remember({ handle, files: folder.files }).catch(() => {});
  }
  document.addEventListener("click", async e => {
    const act = e.target.closest?.("[data-folder]")?.dataset.folder;
    if (act === "choose") { const was = folder; await chooseFolder(); if (folder !== was) storeSheets(); }
    if (act === "allow") { await allowFolder(); storeSheets(); }
    if (act === "again") storeSheets();
  });
  async function startFolder() {
    if (!SheetFolder.possible()) return;
    const found = await SheetFolder.remembered().catch(() => null);
    if (!found?.handle || folder) return;
    folder = { handle: found.handle, name: found.handle.name, files: found.files || {}, state: "asking", text: "" };
    if (await allowed(folder.handle, false)) { folder.state = "saving"; storeSheets(); }
    showFolder();
  }

  /* ---- the song file: every change is also written to a file on the computer ---- */
  const songsText = () => JSON.stringify({ app: "DropNote", version: 2, perStaff: library.perStaff, songs: library.songs }, null, 1);
  const songsFrom = data => data.songs.map(saved => { const song = cleanSong(saved); song.notes = reflow(song.notes, Number.isInteger(data.perStaff) && data.perStaff > 0 ? data.perStaff : 14, SETUP.sheet.notesPerStaff); song.notes = settled(song.notes); return song; });
  const keep = SETUP.songFile;
  let file = null, fileTimer = 0, fileBusy = false, fileAgain = false, choosing = false;      // file = { handle, base, time, state: "asking" | "saving" | "saved" | "trouble", at, text }
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
  const sameSong = (a, b) => JSON.stringify(sorted(cleanSong(a))) === JSON.stringify(sorted(cleanSong(b)));
  const emptySong = s => !s.pdf && !s.title && !s.remark && [s.notes, s.bars].every(x => !x.notes.length && !x.chords.length && !x.tiles.flat().length);
  function parseSongs(text) { try { const data = JSON.parse(text); return Array.isArray(data?.songs) ? songsFrom(data) : null; } catch { return null; } }

  function takeIn(theirs) {                                    // the file holds something this browser has not seen yet
    const base = file.base ? parseSongs(file.base) : null;
    const mine = library.songs.filter(s => !theirs.length || !emptySong(s) || base?.some(b => b.id === s.id));
    const all = mergeSongs(base, mine, theirs, sameSong, s => ({ ...s, id: makeId(), title: `${nameOf(s)} (from the file)`.slice(0, 80) }));
    if (!all.length) all.push(newSong());
    if (all.length === library.songs.length && all.every((s, i) => s === library.songs[i])) return;
    closeChord(true); closeMenu();
    library.songs = all;
    if (!all.includes(book)) { histories.clear(); book = all.find(s => s.id === book.id) || all[0]; litId = 0; nextAt = mark = null; box = { row: 0, col: 0 }; typing = false; }
    library.current = book.id; library.count++;
    try { localStorage.setItem(SETUP.app.saveKey, JSON.stringify(library)); } catch { /* storage is switched off */ }
    showTitle(); drawPalette(); if (!showSetup) draw();
  }
  function fileSoon(wait = keep.delay) {
    if (!file || file.state === "asking") return;
    clearTimeout(fileTimer); fileTimer = setTimeout(keepFile, wait);
  }
  async function keepFile() {                                  // reads the file if something else changed it, then writes the songs
    if (!file || file.state === "asking") return;
    if (fileBusy || drag) { fileAgain = true; if (drag) fileSoon(); return; }
    fileBusy = true; fileAgain = false;
    const now = file;
    try {
      if (now.time === null || await SongFile.time(now.handle) !== now.time) {
        const found = await SongFile.read(now.handle), theirs = parseSongs(found.text);
        if (!theirs && found.text.trim()) throw Object.assign(new Error(), { name: "NotSongs" });             // never write over something that is not ours
        if (file !== now) return;
        if (theirs) takeIn(theirs);
        now.time = found.time; if (theirs) now.base = found.text;
      }
      const text = songsText(), count = library.count;
      if (text !== now.base) { await SongFile.write(now.handle, text); now.time = await SongFile.time(now.handle); now.base = text; }
      if (file !== now) return;
      await SongFile.remember({ handle: now.handle, base: now.base, time: now.time, count }).catch(() => {});
      Object.assign(now, { state: "saved", at: new Date() });
      if (count !== library.count) fileAgain = true;
    } catch (e) {
      if (e.name === "NotAllowedError") now.state = "asking";
      else {
        Object.assign(now, { state: "trouble", text: e.name === "NotFoundError" ? "The file is not where it was. Was it moved, renamed or deleted?" : e.name === "NotSongs" ? "That file does not hold DropNote songs, so it was left alone." : "Another program may have the file open. DropNote keeps trying." });
        if (!["NotFoundError", "NotSongs"].includes(e.name)) fileTimer = setTimeout(keepFile, keep.retry);
      }
    } finally { fileBusy = false; }
    drawFile();
    if (fileAgain) fileSoon();
  }
  function drawFile() {
    const name = file && escape(file.handle.name), bar = $("filebar"), line = $("fileline"), button = (act, text) => `<button data-file="${act}">${text}</button>`;
    const trouble = file?.state === "asking" ? `<span>Your songs are not being saved to ${name} yet.</span>${button("allow", "Carry on saving")}`
      : file?.state === "trouble" ? `<span>Not saved to ${name}. ${file.text}</span>${button("again", "Try again")}${showSongs ? "" : button("songs", "Choose a file")}` : "";
    bar.hidden = !trouble; if (bar.innerHTML !== trouble) bar.innerHTML = trouble;
    const clock = file?.at ? file.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    line.innerHTML = !SongFile.possible() ? `<span>Your songs are kept in this browser only. Save a backup now and then.</span>`
      : choosing ? `${button("new", "Make a new file")}${button("old", "Use a DropNote file I already have")}${file ? button("stop", "Stop using a file") : ""}${button("cancel", "Cancel")}`
      : file ? `<span>${file.state === "saved" ? `Your songs are saved in <b>${name}</b>. Last saved at ${clock}.` : `Your songs go to <b>${name}</b>.`}</span>${button("choose", "Change")}`
      : `<span>Your songs are kept in this browser only.</span>${button("choose", "Keep them in a file")}`;
  }
  async function chooseFile(pick) {
    let handle;
    try {
      handle = await pick();
      if (await handle.queryPermission({ mode: "readwrite" }) !== "granted" && await handle.requestPermission({ mode: "readwrite" }) !== "granted") { note = "The browser was not allowed to write to that file, so nothing has changed."; return drawSongs(); }
    } catch (e) {
      if (e.name !== "AbortError") { note = "The browser could not open that file."; drawSongs(); }
      return;
    }
    clearTimeout(fileTimer);
    file = { handle, base: null, time: null, state: "saving", at: null, text: "" }; choosing = false; note = "";
    drawFile(); keepFile();
    navigator.storage?.persist?.().catch(() => {});            // asks the browser not to clear its own copy to make room
  }
  document.addEventListener("click", async e => {
    const act = e.target.closest?.("[data-file]")?.dataset.file;
    if (!act) return;
    if (act === "choose" || act === "cancel") { choosing = act === "choose"; drawFile(); $("fileline").querySelector("button")?.focus(); }
    if (act === "new") chooseFile(() => SongFile.pickNew(keep.name));
    if (act === "old") chooseFile(SongFile.pickOld);
    if (act === "stop") { clearTimeout(fileTimer); file = null; choosing = false; SongFile.forget().catch(() => {}); note = "The file stays where it is, but new changes are kept in this browser only."; drawSongs(); drawFile(); }
    if (act === "songs") { choosing = true; if (!showSongs) $("songs").click(); drawFile(); }
    if (act === "again") keepFile();
    if (act === "allow") {
      try { if (await file.handle.requestPermission({ mode: "readwrite" }) !== "granted") return; } catch { return; }
      file.state = "saving"; drawFile(); keepFile();
    }
  });
  addEventListener("focus", () => { if (file?.state === "saved") fileSoon(0); });              // the file may have been changed elsewhere in the meantime
  document.addEventListener("visibilitychange", () => { if (document.hidden && file) fileSoon(0); });
  async function startFile() {
    drawFile();
    if (!SongFile.possible()) return;
    const found = await SongFile.remembered().catch(() => null);
    if (!found?.handle || file) return;
    const known = library.count >= found.count && found.count > 0;                             // if this browser lost its own songs, that must not look like deleting them
    file = { handle: found.handle, base: known ? found.base : null, time: null, state: "asking", at: null, text: "" };
    if (await file.handle.queryPermission({ mode: "readwrite" }).catch(() => "prompt") === "granted") { file.state = "saving"; keepFile(); }
    drawFile();
  }

  /* ---- start ---- */
  function drawPalette() {
    const w = M().headWidth * gap, h = M().stems ? gap * (N.stemLength + 1) : M().headHeight * gap + 4;
    palette.innerHTML = `<svg width="${w + 6}" height="${h}" viewBox="${-w / 2 - 3} ${M().stems ? -h + half + 2 : -h / 2} ${w + 6} ${h}" aria-hidden="true">${noteShape(0, 0, 0, "", "currentColor")}</svg>${M().tile}`;
  }
  load();
  showSongs = SETUP.app.opensOn === "songs";
  const option = (value, text) => `<option value="${value}">${text}</option>`;
  const times = [...new Set([...choices.times, book.bars.time])];
  $("modes").innerHTML = Object.entries(modes).map(([k, m]) => `<button data-mode="${k}">${m.name}</button>`).join("");
  $("modes").addEventListener("click", e => { const k = e.target.dataset.mode; if (k && k !== book.mode) setMode(k); });
  $("staff").innerHTML = Object.entries(choices.staves).map(([v, t]) => option(v, t)).join("");
  $("key").innerHTML = option("none", SETUP.findKey.noKey) + [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7].map(k => option(k, keyLabel(k))).join("");
  $("time").innerHTML = times.map(t => option(t, t)).join("");
  function showTitle() { titleBox.value = book.title; document.title = showSetup ? "Setup – " + SETUP.app.name : showSongs ? SETUP.songs.backupName : (book.title ? book.title + " – " : "") + SETUP.app.name; }
  showTitle();
  const paper = document.head.appendChild(document.createElement("style"));
  const setPaper = () => { paper.textContent = `@page{size:${SETUP.songs.paper};margin:${SETUP.songs.margin}}`; };
  setPaper();
  titleBox.addEventListener("input", () => { book.title = titleBox.value; save(); showTitle(); if (book.pdf) { const ready = pdf.key === book.pdf.key && pdf.state === "ready"; drawKeyOf(ready); drawMoving(ready); } });
  titleBox.addEventListener("keydown", e => { if (e.key === "Enter") titleBox.blur(); });
  for (const b of document.querySelectorAll("[data-sign]")) b.innerHTML = signIcon({ "1": "sharp", "-1": "flat", "0": "natural" }[b.dataset.sign]);
  drawPalette();
  drawChart();
  const resize = new ResizeObserver(() => { if (!FullPage.isOpen() && !showSongs && !showSetup) draw(); });   // those pages do not depend on the width, and drawing them again would interrupt typing
  resize.observe(svg.parentElement);
  new ResizeObserver(() => { document.documentElement.style.setProperty("--head", head.offsetHeight + "px"); if (page && !showSongs && !showSetup && !book.pdf) stickTools(); }).observe(head);
  draw();
  document.fonts?.ready.then(draw);                            // measure the letters again once the typeface is in
  startFile(); startFolder();
}
