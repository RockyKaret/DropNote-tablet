/* Music rules. No drawing in here, so it can be tested on its own.

   pitch = a count of letter names: C0 is 0, D0 is 1 ... C4 (middle C) is 28.
   step  = position on the staff: 0 is the bottom line, 1 the first space, 8 the top line.
   ticks = time. A quarter note is 480, so no length ever needs a fraction. */

const QUARTER = 480;
const LETTER_ORDER = ["C", "D", "E", "F", "G", "A", "B"];

const CLEFS = {
  treble: { bottomLine: "E4", symbolStep: 2, sharps: [8, 5, 9, 6, 3, 7, 4], flats: [4, 7, 3, 6, 2, 5, 1] },
  bass:   { bottomLine: "G2", symbolStep: 6, sharps: [6, 3, 7, 4, 1, 5, 2], flats: [2, 5, 1, 4, 0, 3, -1] }
};

const STAVES = { treble: ["treble"], bass: ["bass"], piano: ["treble", "bass"] };

const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];       // flats are the same list backwards

const KEY_NAMES = {                                            // [major, minor]
  "-7": ["C♭", "A♭"], "-6": ["G♭", "E♭"], "-5": ["D♭", "B♭"], "-4": ["A♭", "F"], "-3": ["E♭", "C"],
  "-2": ["B♭", "G"], "-1": ["F", "D"], "0": ["C", "A"], "1": ["G", "E"], "2": ["D", "B"], "3": ["A", "F♯"],
  "4": ["E", "C♯"], "5": ["B", "G♯"], "6": ["F♯", "D♯"], "7": ["C♯", "A♯"]
};

function pitchFromName(name) {                       // "E4" -> 30
  return Number(name.slice(1)) * 7 + LETTER_ORDER.indexOf(name[0].toUpperCase());
}
function nameFromPitch(pitch) {                      // 30 -> "E4"
  return LETTER_ORDER[pitch % 7] + Math.floor(pitch / 7);
}
function stepFromPitch(pitch, clef) {
  return pitch - pitchFromName(CLEFS[clef].bottomLine);
}
function pitchFromStep(step, clef) {
  return step + pitchFromName(CLEFS[clef].bottomLine);
}
function stepFromHeight(bottomLineY, y, lineGap) {   // the snap
  return Math.round((bottomLineY - y) / (lineGap / 2));
}

function ledgerSteps(step) {                         // which short lines a note needs
  const lines = [];
  for (let s = -2; s >= step; s -= 2) lines.push(s);
  for (let s = 10; s <= step; s += 2) lines.push(s);
  return lines;
}

function keySteps(key, clef) {                       // where the sharps or flats are drawn
  return key >= 0 ? CLEFS[clef].sharps.slice(0, key) : CLEFS[clef].flats.slice(0, -key);
}
function signFromKey(pitch, key) {                   // 1 sharp, -1 flat, 0 neither
  const letter = LETTER_ORDER[pitch % 7], order = key >= 0 ? SHARP_ORDER : [...SHARP_ORDER].reverse();
  return order.slice(0, Math.abs(key)).includes(letter) ? Math.sign(key) : 0;
}
function keyLabel(key) {
  const n = Math.abs(key), [major, minor] = KEY_NAMES[key];
  return `${major} major / ${minor} minor` + (n ? ` (${n} ${key > 0 ? "sharp" : "flat"}${n > 1 ? "s" : ""})` : "");
}

