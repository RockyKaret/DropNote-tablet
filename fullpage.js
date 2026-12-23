/* DropNote – Play view: only the music, as large as you like, to play from. The whole song is one long strip that you scroll with your finger. A tap on the
   right side scrolls on and keeps the last line in sight, and a tap on the left side goes back. The arrow keys, Page Up and Page Down (a Bluetooth pedal
   sends these) do the same. The screen stays on while it is open.
   app.js gives it the music as blocks, one for each line of music. When a line is larger than the screen is wide, it is cut at a bar line and goes on underneath. */

const FullPage = (() => {
  const F = SETUP.fullPage;
  let now = null, lock = null, wide = 0;                       // now = { blocks, size, sizes, keepSize, items, closed }
  const el = document.createElement("div");
  el.id = "fullview"; el.hidden = true; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Play view");
  el.innerHTML = `<div class="stage"></div><p class="hint" role="status"></p><div class="foot"><div role="group" aria-label="Size of the notes"><button data-view="less" aria-label="Smaller notes">&minus;</button><span class="size"></span><button data-view="more" aria-label="Larger notes">+</button></div><button data-view="exit">✕ Exit</button></div>`;
  document.body.append(el);
  const stage = el.querySelector(".stage"), hint = el.querySelector(".hint"), [less, more] = el.querySelectorAll("[data-view=less],[data-view=more]");

  /* ---- the strip ----
     block = { x0, x1, y0, y1, full: the width that fills the screen at 100%, staff, bars, draw(element, part, scale, gone) }, in the measure of its own page */
  const partsOf = (b, size) => b.staff && size > 1 && b.x1 - b.x0 > b.full / size ? cutLine(b.x0, b.x1, b.bars, b.full / size) : [[b.x0, b.x1]], widest = parts => Math.max(...parts.map(([a, b]) => b - a));
  /* How large the notes really get at a size. Lines that are cut leave room, so the notes grow until the widest part fills the screen; and a line that cannot be cut stays at 100%. */
  function real(size) {
    if (size <= 1) return size;
    const fits = now.blocks.filter(b => b.staff).map(b => b.full / widest(partsOf(b, size))), most = Math.max(1, ...fits);
    return Math.max(Math.min(size, most), Math.min(...fits, most));
  }
  function plan() {                                            // where every line comes: top and high, in pixels from the start of the song
    const W = stage.clientWidth - 2 * F.margin, H = stage.clientHeight, items = [], size = real(now.size);
    let top = 0;
    now.blocks.forEach((b, block) => {
      for (const [x0, x1] of partsOf(b, now.size)) {
        let scale = Math.min(W / b.full * size, W / (x1 - x0)); const tall = (b.y1 - b.y0) * scale;
        if (tall > H && H / tall >= F.shrink) scale *= H / tall;                           // a little too high: smaller, so that the line is seen whole
        const high = (b.y1 - b.y0) * scale; items.push({ block, x0, x1, y0: b.y0, y1: b.y1, scale, top, high }); top += high + F.between;
      }
    });
    return items;
  }
  function drawNear() {                                        // only the lines close by are drawn, because a tablet has little memory
    if (!now) return;
    const H = stage.clientHeight, from = stage.scrollTop - F.ahead * H, to = stage.scrollTop + (1 + F.ahead) * H;
    for (const item of now.items) {
      const near = item.top < to && item.top + item.high > from;
      if (near && !item.drawn) { const mine = item.drawn = {}; now.blocks[item.block].draw(item.el, item, item.scale, () => item.drawn !== mine); }
      else if (!near && item.drawn) { item.drawn = null; item.el.replaceChildren(); }
    }
  }
  const lineAt = y => Math.max(0, now.items.findLastIndex(i => i.top <= y + 1));
  function fit() {                                             // the tablet was turned, or the size changed: stay at the same music
    if (!now) return;
    const old = now.items?.[lineAt(stage.scrollTop)], part = old ? Math.min(1, Math.max(0, (stage.scrollTop - old.top) / old.high)) : 0;
    for (const i of now.items || []) i.drawn = null;
    now.items = plan(); aim = null;
    const strip = document.createElement("div"), last = now.items.at(-1); strip.className = "strip"; strip.style.height = (last ? last.top + last.high : 0) + "px";
    for (const i of now.items) { i.el = document.createElement("div"); i.el.className = "part"; Object.assign(i.el.style, { left: F.margin + "px", top: i.top + "px", width: (i.x1 - i.x0) * i.scale + "px", height: i.high + "px" }); strip.append(i.el); }
    stage.replaceChildren(strip);
    const here = old && now.items[Math.max(0, now.items.findLastIndex(i => i.block < old.block || (i.block === old.block && i.x0 <= old.x0)))];
    stage.scrollTop = here ? here.top + (part > 0.02 ? part * here.high : 0) : 0;
    less.disabled = !step(-1); more.disabled = !step(1); el.querySelector(".size").textContent = Math.round(real(now.size) * 100) + "%";
    drawNear();
  }
  /* A tap: the last line that is seen whole becomes the first, so you never lose your place. Something higher than the screen, such as a scan, moves by part of a screen. */
  let aim = null, still = 0;                                   // aim = where the strip is on its way to, so that two quick taps count as two
  function move(by) {
    const H = stage.clientHeight, end = stage.scrollHeight - H, from = aim ?? stage.scrollTop, items = now.items, whole = items.filter(i => i.top >= from - 1 && i.top + i.high <= from + H + 1), part = H * (1 - F.overlap);
    let to;
    if (by > 0) {
      const last = whole.at(-1), at = lineAt(from), now = items[at], next = items[at + 1];
      to = last && last.top > from + 1 ? last.top : now.top + now.high > from + H + 1 ? Math.min(from + part, next ? next.top : end) : next ? next.top : end;
    } else {
      const first = whole[0], reach = first ? first.top + first.high - H : from, up = items.find(i => i.top >= reach - 1), before = items.findLast(i => i.top < from - 1);
      to = first && up.top < from - 1 ? up.top : before ? Math.max(before.top, from - part) : 0;
    }
    hint.hidden = true; aim = Math.max(0, Math.min(end, to));
    stage.scrollTo({ top: aim, behavior: "smooth" });
  }
  stage.addEventListener("scroll", () => { drawNear(); clearTimeout(still); still = setTimeout(() => aim = null, 150); }, { passive: true });
  stage.addEventListener("touchmove", () => { aim = null; hint.hidden = true; }, { passive: true });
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
    for (const i of now.items) i.drawn = null;
    clearTimeout(still); aim = null;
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

  stage.addEventListener("click", e => move(e.clientX < innerWidth * F.backPart ? -1 : 1));       // moving the strip with a finger is not a click
  addEventListener("keydown", e => {
    if (!now) return;
    const by = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (e.target.closest?.("#fullview button") && (e.key === " " || e.key === "Enter")) return e.stopImmediatePropagation();
    if (e.key === "Escape") close(); else if (e.key === "+" || e.key === "-") resize(e.key === "+" ? 1 : -1); else if (by) move(by); else return;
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
      hint.textContent = F.hint; hint.hidden = stage.scrollHeight <= stage.clientHeight + 1;
      const mine = now; setTimeout(() => { if (now === mine) hint.hidden = true; }, F.hintTime);
      history.pushState({ fullPage: true }, ""); entered = false;
      if (F.wholeScreen) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
      el.focus({ preventScroll: true }); stayOn();
    }
  };
})();
