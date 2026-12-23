/* What the Setup screen shows. Each line points at one value in setup.js (path) and says how it may be changed.
   kind: switch (on or off), choice (a list), range (a slider). To put another option on the screen, add a line here. */

const OPTIONS = [
  { group: "", items: [
    { path: "notes.showLetter", label: "Letters in the notes", kind: "switch" },
    { path: "notes.letters", label: "Note names", kind: "choice", choices: [["C,D,E,F,G,A,B", "C D E"], ["Do,Re,Mi,Fa,Sol,La,Ti", "Do Re Mi"]] },
    { path: "chords.show", label: "Show chords above the staff", kind: "switch" },
    { path: "staff.size", label: "Size of the music while editing", kind: "range", min: 0.7, max: 1.6, step: 0.1, unit: "%" },
    { path: "fullPage.sheetSize", label: "Size of PDF sheet music in Play view", kind: "choice", choices: SETUP.fullPage.sizes.map(s => [String(s), Math.round(s * 100) + "%"]) },
    { path: "fullPage.blobSize", label: "Size of blob songs in Play view", kind: "choice", choices: SETUP.fullPage.sizes.map(s => [String(s), Math.round(s * 100) + "%"]) },
    { path: "fullPage.screenOn", label: "Play view keeps the screen on", kind: "switch" },
    { path: "staff.playSize", label: "Size of the music while playing", kind: "range", min: 0.7, max: 2, step: 0.1, unit: "%" },
    { path: "play.speed", label: "Playing speed (notes a minute)", kind: "range", min: 30, max: 320, step: 5 },
    { path: "play.spaces", label: "A space is a silent beat (Notes only)", kind: "switch" },
    { path: "sound.volume", label: "Sound volume", kind: "range", min: 0, max: 1, step: 0.05, unit: "%" }
  ] },
  { group: "Staff", items: [
    { path: "sheet.notesPerStaff", label: "Places on one staff (fewer prints larger)", kind: "range", min: 8, max: 24, step: 1 },
    { path: "staff.lineSpace", label: "Space between staff lines", kind: "range", min: 1.4, max: 5, step: 0.2 },
    { path: "staff.pianoGap", label: "Space between treble and bass", kind: "range", min: 3, max: 8, step: 0.5 },
    { path: "editing.spaceMoves", label: "On a piano staff, a space moves", kind: "choice", choices: [["both", "Both staves together"], ["one", "Only the staff you clicked"]] },
    { path: "colours.signs", label: "Clef and signs", kind: "choice", choices: [["#5c564e", "Soft grey"], ["#16130f", "Black"], ["#9a9389", "Light grey"]] }
  ] },
  { group: "Notes", items: [
    { path: "notes.signInHead", label: "Sharps and flats in the notes", kind: "choice", choices: [["sounds", "Always as it sounds"], ["never", "Never"]] },
    { path: "notes.showOctave", label: "Octave number in the notes", kind: "switch" },
    { path: "colours.head", label: "Colour of the notes", kind: "choice", choices: [["#16130f", "Black"], ["#1d4f9e", "Blue"], ["#7a1f5c", "Purple"], ["#1f6b3a", "Green"]] }
  ] },
  { group: "Typed notes", items: [
    { path: "noteList.plainLetters", label: "A plain letter", kind: "choice", choices: [["key", "Follows the key"], ["typed", "Exactly as typed"]] },
    { path: "tools.help", label: "Show the instructions next to the list", kind: "switch" },
    { path: "noteList.snapTo", label: "A typed note can be placed on", kind: "choice", choices: [["letter", "Its own letter only"], ["any", "Any line or space"]] }
  ] },
  { group: "Chords", items: [
    { path: "play.chords", label: "Play the chords with the tune", kind: "switch" },
    { path: "chords.boxed", label: "Box around the chord", kind: "switch" },
    { path: "chords.size", label: "Chord size", kind: "range", min: 14, max: 32, step: 1 }
  ] },
  { group: "Keyboard and sound", items: [
    { path: "keyboard.press", label: "Pressing a key places a note", kind: "switch" },
    { path: "keyboard.letters", label: "Letters on the keys", kind: "switch" },
    { path: "keyboard.markUsed", label: "Mark the keys used in the song", kind: "switch" },
    { path: "keyboard.height", label: "Keyboard height", kind: "range", min: 80, max: 300, step: 2 },
    { path: "sound.seconds", label: "How long a note rings (seconds)", kind: "range", min: 0.6, max: 5, step: 0.2 },
    { path: "sound.tuning", label: "Tuning of A (hertz)", kind: "range", min: 430, max: 450, step: 1 }
  ] },
  { group: "Bars and time", items: [
    { path: "modes.bars.signLasts", label: "A changed sharp or flat lasts", kind: "choice", choices: [["bar", "To the end of the bar"], ["note", "That note only"]] },
    { path: "staff.barsPerLine", label: "Bars on one line", kind: "choice", choices: [["0", "As many as fit"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]] }
  ] },
  { group: "New songs and printing", items: [
    { path: "mode", label: "A new song opens in", kind: "choice", choices: [["notes", "Notes only"], ["bars", "Bars and time"]] },
    { path: "sheet.staff", label: "A new song starts with", kind: "choice", choices: [["treble", "Treble staff"], ["bass", "Bass staff"], ["piano", "Piano (both)"]] },
    { path: "editing.whenClefChanges", label: "When the staff is changed, notes keep", kind: "choice", choices: [["keepSound", "Their sound"], ["keepPosition", "Their position"]] },
    { path: "pdf.keyInName", label: "The key behind the name of a new PDF sheet", kind: "switch" },
    { path: "songs.paper", label: "Paper", kind: "choice", choices: [["A4 portrait", "A4 upright"], ["A4 landscape", "A4 sideways"], ["Letter portrait", "Letter upright"], ["Letter landscape", "Letter sideways"]] },
    { path: "songs.margin", label: "Page margin", kind: "choice", choices: [["6mm", "Narrow"], ["12mm", "Normal"], ["20mm", "Wide"]] }
  ] }
];

const FACTORY = JSON.parse(JSON.stringify(SETUP));              // the values in setup.js, for Reset to defaults

function readOption(path, from = SETUP) { return path.split(".").reduce((o, k) => o[k], from); }

/* Only values that the screen itself offers are accepted, so a damaged save can never break the app. */
function writeOption(item, value) {
  const start = readOption(item.path, FACTORY);
  let v = value;
  if (item.kind === "switch") { if (typeof v !== "boolean") return false; }
  else if (item.kind === "range") { v = Number(v); if (!(v >= item.min && v <= item.max)) return false; v = Math.round(v * 100) / 100; }
  else {
    v = String(v);
    if (!item.choices.some(c => c[0] === v)) return false;
    if (Array.isArray(start)) v = v.split(","); else if (typeof start === "number") v = Number(v);
  }
  const keys = item.path.split("."), last = keys.pop();
  keys.reduce((o, k) => o[k], SETUP)[last] = v;
  return true;
}
