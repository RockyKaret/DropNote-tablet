/* DropNote – the PDF sheets. The PDF itself is kept in this browser (in IndexedDB, which has room for it), and the song only holds its key.
   pdfreader.js is Mozilla's pdf.js, packed in one file so that it works without internet. It is loaded only when a PDF is opened. */

const PdfFile = (() => {
  const open = () => new Promise((done, fail) => {
    const r = indexedDB.open("dropnote-pdf", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pdf");
    r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
  });
  const run = async (mode, work) => {
    const db = await open();
    try { return await new Promise((done, fail) => { const t = db.transaction("pdf", mode), r = work(t.objectStore("pdf")); t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error); }); }
    finally { db.close(); }
  };
  let reader = null;
  const enlarged = (notes, large) => large === 1 ? notes : notes.map(n => ({ ...n, x: n.x * large, y: n.y * large, w: n.w * large, gap: n.gap * large, size: n.size * large }));
  const loadReader = () => reader ??= new Promise((done, fail) => {
    const s = document.createElement("script");
    s.src = "pdfreader.js"; s.onload = () => done(globalThis.pdfjsLib); s.onerror = () => { reader = null; fail(new Error("pdfreader.js is missing")); };
    document.head.append(s);
  });
  return {
    keep: (key, bytes) => run("readwrite", s => s.put(bytes, key)),
    find: key => run("readonly", s => s.get(key)),
    /* Opens a PDF and reads its notes. Gives the document and its pages: { page, notes, ops, large, found, got }; the last four are for transposing. */
    async read(bytes) {
      const lib = await loadReader(), doc = await lib.getDocument({ data: bytes.slice(), fontExtraProperties: true, useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise, pages = [];
      let carry = {};
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        let notes = [], more = {};
        try {
          const tall = Math.max(...page.view.slice(2).map((v, i) => v - page.view[i])), large = tall > 1500 ? tall / 842 : 1;          // 842 points is an A4 page
          const ops = await page.getOperatorList(), got = collectShapes(ops, lib.OPS, name => { try { return page.commonObjs.get(name).name || ""; } catch { return ""; } }, 1 / large), found = readNotes(got, carry);
          notes = enlarged(found.notes, large); carry = found.carry; more = { ops, large, found, got };
        } catch (e) { console.warn("page " + i, e); }          // the page is still shown, without letters
        pages.push({ page, notes, ...more });
      }
      return { doc, pages };
    },
    /* The page in another key: { plan, notes }. A page without notes stays as it is. */
    shifted(p, shift) {
      const name = JSON.stringify(shift);
      if (p.shiftName !== name) { p.shiftName = name; p.shifted = p.notes.length ? planShift(p.got, p.found, shift) : null; }
      return { plan: p.shifted, notes: p.shifted ? enlarged(p.shifted.notes, p.large) : p.notes };
    },
    paint: (p, shift, canvas, view) => { const plan = shift && PdfFile.shifted(p, shift).plan; return plan ? paintShift(p, plan, canvas, view, globalThis.pdfjsLib.OPS) : p.page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport: view }).promise; },
    /* A PDF with one picture on each page. pictures = [{ jpeg: bytes, width, height (of the picture), wide, high (of the page, in points) }] */
    fromPictures(pictures) {
      const text = new TextEncoder(), out = [], starts = []; let size = 0;
      const add = b => { const bytes = typeof b === "string" ? text.encode(b) : b; out.push(bytes); size += bytes.length; }, object = (n, ...parts) => { starts[n] = size; add(`${n} 0 obj\n`); parts.forEach(add); add("\nendobj\n"); };
      add("%PDF-1.4\n"); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
      object(1, "<</Type/Catalog/Pages 2 0 R>>"); object(2, `<</Type/Pages/Count ${pictures.length}/Kids[${pictures.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`);
      pictures.forEach((p, i) => {
        const n = 3 + i * 3, w = p.wide.toFixed(2), h = p.high.toFixed(2), draw = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
        object(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</P ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`);
        object(n + 1, `<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpeg.length}>>stream\n`, p.jpeg, "\nendstream");
        object(n + 2, `<</Length ${draw.length}>>stream\n${draw}\nendstream`);
      });
      const table = size, count = 3 + pictures.length * 3;
      add(`xref\n0 ${count}\n0000000000 65535 f \n${starts.slice(1).map(s => `${String(s).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`);
      const all = new Uint8Array(size); let at = 0; for (const b of out) { all.set(b, at); at += b.length; }
      return all;
    },
    toText: bytes => { let s = ""; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); },
    fromText: text => Uint8Array.from(atob(text), c => c.charCodeAt(0))
  };
})();

/* The PDF sheets as files in a folder on the computer, under the name of the song. The browser remembers which folder was chosen, and which
   files DropNote wrote there itself. Only those are ever renamed. Nothing else in the folder is changed or written over, and nothing is read from it
   except a file that has the name DropNote wants to use. Works in Chrome and Edge on a computer. */
const SheetFolder = (() => {
  const open = () => new Promise((done, fail) => {
    const r = indexedDB.open("dropnote-folder", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("folder");
    r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error);
  });
  const run = async (mode, work) => {
    const db = await open();
    try { return await new Promise((done, fail) => { const t = db.transaction("folder", mode), r = work(t.objectStore("folder")); t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => fail(t.error); }); }
    finally { db.close(); }
  };
  const bytesOf = async (folder, name) => {                    // null when there is no such file
    try { return new Uint8Array(await (await (await folder.getFileHandle(name)).getFile()).arrayBuffer()); }
    catch (e) { if (e.name === "NotFoundError") { for await (const _ of folder.keys()) break; return null; } if (e.name === "TypeMismatchError") return new Uint8Array(); throw e; }      // looking in the folder fails when the folder itself is gone
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const fileName = title => title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim() || "Sheet";     // what Windows accepts
  const sumOf = bytes => { let a = 2166136261; for (const b of bytes) a = Math.imul(a ^ b, 16777619); return `${bytes.length}-${a >>> 0}`; };       // tells whether a file is still as DropNote wrote it
  return {
    possible: () => "showDirectoryPicker" in window && "indexedDB" in window && window.self === window.top,
    pick: () => showDirectoryPicker({ id: "dropnote-sheets", mode: "readwrite", startIn: "documents" }),
    inner: async (folder, name) => { try { return await folder.getDirectoryHandle(name); } catch (e) { if (e.name === "NotFoundError" || e.name === "TypeMismatchError") return folder; throw e; } },       // the folder with that name inside it, if there is one
    remembered: () => run("readonly", s => s.get("now")),
    remember: record => run("readwrite", s => s.put(record, "now")),
    forget: () => run("readwrite", s => s.delete("now")),
    /* Puts one sheet in the folder. was = { title, name, own, sum } from the last time, or undefined. Gives the new record. */
    async store(folder, title, bytes, was) {
      if (was?.title === title) return was;                    // done before. If you took the file away since, it stays away
      const base = fileName(title);
      let name = "", own = false;
      for (let i = 1; !name; i++) {
        const next = `${base}${i > 1 ? ` (${i})` : ""}.pdf`, there = await bytesOf(folder, next);
        if (!there) {
          const w = await (await folder.getFileHandle(next, { create: true })).createWritable();
          try { await w.write(bytes); } catch (e) { await w.abort().catch(() => {}); throw e; }
          await w.close();
          if (!same(await bytesOf(folder, next) || [], bytes)) throw new Error("not written");
          name = next; own = true;
        } else if (same(there, bytes)) { name = next; own = !!was?.own && was.name === next; }
      }
      if (was?.own && was.name.toLowerCase() !== name.toLowerCase()) {                      // the song has another name now: its old file goes, if it is still the one DropNote wrote
        const old = await bytesOf(folder, was.name);
        if (old && (was.sum ? sumOf(old) === was.sum : same(old, bytes))) await folder.removeEntry(was.name);
      }
      return { title, name, own, sum: sumOf(bytes) };
    }
  };
})();
