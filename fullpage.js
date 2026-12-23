/* DropNote – Play view: only the music, as large as you like, to play from. A tap on the right side turns the page and a tap on the left side goes back.
   A swipe, the arrow keys, Page Up and Page Down (a Bluetooth pedal sends these) do the same. The screen stays on while it is open.
   app.js gives it the music as blocks, one for each line of music. A line is never spread over two screens. When it is larger than the screen is wide, it is cut
   at a bar line and goes on underneath. */

const FullPage = (() => {
  const F = SETUP.fullPage;
  let now = null, lock = null, wide = 0;                       // now = { blocks, size, sizes, keepSize, items, screens, at, closed }
  const el = document.createElement("div");
  el.id = "fullview"; el.hidden = true; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Play view");
  el.innerHTML = `<div class="stage"></div><p class="hint" role="status"></p><div class="foot"><div role="group" aria-label="Size of the notes"><button data-view="less" aria-label="Smaller notes">&minus;</button><span class="size"></span><button data-view="more" aria-label="Larger notes">+</button></div><span class="count" aria-live="polite"></span><button data-view="exit">✕ Exit</button></div>`;
  document.body.append(el);
  const stage = el.querySelector(".stage"), hint = el.querySelector(".hint"), count = el.querySelector(".count"), [less, more] = el.querySelectorAll("[data-view=less],[data-view=more]");

  /* ---- what stands on each screen ----
     block = { x0, x1, y0, y1, full: the width that fills the screen at 100%, staff, joins, bars, draw(element, part, scale) }, in the measure of its own page */
  const partsOf = (b, size) => b.staff && size > 1 && b.x1 - b.x0 > b.full / size ? cutLine(b.x0, b.x1, b.bars, b.full / size) : [[b.x0, b.x1]], widest = parts => Math.max(...parts.map(([a, b]) => b - a));
  /* How large the notes really get at a size. Lines that are cut leave room, so the notes grow until the widest part fills the screen; and a line that cannot be cut stays at 100%. */
  function real(size) {
    if (size <= 1) return size;
    const fits = now.blocks.filter(b => b.staff).map(b => b.full / widest(partsOf(b, size))), most = Math.max(1, ...fits);
    return Math.max(Math.min(size, most), Math.min(...fits, most));
  }
  function plan() {
    const W = stage.clientWidth - 2 * F.margin, H = stage.clientHeight, items = [], size = real(now.size);
    now.blocks.forEach((b, block) => {
      const parts = partsOf(b, now.size);
      for (const [x0, x1] of parts) {
        let scale = Math.min(W / b.full * size, W / (x1 - x0)); const high = (b.y1 - b.y0) * scale;
        if (high > H && H / high >= F.shrink) scale *= H / high;                           // a little too high: smaller, so that it is seen whole
        const step = H / scale, last = Math.max(0, b.y1 - b.y0 - step), more = last > 0.01 ? Math.ceil(last / (step * (1 - F.overlap))) : 0;     // much too high (a scan is one piece): in parts that overlap
        for (let s = 0; s <= more; s++) { const y0 = b.y0 + (more ? last * s / more : 0); items.push({ block, x0, x1, y0, y1: more ? y0 + step : b.y1, scale, joins: b.joins && !more }); }
      }
    });
    const screens = [[]]; let full = 0;
    for (const item of items) {
      const high = (item.y1 - item.y0) * item.scale;
      if (screens.at(-1).length && full + F.between + high > H + 0.5) {
        const old = screens.at(-1), next = []; full = 0;
        while (old.length > 1 && old.at(-1).joins) next.unshift(old.pop());                // a title goes to the next screen with its music
        screens.push(next); for (const i of next) full += (i.y1 - i.y0) * i.scale + F.between;
      }
      full += (screens.at(-1).length ? F.between : 0) + high; screens.at(-1).push(item);
    }
    return screens;
  }
  function make(i) {                                           // one screen, drawn once
    const screen = now.screens[i];
    if (!screen) return null;
    if (!screen.el) {
      screen.el = document.createElement("div"); screen.el.className = "screen"; screen.el.style.gap = F.between + "px"; screen.gone = false;
      for (const item of screen) {
        const part = document.createElement("div"); part.className = "part";
        part.style.width = (item.x1 - item.x0) * item.scale + "px"; part.style.height = (item.y1 - item.y0) * item.scale + "px";
        screen.el.append(part); now.blocks[item.block].draw(part, item, item.scale, () => screen.gone);
      }
    }
    return screen.el;
  }
  function show() {
    const { screens, at } = now;
    stage.replaceChildren(make(at)); stage.style.padding = `0 ${F.margin}px`;
    screens.forEach((s, i) => { if (s.el && Math.abs(i - at) > 1) { s.gone = true; s.el = null; } });       // only the screens close by are kept, because a tablet has little memory
    make(at + 1);                                              // the next one is ready before you turn
    count.textContent = screens.length > 1 ? `${at + 1} / ${screens.length}` : "";
    less.disabled = !step(-1); more.disabled = !step(1); el.querySelector(".size").textContent = Math.round(real(now.size) * 100) + "%";
  }
  const after = (a, b) => a.block - b.block || a.y0 - b.y0 || a.x0 - b.x0;
  function fit() {                                             // the tablet was turned, or the size changed: stay at the same music
    if (!now) return;
    const first = now.screens?.[now.at][0];
    for (const s of now.screens || []) s.gone = true;
    now.screens = plan(); now.at = first ? Math.max(0, now.screens.findLastIndex(s => s.length && after(s[0], first) <= 0)) : 0;
    show();
  }
  function turn(by) {
    const to = now.at + by;
    if (to < 0 || to >= now.screens.length) return;
    now.at = to; hint.hidden = true; show();
  }
  function step(by) {                                          // the next size that makes a difference for this song
    const is = real(now.size), list = by > 0 ? now.sizes.filter(s => s > now.size) : now.sizes.filter(s => s < now.size).reverse();
    return list.find(s => (real(s) - is) * by > 0.02);
  }
  function resize(by) {
    const to = step(by);
    if (!to) return;
    now.size = to; now.keepSize(to); fit();
  }

  /* ---- keeping the screen on. The browser lets go of it when you look at another app, so it is asked for again when you come back ---- */
  async function stayOn() {
    if (!now || !F.screenOn || lock || document.visibilityState !== "visible") return;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (!now) return got.release();
      lock = got; got.addEventListener("release", () => { if (lock === got) lock = null; });
    } catch { /* not possible here, or the battery is too low */ }
  }
  document.addEventListener("visibilitychange", stayOn);

  function close() {
    if (!now) return;
    const { closed } = now;
    for (const s of now.screens) s.gone = true;
    now = null; el.hidden = true; stage.replaceChildren(); document.documentElement.classList.remove("fullview");
    lock?.release().catch(() => {}); lock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (history.state?.fullPage) history.back();
    closed();
  }
  el.addEventListener("click", e => { const what = e.target.closest("[data-view]")?.dataset.view; if (what === "exit") close(); else if (what) resize(what === "more" ? 1 : -1); });
  if (history.state?.fullPage) history.replaceState(null, "");                               // DropNote was closed or loaded again in Play view
  addEventListener("popstate", () => { if (now) { if (history.state?.fullPage) history.replaceState(null, ""); close(); } });      // the Back button of the tablet
  let entered = false;
  document.addEventListener("fullscreenchange", () => { if (document.fullscreenElement) entered = true; else if (entered) { entered = false; close(); } });

  stage.addEventListener("click", e => { if (swiped) { swiped = false; return; } turn(e.clientX < innerWidth * F.backPart ? -1 : 1); });
  let from = null, swiped = false;
  const zoomed = () => (window.visualViewport?.scale || 1) > 1.05;                          // enlarged with two fingers: a swipe then moves over the page
  stage.addEventListener("touchstart", e => { swiped = false; from = e.touches.length === 1 && !zoomed() ? e.touches[0] : null; }, { passive: true });
  stage.addEventListener("touchend", e => {
    const to = e.changedTouches[0], x = from ? to.clientX - from.clientX : 0;
    if (from && Math.abs(x) > F.swipe && Math.abs(x) > 1.5 * Math.abs(to.clientY - from.clientY)) { swiped = true; setTimeout(() => swiped = false, 400); turn(x < 0 ? 1 : -1); }
    from = null;
  }, { passive: true });
  addEventListener("keydown", e => {
    if (!now) return;
    const by = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (e.target.closest?.("#fullview button") && (e.key === " " || e.key === "Enter")) return e.stopImmediatePropagation();
    if (e.key === "Escape") close(); else if (e.key === "+" || e.key === "-") resize(e.key === "+" ? 1 : -1); else if (by) turn(by); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  new ResizeObserver(() => { const size = stage.clientWidth * 10000 + stage.clientHeight; if (now && size !== wide) { wide = size; fit(); } }).observe(stage);

  return {
    isOpen: () => !!now,
    close,
    /* music = { blocks, size, sizes, keepSize(size) }; closed() is called afterwards */
    open(music, closed) {
      now = { ...music, closed }; el.hidden = false; document.documentElement.classList.add("fullview");
      wide = stage.clientWidth * 10000 + stage.clientHeight; fit();
      hint.textContent = now.screens.length > 1 ? F.hint : ""; hint.hidden = now.screens.length < 2;
      const mine = now; setTimeout(() => { if (now === mine) hint.hidden = true; }, F.hintTime);
      history.pushState({ fullPage: true }, ""); entered = false;
      if (F.wholeScreen) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
      el.focus({ preventScroll: true }); stayOn();
    }
  };
})();
