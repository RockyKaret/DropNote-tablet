/* DropNote setup
   Every option the app uses is in this one object. Nothing is hard-coded in the other files.
   The Setup screen changes the options listed in options.js; those changes are kept in the browser and win over this file.
   Change any other value here, save, and reload the page. */

const SETUP = {
  app: {
    name: "DropNote",
    saveKey: "dropnote-sheet",          // where this browser keeps the sheet between visits
    oldSaveKey: "dropnote-concept-1",   // notes from the concept test are picked up from here
    offline: true,                      // from a web address (the tablet): keep the whole app on the device, so it opens without internet. Your songs are kept separately
    opensOn: "songs"                    // what opens first: "songs" (the Songs page) or "last" (the song that was open last)
  },

  tools: {                              // the block with the tools and the typed notes; the staff scrolls under it
    title: "Tools:",                    // the word on the arrow that hides or shows it
    help: true,                         // the instructions next to the typed notes, when the window is wide enough for them
    helpWidth: 380,                     // the least width for the instructions, in pixels
    mostHeight: 0.45                    // the most of the window it may cover; on a low window only the typed row stays in view
  },

  mode: "notes",                        // which mode opens first: "notes" or "bars"

  modes: {                              // the two modes never mix: each keeps its own sheet
    notes: {                            // like a teacher's handwritten list: which notes, not how long
      name: "Notes only",
      bars: false,
      noteList: true,                   // the place to type the letters
      head: "square",                   // a square has no length, so it cannot be read as a quarter or half note
      stems: false,
      headHeight: 1.1, headWidth: 1.1, headTilt: 0,      // in line gaps, and degrees
      placeWidth: 62,                   // least sideways room for one note, in pixels
      widestPlace: 90,                  // most sideways room, so notes do not drift apart on a wide screen
      tile: "Blob",                     // the word on the note you drag
      signLasts: "note"                 // a sharp, flat or natural changes this blob only
    },
    bars: {                             // real music notation
      name: "Bars and time",
      bars: true,
      noteList: false,
      head: "oval",
      stems: true,
      headHeight: 1, headWidth: 1.3, headTilt: -12,
      placeWidth: 72,
      tile: "Quarter note",
      signLasts: "bar"                  // as in printed music: it lasts to the end of the bar ("note" = this one only)
    }
  },

  sheet: {                              // a new sheet starts with these, in either mode
    staff: "treble",                    // treble, bass or piano
    key: 0,                             // sharps as 1 to 7, flats as -1 to -7, 0 for none
    time: "4/4",
    staves: 1,                          // staff lines on a new sheet; the + button adds more
    notesPerStaff: 14,                  // places on one staff in Notes only, on screen and in print; fewer makes everything larger in print
    bars: 8                             // blank bars in Bars and time; more are added when needed
  },

  choices: {                            // what the lists on screen offer
    staves: { treble: "Treble", bass: "Bass", piano: "Piano (both)" },
    times: ["4/4", "3/4", "2/4", "2/2", "5/4", "6/4", "6/8", "12/8"]
  },

  staff: {
    size: 1,                            // size of the music while editing; 1 is normal
    playSize: 1,                        // size of the music while the tools are hidden
    lineGap: 30,                        // distance between two staff lines, in pixels
    lineWidth: 1.5,
    barLineWidth: 2,
    lineSpace: 2,                       // least space under each staff line before the next one starts, in line gaps
    furthestStepOff: 6,                 // how far above or below the staff a note is dropped or placed with a key, in steps; 6 is three ledger lines
    mostStepOff: 12,                    // how far it may go with the arrow keys or by transposing; 12 is six ledger lines
    pianoGap: 4.5,                       // space between treble and bass staves, in line gaps
    sideMargin: 28,
    numberSize: 15,                     // the small number in front of each staff in Notes only, in pixels
    barsPerLine: 0,                     // 0 = as many as fit
    signSpace: 1,                       // sideways room per sharp or flat in the key signature, in line gaps
    clefSize: 0.9,                      // 1 is the full printed size
    timeSize: 1.6,                      // height of each time signature number, in line gaps; 2 makes them touch
    timeFont: "'Times New Roman', 'Liberation Serif', serif",
    timeWeight: 400,                    // 400 is normal, 700 is bold
    timeSpace: 1.2,                     // space between the time signature and the first note, in line gaps
    barPadding: 0.8                     // space kept inside each end of a bar, in line gaps
  },

  notes: {
    letters: ["C", "D", "E", "F", "G", "A", "B"],   // do-re-mi or German names can go here
    showLetter: true,
    signInHead: "sounds",               // "sounds" shows F sharp in G major, "never" shows F
    signSize: 0.82,                     // height of a sharp, flat or natural next to its letter (1 = the letter size)
    signRaise: 0.1,                     // how far it sits above the middle of the letter
    showOctave: false,                  // true shows G4 instead of G
    letterSize: 25,
    longLetterSize: 22,                 // used when there is more than one character
    stemLength: 3.5,                    // in line gaps
    stemWidth: 2,
    stemDownFrom: 4,                    // from this step upward the stem points down (4 = middle line)
    ledgerWidth: 1.7                    // in line gaps
  },

  chords: {
    show: true,                         // the chord blocks above the staff
    boxed: true,
    size: 20,
    longest: 24,                        // most characters in one chord
    space: 0.8                          // clear space between the chord block and the notes below it, in line gaps
  },

  noteList: {
    plainLetters: "key",                // "key": F in G major means F sharp; "typed": F always means F natural
    snapTo: "letter"                    // "letter": a typed note only lands on its own letter; "any": anywhere
  },

  keyboard: {                           // the piano keyboard under the staff
    show: true,                         // shown the first time; after that the app remembers
    leastWidth: 700,                    // on a screen narrower than this it starts hidden
    width: 1,                           // length the first time, as a part of the window; after that the app remembers where its ends were dragged
    leastKey: 10,                       // narrowest white key, in pixels
    snap: 12,                           // the ends catch at full length, two thirds and in proportion when this close, in pixels
    height: 118,                        // in pixels
    keyShape: 0.157,                    // a real white key: 23.5 mm wide and 150 mm long
    press: true,                        // pressing a key places a note on the staff
    letters: true,                      // letter names on the white keys
    markUsed: true                      // a small mark on every key that is used in the song
  },

  sound: {                              // note tones
    on: true,                           // on the first time; after that the app remembers
    volume: 0.8,                        // 0 is silent, 1 is full
    seconds: 2.4,                       // how long middle C rings; low notes ring longer, high notes shorter
    tuning: 440                         // the A above middle C, in hertz
  },

  play: {                               // the Play button
    speed: 90,                          // blobs a minute in Notes only, quarter notes a minute in Bars and time
    spaces: true,                       // a space between blobs is a silent beat; false skips it
    chords: true,                       // the chord blocks sound under the tune
    chordLevel: 0.45,                   // how loud each note of a chord is; a note of the tune is 1
    chordBass: 36,                      // the low note of a chord is the first one from this piano key up (36 is two octaves below middle C)
    chordFrom: 52,                      // the other notes lie in the octave from this key up, just under the tune
    chordLongest: 8                     // a chord rings until the next one, but fades out after about this many seconds
  },

  findKey: {                            // the Find the key button
    noKey: "No key",                    // the choice without a key, here and in the Key list: no sharps or flats next to the clef
    others: 3,                          // how many other possible keys it offers
    fewNotes: 12,                       // below this many notes it says that the guess is weak
    warning: "This uses only the notes you have entered, so it may be wrong."
  },

  transpose: {                          // the Transpose button
    copy: true,                         // starts with "Keep the original" ticked
    manyLedgers: 4                      // it warns about notes that need more ledger lines than this
  },

  remarks: {                            // the block under each song for your own text
    show: true,                         // shown the first time; after that the app remembers
    print: true,                        // printed under each song the first time; after that the app remembers
    title: "Notes:",
    hint: "Anything you want to remember about this song",
    longest: 5000                       // most characters for one song
  },

  songFile: {                           // the file on the computer that holds all the songs
    name: "DropNote songs.json",        // the name that is suggested
    delay: 800,                         // milliseconds after the last change before it is written
    retry: 10000                        // milliseconds before trying again when the file is busy
  },

  pdf: {                                // PDF sheet music with the letters in the notes
    letters: true,                      // a new PDF starts with the letters on
    signs: true,                        // and with sharps and flats next to them
    widest: 1700,                       // width of a page at size 100%, in pixels, or the window when that is narrower
    sizes: [0.5, 0.65, 0.8, 1, 1.2, 1.45, 1.75, 2.1],    // the steps of the - and + buttons
    keyInName: true,                    // a new PDF gets its key behind its name
    keySure: 0.2,                       // it asks you when the likeliest key leads the next one by less than this
    keyNotes: 12,                       // and when fewer notes than this were read
    folder: "Sheet Music",              // when the folder you choose for the sheets has a folder with this name in it, they go in there
    manyLedgers: 4,                     // transposing warns about notes that need more ledger lines than this
    farSteps: 4,                        // and when the notes move this many lines and spaces or more, because the page then gets crowded
    saveDots: 220,                      // sharpness of a transposed sheet that is stored in the folder, in dots per inch
    saveQuality: 0.9,                   // 1 is the best picture and the largest file
    noteSize: 1.65,                     // height of a note with its letter, in line gaps; notes of a chord are made to fit above each other
    letterSize: 1                        // height of the letter, as a part of the note
  },

  fullPage: {                           // the Play view button: only the music, to play from
    sizes: [0.6, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5],      // the steps of its - and + buttons. At 100% a line of music is as wide as the screen; larger than that, it is cut at a bar line and goes on underneath
    sheetSize: 1,                       // the size of PDF sheet music the first time; after that the app remembers
    blobSize: 1,                        // the same for blob songs and Bars and time
    margin: 6,                          // white left and right of the music, in pixels
    between: 10,                        // white between two lines of music, in pixels
    shrink: 0.6,                        // a line that is higher than the screen is made smaller to fit, but not smaller than this part of its size
    overlap: 0.35,                      // a page that cannot be cut into lines, such as a scan: how much of the screen you see again after a turn, so that nothing is lost
    wholeScreen: true,                  // also hides the bars of the browser and the tablet
    screenOn: true,                     // the screen does not go off by itself while Play view is open
    backPart: 0.33,                     // a tap on this part of the screen, on the left, goes back; the rest turns to the next page
    swipe: 50,                          // a finger that moves this far sideways turns the page, in pixels
    hint: "Tap the right side to turn the page, the left side to go back. Exit is at the bottom.",
    hintTime: 4000                      // how long that stays on the screen, in milliseconds
  },

  convert: {                            // the message that asks Claude to make a clean copy of a scan
    show: false,                         // the button Convert a scan
    folder: "",     // where the scans are. The browser does not tell DropNote the full path, so change it here if the folder moves. Write \\ for each \
    ending: ", clean copy",             // goes behind the name of the scan
    page: "",       // the DropNote project in Claude, where the message is pasted; "" leaves the link out
    message: [                          // {file}, {folder}, {title} and {copy} are filled in for you
      "Please convert a scan of sheet music into a clean PDF that DropNote can read.",
      "",
      "Scan: {file}",
      "Folder on my PC: {folder}",
      "Name in DropNote: {title}",
      "If the scan is not in that folder, ask me where it is.",
      "",
      "How to do it (the project memory has a note about converting scanned sheets):",
      "1. Leave the scan as it is, and do not send it to an online converter.",
      "2. Read the notes with homr, on each page at 200 dots per inch. That gives a MusicXML file. If homr reads it badly, read the page by eye and tell me.",
      "3. Compare every bar with the scan and correct it: notes, sharps and flats, clefs, note lengths, rests, ties, slurs, rolled chords, loud and soft signs, title and composer.",
      "4. Make the clean PDF with MuseScore, with the same bars on each line as the scan.",
      "5. Open it in a test copy of DropNote and check that every note gets its letter.",
      "6. Save it next to the scan as \"{copy}\". Do not write over a file that is already there, and do not touch my saved songs.",
      "",
      "You may save that one new file without asking me again. Then tell me how many notes it has, which bars you are not sure of, and whether the scan holds the whole piece."
    ]
  },

  songs: {                              // the songs page and printing
    untitled: "Untitled song",
    sections: {                         // the lists on the songs page, from top to bottom: the heading, and the text while the list is empty
      blobs: { title: "Blob songs", empty: "No blob songs yet. New song makes one." },
      sheets: { title: "Sheet music", empty: "No sheet music yet. Upload PDF sheet music adds it here." }
    },
    paper: "A4 portrait",
    margin: "12mm",
    newPage: false,                     // true starts each song on a new page
    backupMark: "dropnote-from-backup",  // where this browser keeps how each song was when it came from a backup, so that a later backup can bring it up to date
    backupName: "DropNote songs"        // file name of a backup; the date is added
  },

  colours: {
    staff: "#16130f",
    edge: "#ffffff",                    // thin line around each square, so close notes stay apart
    signs: "#5c564e",                   // clef, key signature and time signature
    head: "#16130f",
    letter: "#ffffff",
    placed: "#d9d4cc",                  // a typed note once it is on the staff
    placedLetter: "#6b6359",
    dragging: "#c4122f"
  },

  editing: {
    newNoteStep: 4,                     // where a note lands when added with the keyboard
    longPress: 500,                     // on a touch screen, hold a note this long (ms) for the sharp, flat, natural menu
    touchLift: 56,                      // on a touch screen the note floats this far above the finger
    spaceMoves: "both",                 // on a piano staff, adding or removing a space moves "both" staves and the chords, or only the "one" that was clicked
    whenClefChanges: "keepSound"        // "keepSound" or "keepPosition"
  },

  test: { showKeyChart: true }          // the chart of all key signatures under the sheet
};
