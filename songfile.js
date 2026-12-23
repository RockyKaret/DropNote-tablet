/* DropNote – keeping the songs in a file on the computer.
   The browser remembers which file was chosen (in IndexedDB), next to a copy of what was last written to it. That copy shows
   who changed what since then: this browser, or the file (another computer, or OneDrive). Works in Chrome and Edge on a computer. */

const SongFile = (() => {
  const open = () => new Promise((done, fail) => {
    const r = indexedDB.open("dropnote-file", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("file");
    r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
  });
  const run = async (mode, work) => {
    const db = await open();
    try { return await new Promise((done, fail) => { const t = db.transaction("file", mode), r = work(t.objectStore("file")); t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error); }); }
    finally { db.close(); }
  };
  const types = [{ description: "DropNote songs", accept: { "application/json": [".json"] } }];
  return {
    possible: () => "showSaveFilePicker" in window && "indexedDB" in window && window.self === window.top,
    remembered: () => run("readonly", s => s.get("now")),
    remember: record => run("readwrite", s => s.put(record, "now")),
    forget: () => run("readwrite", s => s.delete("now")),
    pickNew: name => showSaveFilePicker({ suggestedName: name, types }),
    pickOld: async () => (await showOpenFilePicker({ types }))[0],
    async read(handle) { const f = await handle.getFile(); return { text: await f.text(), time: f.lastModified }; },
    async time(handle) { return (await handle.getFile()).lastModified; },
    async write(handle, text) { const w = await handle.createWritable(); try { await w.write(text); } catch (e) { await w.abort().catch(() => {}); throw e; } await w.close(); }      // the old file stays whole until the new one is complete
  };
})();

/* Puts two lists of songs together, knowing how they were when they were last the same (base, or null if that is not known).
   A song changed on one side takes that change; a song changed on both sides is kept twice. Nothing is thrown away unless one side deleted it and the other left it alone. */
function mergeSongs(base, mine, theirs, same, copy) {
  const by = list => new Map(list.map(s => [s.id, s])), B = by(base || []), A = by(mine), T = by(theirs), out = new Map(), extra = [];
  for (const id of new Set([...A.keys(), ...T.keys()])) {
    const a = A.get(id), t = T.get(id), b = B.get(id);
    if (a && t) {
      if (same(a, t) || (b && same(t, b))) out.set(id, a);
      else if (b && same(a, b)) out.set(id, t);
      else { out.set(id, a); extra.push(copy(t)); }
    } else {
      const one = a || t;
      if (!b || !same(one, b)) out.set(id, one);              // new, or changed here after it was deleted there
    }
  }
  const ids = list => list.map(s => s.id).join(), lead = base && ids(mine) === ids(base) ? theirs : mine;
  const order = [...new Set([...lead, ...mine, ...theirs].map(s => s.id))].filter(id => out.has(id));
  return [...order.map(id => out.get(id)), ...extra];
}
