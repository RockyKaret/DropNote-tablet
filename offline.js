/* DropNote – as an app on the tablet. This does something only when DropNote comes from a web address; opened from a folder on the PC it does nothing. */
if (SETUP.app.offline && location.protocol === "https:" && "serviceWorker" in navigator && window.self === window.top) {
  const link = document.head.appendChild(document.createElement("link"));
  link.rel = "manifest"; link.href = "manifest.webmanifest";
  const had = !!navigator.serviceWorker.controller;
  let again = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && again) location.reload(); });
  navigator.serviceWorker.register("sw.js").then(r => {        // a new version is fetched in the background and used from the next time you open DropNote, never while you play
    if (r.waiting) { again = true; r.waiting.postMessage("use the new version"); }
    return r.update();                                         // look for a new version each time it opens; without internet this fails and nothing happens
  }).catch(e => console.info("No new version fetched.", e.message));
}