function keyName(key, minor) {                       // 1 -> "G major"
  return `${KEY_NAMES[key][minor ? 1 : 0]} ${minor ? "minor" : "major"}`;
}
/* The key at the end of a song title: "Amazing Grace (G major)". The title is the only place where it is kept. */
const KEY_IN_TITLE = /\s*\(([A-G][♯♭#b]?) (major|minor)\)$/i;
function titleKey(title) {                           // "Amazing Grace (G major)" -> { key: 1, minor: false, name: "G major" }, or null
  const found = title.match(KEY_IN_TITLE), minor = found?.[2].toLowerCase() === "minor";
  const home = found && found[1][0].toUpperCase() + ({ "#": "♯", b: "♭" }[found[1][1]] || found[1][1] || "");
  const key = found && Object.keys(KEY_NAMES).map(Number).find(k => KEY_NAMES[k][minor ? 1 : 0] === home);
  return Number.isInteger(key) ? { key, minor, name: keyName(key, minor) } : null;
}
function titleWithKey(title, name, longest) {        // another key takes the place of the one that is there; no name takes it away
  const plain = titleKey(title) ? title.replace(KEY_IN_TITLE, "") : title, same = t => t.toLowerCase().replace(/[-_]/g, " ").replace(/#/g, "♯").replace(/([a-g])b /g, "$1♭ ");
  if (!name || same(plain).endsWith(" " + name.toLowerCase())) return plain;               // "Minuet in G major" says it already
  return `${plain.slice(0, longest - name.length - 3).trim()} (${name})`;
}

function barTicks(time) {                            // "3/4" -> 1440
  const [top, bottom] = time.split("/").map(Number);
  return top * QUARTER * 4 / bottom;
}

const SIGNS = { "-1": "♭", "0": "♮", "1": "♯" };

/* sign = a sharp, flat or natural given to this one note; null means "whatever the key says" */
function soundingSign(pitch, sign, key) {
  return sign === null || sign === undefined ? signFromKey(pitch, key) : sign;
}
function noteLabel(pitch, sign, key, notes) {        // the text inside the notehead
  if (!notes.showLetter) return "";
  const s = notes.signInHead === "sounds" ? soundingSign(pitch, sign, key) : 0;
  return notes.letters[pitch % 7] + (s ? SIGNS[s] : "") + (notes.showOctave ? Math.floor(pitch / 7) : "");
}

/* Piano keys are numbered in half steps; middle C is 60. */
function keyFromPitch(pitch, sign) {
  return 12 * (Math.floor(pitch / 7) + 1) + [0, 2, 4, 5, 7, 9, 11][pitch % 7] + sign;
}

/* The written note for a piano key. In order: the note the key signature already gives, the plain letter,
   and for the other black keys a flat in flat keys and a sharp in all others. */
function noteFromKey(number, key) {                  // 66 in G major -> { pitch of F4, sign 1 }
  const around = Math.floor(number / 12) * 7 - 7, pitches = Array.from({ length: 9 }, (_, i) => around - 1 + i);
  const find = signOfPitch => pitches.filter(p => p >= 0).map(p => ({ pitch: p, sign: signOfPitch(p) })).find(n => keyFromPitch(n.pitch, n.sign) === number);
  return find(p => signFromKey(p, key)) || find(() => 0) || find(() => key < 0 ? -1 : 1);
}

/* Which key do these notes fit? heard = [{ letter: 0 to 6 (C to B), sign }] in the order they are played.
   Each major and minor key is scored on three things: how closely the notes follow the usual pattern of that key
   (the Krumhansl-Kessler profiles), how many notes belong to its scale, and whether the tune starts or ends on its home note. */
function findKeys(heard) {
  const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const IN_MAJOR = [0, 2, 4, 5, 7, 9, 11], IN_MINOR = [0, 2, 3, 5, 7, 8, 10, 11];         // minor also uses its raised 7th
  const half = n => (([0, 2, 4, 5, 7, 9, 11][n.letter] + n.sign) % 12 + 12) % 12;
  const list = heard.map(half), count = Array(12).fill(0);
  list.forEach(h => count[h]++);
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const match = (a, b) => { const ma = mean(a), mb = mean(b); let top = 0, x = 0, y = 0; a.forEach((v, i) => { top += (v - ma) * (b[i] - mb); x += (v - ma) ** 2; y += (b[i] - mb) ** 2; }); return x && y ? top / Math.sqrt(x * y) : 0; };
  const out = [];
  for (let key = -6; key <= 6; key++) for (const minor of [false, true]) {
    const home = (((key * 7 + (minor ? 9 : 0)) % 12) + 12) % 12, profile = minor ? MINOR : MAJOR, scale = minor ? IN_MINOR : IN_MAJOR;
    const fits = list.filter(h => scale.includes((h - home + 12) % 12)).length;
    const spelled = heard.filter(n => n.sign === signFromKey(n.letter, key)).length;     // tells F sharp major from G flat major
    const score = match(count, profile.map((_, i) => profile[(i - home + 12) % 12])) + 0.9 * fits / list.length
      + (list.at(-1) === home ? 0.18 : 0) + (list[0] === home ? 0.05 : 0) + 0.03 * spelled / list.length - 0.002 * Math.abs(key) - (minor ? 0.02 : 0);
    out.push({ key, minor, score, fits, name: `${KEY_NAMES[key][minor ? 1 : 0]} ${minor ? "minor" : "major"}` });
  }
  return out.sort((a, b) => b.score - a.score);
}

/* ---- transposing: every note moves by the same number of letters and half steps, so a tune keeps its shape and its spelling ----
   shiftBetween(-2, 1, true) -> from B flat major up to G major: { letters: 5, halves: 9 } */
function shiftBetween(from, to, up) {
  const home = key => { const [letter, sign] = KEY_NAMES[key][0]; return { letter: LETTER_ORDER.indexOf(letter), half: [0, 2, 4, 5, 7, 9, 11][LETTER_ORDER.indexOf(letter)] + ({ "♯": 1, "♭": -1 }[sign] || 0) }; };
  const a = home(from), b = home(to), halves = ((b.half - a.half) % 12 + 12) % 12;
  let letters = ((b.letter - a.letter) % 7 + 7) % 7;
  if (letters - halves * 7 / 12 > 3.5) letters -= 7;           // C flat to B: the letter goes down but the sound stays
  if (halves * 7 / 12 - letters > 3.5) letters += 7;
  return up || !halves ? { letters, halves } : { letters: letters - 7, halves: halves - 12 };
}
function shiftNote(pitch, sign, shift, key) {                  // sign = what really sounds. Gives the new pitch and what must sound there
  const sounds = keyFromPitch(pitch, sign) + shift.halves, to = pitch + shift.letters, s = sounds - keyFromPitch(to, 0);
  return to >= 0 && Math.abs(s) <= 1 ? { pitch: to, sign: s } : noteFromKey(sounds, key);        // no double sharps or flats
}
function shiftChord(text, shift, key) {                        // "Gm7/D" -> "F♯m7/C♯"; a name that is not a chord stays as it is
  if (text === "N.C." || !readChord(text)) return text;
  return text.replace(/(^|\/)([A-G])([♯♭♮#b]?)/g, (_, before, letter, sign) => {
    const n = shiftNote(35 + LETTER_ORDER.indexOf(letter), { "♯": 1, "#": 1, "♭": -1, b: -1 }[sign] || 0, shift, key);
    return before + LETTER_ORDER[n.pitch % 7] + (n.sign ? SIGNS[n.sign] : "");
  });
}

/* The typed note list. tidyList swaps one character for one character, so the cursor never jumps. */
function tidyList(text) {                            // "f# bb en" -> "F♯ B♭ E♮"
  return text.replace(/([A-Ga-g])([#♯b♭nN♮]?)/g, (_, letter, sign) =>
    letter.toUpperCase() + ({ "#": "♯", b: "♭", n: "♮", N: "♮" }[sign] || sign));
}
function readList(text) {                            // rows of { letter, sign } or { wrong }
  return tidyList(text).split("\n").map(row => [...row.matchAll(/([A-G])([♯♭♮]?)|[^\s,\-|]/g)].map(m =>
    m[1] ? { letter: m[1], sign: m[2] ? { "♯": 1, "♭": -1, "♮": 0 }[m[2]] : null } : { wrong: m[0] }));
}
function tidyChord(text) {                           // "f#m7" -> "F♯m7", "nc" -> "N.C."
  const t = text.trim();
  if (/^n\.?\s*c\.?$/i.test(t)) return "N.C.";
  return t.replace(/(^|\/)([a-g])([#b]?)/gi, (_, before, letter, sign) => before + letter.toUpperCase() + ({ "#": "♯", b: "♭" }[sign] || sign));
}

/* ---- chords: which piano keys a written chord stands for ----
   "F♯m7/C♯" -> { root: 6, bass: 1, steps: [0, 3, 7, 10] }   steps = semitones above the root. N.C. gives no steps, an unknown chord gives null. */
function readChord(text) {
  if (text === "N.C.") return { root: 0, bass: 0, steps: [] };
  const key = (letter, sign) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] + ({ "♯": 1, "#": 1, "♭": 11, b: 11 }[sign] || 0)) % 12;
  const parts = text.trim().match(/^([A-G])([♯♭♮#b]?)(.*?)(?:\/([A-G])([♯♭♮#b]?))?$/);
  if (!parts) return null;
  const root = key(parts[1], parts[2]), bass = parts[4] ? key(parts[4], parts[5]) : root;
  let rest = parts[3].replace(/♯/g, "#").replace(/♭/g, "b").replace(/[\s(),]/g, ""), found = null;
  const take = pattern => { found = rest.match(pattern); if (found) rest = rest.slice(found[0].length); return found; };
  let third = 4, fifth = 7, seventh = 0, major = false, dim = false;
  const more = new Set();
  if (take(/^(maj|Maj|MAJ|Ma|ma(?!dd)|M|Δ|△)/)) { major = true; if ("Δ△".includes(found[0])) seventh = 11; }
  else if (take(/^(min|Min|mi|m|-(?!\d))/)) { third = 3; if (take(/^(maj|Maj|Ma|M|Δ|△)/)) major = true; }
  else if (take(/^(dim|°|o(?!mit))/)) { third = 3; fifth = 6; dim = true; }
  else if (take(/^(hdim|ø|Ø)/)) { third = 3; fifth = 6; seventh = 10; }
  else if (take(/^(aug|\+(?!\d))/)) fifth = 8;
  if (take(/^(6\/9|69|13|11|9|7|6|5|4|2)/)) {
    const n = found[0];
    if (n === "5") third = 0;
    else if (n === "2" || n === "4") third = n === "2" ? 2 : 5;
    else if (n[0] === "6") { more.add(9); if (n !== "6") more.add(14); }
    else {
      seventh = seventh || (major ? 11 : dim ? 9 : 10);
      if (n !== "7") more.add(14);
      if (n === "11") more.add(17);
      if (n === "13") more.add(21);
    }
  }
  const tone = { 2: 14, 4: 5, 6: 9, 9: 14, 11: 17, 13: 21 };
  while (rest) {
    if (take(/^sus(2|4)?/)) third = found[1] === "2" ? 2 : 5;
    else if (take(/^add(9|11|13|2|4|6)/)) more.add(tone[found[1]]);
    else if (take(/^(?:no|omit)(3|5)/)) { if (found[1] === "3") third = 0; else fifth = 0; }
    else if (take(/^(b|#|-|\+)(5|9|11|13)/)) {
      const shift = "b-".includes(found[1]) ? -1 : 1;
      if (found[2] === "5") fifth = 7 + shift; else { more.delete(tone[found[2]]); more.add(tone[found[2]] + shift); }
    }
    else if (take(/^(aug|\+)/)) fifth = 8;
    else if (take(/^alt/)) { seventh = 10; fifth = 8; more.add(13); }
    else if (take(/^(maj|M)7/)) seventh = 11;
    else return null;
  }
  return { root, bass, steps: [...new Set([0, third, fifth, seventh, ...more])].sort((a, b) => a - b) };
}
/* The chord as it is played: one low note, and the rest close together just under the tune. */
function chordKeys(text, options) {
  const chord = readChord(text);
  if (!chord) return null;
  if (!chord.steps.length) return [];
  const near = (tone, from) => from + (((tone - from) % 12) + 12) % 12;
  return [near(chord.bass, options.chordBass), ...[...new Set(chord.steps.map(s => near(chord.root + s, options.chordFrom)))].sort((a, b) => a - b)];
}
