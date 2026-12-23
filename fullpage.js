/* DropNote – the full page: only the music, to play from. A tap on the right side turns to the next page and a tap on the left side goes back.
   A swipe, the arrow keys, Page Up and Page Down (a Bluetooth pedal sends these) do the same. The screen stays on while it is open.
   It draws nothing itself. app.js gives it the music, as whole pages of a PDF or as separate staff lines. */

const FullPage = (() => {
  const F = SETUP.fullPage;
  let now = null, lock = null, wide = 0;                       // now = { pages or lines, screens, at, closed }
  const el = document.createElement("div");
  el.id = "fullview"; el.hidden = true; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Full page");
  el.innerHTML = `<div class="stage"></div><p class="hint" role="status"></p><div class="corner"><span class="count" aria-live="polite"></span><button aria-label="Close the full page">✕</button></div>`;
  document.body.append(el);
  const stage = el.querySelector(".stage"), hint = el.querySelector(".hint"), count = el.querySelector(".count");

  /* ---- what stands on each screen ---- */
  function plan() {
    const W = stage.clientWidth, H = stage.clientHeight, screens = [], upright = H >= W;
    if (now.lines) {                                           // as many whole staff lines as fit under each other
      let full = 0;
      now.lines.forEach((line, i) => {
        const width = Math.min(W, H / line.ratio), high = width * line.ratio;
        if (!screens.length || full + high > H) { screens.push({ first: i, lines: [] }); full = 0; }
        screens.at(-1).lines.push({ i, width }); full += high;
      });
    } else if (upright || F.sideways === "two") {              // whole pages
      const side = upright ? 1 : 2;
      for (let i = 0; i < now.pages.length; i += side)
        screens.push({ first: i, pages: now.pages.slice(i, i + side).map((p, k) => ({ i: i + k, width: Math.floor(Math.min(W / side, H / p.ratio)), up: 0 })) });
    } else now.pages.forEach((p, i) => {                       // the page as wide as the screen, a part at a time; the parts overlap, so no staff is cut in both
      const last = Math.max(0, W * p.ratio - H), steps = Math.ceil(last / (H * (1 - F.overlap)));
      for (let s = 0; s <= steps; s++) screens.push({ first: i, pages: [{ i, width: W, up: steps ? last * s / steps : 0 }] });
    });
    return screens;
  }
  /* ---- pages are drawn once, and only the ones close by are kept, because a tablet has little memory ---- */
  function pageAt({ i, width }) {
    const p = now.pages[i];
    if (p.el && p.width === width) return p.el;
    p.width = width; p.el = document.createElement("div"); p.el.className = "pdfpage";
    p.el.style.width = width + "px"; p.el.style.height = width * p.ratio + "px";
    p.draw(p.el, width);
    return p.el;
  }
  function show() {
    const { screens, at } = now, screen = screens[at], near = new Set([at - 1, at, at + 1].flatMap(i => screens[i]?.pages?.map(p => p.i) || []));
    if (screen.pages) {
      stage.replaceChildren(...screen.pages.map(p => { const page = pageAt(p); page.style.marginTop = -p.up + "px"; return page; }));
      for (const p of screens[at + 1]?.pages || []) pageAt(p);                             // the next page is ready before you turn
      now.pages.forEach((p, i) => { if (p.el && !near.has(i)) p.el = null; });
    } else {
      const box = document.createElement("div"); box.className = "lines";
      box.innerHTML = screen.lines.map(({ i, width }) => `<div style="width:${width}px">${now.lines[i].svg}</div>`).join("");
      stage.replaceChildren(box);
    }
    count.textContent = screens.length > 1 ? `${at + 1} / ${screens.length}` : "";
  }
  function fit() {                                             // the tablet was turned, or the window changed: stay at the same music
    if (!now) return;
    const first = now.screens?.[now.at].first || 0;
    now.screens = plan(); now.at = Math.max(0, now.screens.findLastIndex(s => s.first <= first));
    while (now.at && now.screens[now.at - 1].first === now.screens[now.at].first) now.at--;
    show();
  }
  function turn(by) {
    const to = now.at + by;
    if (to < 0 || to >= now.screens.length) return;
    now.at = to; hint.hidden = true; show();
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
    now = null; el.hidden = true; stage.replaceChildren(); document.documentElement.classList.remove("fullview");
    lock?.release().catch(() => {}); lock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (history.state?.fullPage) history.back();
    closed();
  }
  el.querySelector("button").addEventListener("click", close);
  addEventListener("popstate", () => { if (now && !history.state?.fullPage) close(); });      // the Back button of the tablet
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
    if (e.key === "Escape") close(); else if (by) turn(by); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  new ResizeObserver(() => { const size = stage.clientWidth * 10000 + stage.clientHeight; if (now && size !== wide) { wide = size; fit(); } }).observe(stage);

  return {
    isOpen: () => !!now,
    close,
    /* music = { pages: [{ ratio: height / width, draw(element, width) }] } or { lines: [{ ratio, svg }] }; closed() is called afterwards */
    open(music, closed) {
      now = { ...music, at: 0, closed }; el.hidden = false; document.documentElement.classList.add("fullview");
      wide = stage.clientWidth * 10000 + stage.clientHeight; fit();
      hint.textContent = now.screens.length > 1 ? F.hint : ""; hint.hidden = now.screens.length < 2;
      const mine = now; setTimeout(() => { if (now === mine) hint.hidden = true; }, F.hintTime);
      history.pushState({ fullPage: true }, ""); entered = false;
      if (F.wholeScreen) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {});
      el.focus({ preventScroll: true }); stayOn();
    }
  };
})();
