(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const videos = all("video"),
    sections = all("main section");
  const desktop = matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const iPadDesktopMode = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const suppressed = new WeakSet();
  const blocked = new WeakSet();
  const positions = new WeakMap();
  const statuses = new WeakMap();
  const header = $("header");
  let owner;
  let candidateTimer;
  let focused = true;
  let pageReady = false;
  let autoplayDenied = false;

  function showButton(v, label = "播放", message = "") {
    const button = v.nextElementSibling;
    button.hidden = false;
    button.removeAttribute("aria-disabled");
    button.querySelector(".launch-label").textContent = label;
    statuses.get(v).textContent = message;
    v.controls = false;
  }
  function unload(v) {
    if (!v.hasAttribute("src")) return;
    if (!positions.has(v) && !v.ended && v.currentTime > 0) positions.set(v, v.currentTime);
    v.removeAttribute("src");
    v.preload = "none";
    v.load();
  }
  function stopOwner(release = false) {
    if (!owner) return;
    const { video, timeout, started, kind } = owner;
    owner = undefined;
    clearTimeout(timeout);
    video.pause();
    if (release || video.networkState === HTMLMediaElement.NETWORK_LOADING || !started) unload(video);
    if (kind !== "manual" || !started || !video.hasAttribute("src")) showButton(video);
    else statuses.get(video).textContent = "";
  }
  function stopOtherLoads(video) {
    for (const v of videos) {
      if (v === video || v.networkState !== HTMLMediaElement.NETWORK_LOADING) continue;
      unload(v);
      showButton(v);
    }
  }
  function pauseAll() {
    stopOwner();
    videos.forEach((v) => { if (!v.paused) v.pause(); });
    stopOtherLoads();
    scheduleCandidate();
  }
  function isFullscreen(v) {
    return v.webkitDisplayingFullscreen || document.fullscreenElement;
  }
  function visibleArea(r, top) {
    return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
      * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, top));
  }
  function canAutoPlay() {
    return pageReady && focused && !autoplayDenied && document.visibilityState === "visible"
      && desktop.matches && !iPadDesktopMode && !reducedMotion.matches && !$("dialog[open]");
  }
  function scheduleCandidate() {
    clearTimeout(candidateTimer);
    if (owner || !canAutoPlay()) return;
    candidateTimer = setTimeout(() => {
      if (owner || !canAutoPlay() || videos.some((v) => v.networkState === HTMLMediaElement.NETWORK_LOADING)) return;
      const top = header.getBoundingClientRect().bottom;
      let selected;
      let largest = 0;
      for (const v of videos) {
        if (suppressed.has(v) || blocked.has(v) || v.ended || v.error) continue;
        const bounds = v.getBoundingClientRect();
        const visible = visibleArea(bounds, top);
        if (visible > largest && visible >= bounds.width * bounds.height * 0.45) {
          selected = v;
          largest = visible;
        }
      }
      if (selected) startPlayback(selected, "auto");
    }, 320);
  }
  function checkViewport() {
    if (owner && !isFullscreen(owner.video)
      && !visibleArea(owner.video.getBoundingClientRect(), header.getBoundingClientRect().bottom)) stopOwner();
    scheduleCandidate();
  }
  function assignSource(v, preview = false) {
    if (!v.poster) v.poster = v.dataset.poster;
    if (!v.hasAttribute("src")) {
      v.preload = preview ? "auto" : "none";
      v.src = v.dataset.src;
    }
  }
  function failed(attempt, denied = false) {
    if (owner !== attempt) return;
    const { video, kind } = attempt;
    if (kind === "auto") {
      blocked.add(video);
      if (denied) autoplayDenied = true;
    }
    stopOwner(true);
    if (denied && kind === "auto") return;
    showButton(video, "重试播放", "视频暂时无法播放，请重试。");
  }
  function checkReady(attempt) {
    if (!attempt || owner !== attempt || attempt.started) return;
    const { video, kind, target } = attempt;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking) return;
    if (target !== undefined && Math.abs(video.currentTime - target) > 0.3) return;
    if (kind !== "preview" && !attempt.playing) return;
    if (kind === "auto" && (!canAutoPlay() || !visibleArea(video.getBoundingClientRect(), header.getBoundingClientRect().bottom))) {
      stopOwner();
      return;
    }
    attempt.started = true;
    clearTimeout(attempt.timeout);
    if (kind === "preview") {
      showButton(video, "播放", "视频已定位，点击播放。");
      return;
    }
    positions.delete(video);
    const button = video.nextElementSibling;
    const hadFocus = button === document.activeElement;
    button.hidden = true;
    button.removeAttribute("aria-disabled");
    button.querySelector("img")?.remove();
    statuses.get(video).textContent = "";
    video.controls = true;
    if (hadFocus && kind === "manual") video.focus({ preventScroll: true });
  }
  function startPlayback(video, kind) {
    if (kind === "manual" && owner?.video === video && owner.kind === "manual") return;
    clearTimeout(candidateTimer);
    if (owner?.video === video) clearTimeout(owner.timeout);
    else stopOwner();
    stopOtherLoads(video);
    if (video.error) unload(video);
    const target = positions.get(video);
    const attempt = { video, kind, target };
    owner = attempt;
    if (kind === "auto") video.muted = true;
    else suppressed.add(video);
    const label = target === undefined ? "正在加载视频…" : "正在定位视频…";
    showButton(video, label, label);
    if (kind === "manual") video.nextElementSibling.setAttribute("aria-disabled", "true");
    attempt.timeout = setTimeout(() => failed(attempt), kind === "auto" ? 8000 : 18000);
    assignSource(video, kind === "preview");
    // The media element accepts a start position before metadata. Keep play() inside
    // the click handler so Safari still sees the trusted gesture.
    if (target !== undefined && Math.abs(video.currentTime - target) > 0.01) video.currentTime = target;
    if (kind === "preview") checkReady(attempt);
    else video.play().catch((error) => failed(attempt, error.name === "NotAllowedError"));
  }

  addEventListener("load", () => {
    pageReady = true;
    scheduleCandidate();
  }, { once: true });
  addEventListener("pagehide", () => {
    pageReady = false;
    pauseAll();
  });
  addEventListener("pageshow", () => {
    pageReady = document.readyState === "complete";
    scheduleCandidate();
  });
  addEventListener("blur", () => {
    focused = false;
    if (!videos.some(isFullscreen)) pauseAll();
  });
  addEventListener("focus", () => {
    focused = true;
    scheduleCandidate();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseAll();
    else scheduleCandidate();
  });
  function environmentChange() {
    if (owner?.kind === "auto" && !canAutoPlay()) stopOwner();
    checkViewport();
  }
  desktop.addEventListener("change", environmentChange);
  reducedMotion.addEventListener("change", environmentChange);
  const inViewport = new IntersectionObserver(checkViewport);
  const nearViewport = new IntersectionObserver((entries, observer) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      if (!target.poster) target.poster = target.dataset.poster;
      observer.unobserve(target);
    }
  }, { rootMargin: "240px 0px" });
  for (const v of videos) {
    const button = v.nextElementSibling;
    const status = document.createElement("span");
    status.className = "media-status";
    status.setAttribute("role", "status");
    v.parentElement.append(status);
    statuses.set(v, status);
    showButton(v);
    button.onclick = () => startPlayback(v, "manual");
    inViewport.observe(v);
    nearViewport.observe(v);
    v.addEventListener("loadedmetadata", () => {
      if (owner?.video !== v || owner.target === undefined) return;
      if (Math.abs(v.currentTime - owner.target) > 0.08) v.currentTime = owner.target;
    });
    for (const event of ["seeked", "loadeddata", "playing"]) {
      v.addEventListener(event, () => {
        if (owner?.video !== v) return;
        if (event === "playing") {
          owner.playing = true;
          statuses.get(v).textContent = "";
        }
        checkReady(owner);
      });
    }
    v.addEventListener("play", () => {
      if (v.paused || owner?.video === v) return;
      // Native controls can start a previously opened video without the overlay.
      stopOwner();
      stopOtherLoads(v);
      suppressed.add(v);
      owner = { video: v, kind: "manual", started: true };
    });
    function takeNativeControl(e) {
      if (e.isTrusted && owner?.video === v && owner.kind === "auto" && owner.started) {
        owner.kind = "manual";
        suppressed.add(v);
      }
    }
    v.addEventListener("pointerdown", takeNativeControl);
    v.addEventListener("keydown", takeNativeControl);
    v.addEventListener("pause", () => {
      if (owner?.video !== v || !v.paused || owner.kind === "preview" || !owner.started) return;
      suppressed.add(v);
      owner = undefined;
      statuses.get(v).textContent = "";
    });
    v.addEventListener("waiting", () => {
      if (owner?.video === v && owner.started) statuses.get(v).textContent = "正在缓冲视频…";
    });
    v.addEventListener("error", () => {
      if (owner?.video === v && v.error) failed(owner);
    });
    v.addEventListener("ended", () => {
      if (owner?.video === v) stopOwner();
      positions.delete(v);
      showButton(v, "重播");
    });
    for (const event of ["suspend", "canplaythrough"]) v.addEventListener(event, scheduleCandidate);
  }
  addEventListener("scroll", checkViewport, { passive: true });
  addEventListener("resize", checkViewport);
  const menu = $("#menu"),
    nav = $("#nav");
  function closeMenu() {
    menu.setAttribute("aria-expanded", "false");
  }
  menu.onclick = () => menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      closeMenu();
      menu.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target)) closeMenu();
  });
  document.addEventListener("focusin", (e) => {
    if (!e.target.closest("header")) closeMenu();
  });
  const siteMenu = $("#site-menu");
  function closeSiteMenu(e) {
    if (!siteMenu.contains(e.target)) siteMenu.open = false;
  }
  document.addEventListener("click", closeSiteMenu);
  document.addEventListener("focusin", closeSiteMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && siteMenu.open) {
      siteMenu.open = false;
      siteMenu.querySelector("summary").focus();
    }
  });
  function mark() {
    const active = sections.filter((s) => s.getBoundingClientRect().top < innerHeight * 0.35).pop();
    for (const a of nav.children) {
      if (active && a.hash === "#" + active.id) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  }
  addEventListener("scroll", mark, { passive: true });
  mark();
  function tx(mode) {
    const undone = mode === 1;
    $(".ledger").classList.toggle("undone", undone);
    $("#plate").src = "assets/media/vane-06/" + ["edit-undo-menu", "undo-empty", "redo-restored"][mode] + ".jpg";
    $("#plate").alt = ["创建模型后打开编辑菜单", "撤销后打印盘为空", "重做后叶轮回到原位"][mode];
    $("#plate").parentElement.setAttribute("aria-label", "放大" + $("#plate").alt);
    $("#historyState").textContent = ["已提交 · 创建模型", "已撤销 · 可重做", "已重做 · 创建模型"][mode];
    $("#objects").textContent = "模型对象　" + (undone ? "0" : "1");
    $("#txLive").textContent = [
      "已提交这组变更，盘上有 1 个叶轮。",
      "整组变更已撤销，打印盘为空。",
      "整组变更已恢复，叶轮回到原位。",
    ][mode];
    $("#undo").disabled = undone;
    $("#redo").disabled = !undone;
    $("#restore").disabled = mode === 0;
    $(undone ? "#redo" : "#undo").focus({ preventScroll: true });
  }
  $("#undo").onclick = () => tx(1);
  $("#redo").onclick = () => tx(2);
  $("#restore").onclick = () => tx(0);
  const modal = $("dialog");
  all(".zoom").forEach(
    (b) =>
      (b.onclick = () => {
        pauseAll();
        modal.querySelector("img").src = b.firstElementChild.src;
        modal.querySelector("img").alt = b.firstElementChild.alt;
        modal.showModal();
      }),
  );
  modal.onclick = (e) => {
    if (e.target === modal) modal.close();
  };
  modal.addEventListener("close", scheduleCandidate);
  function select(selector, b) {
    all(selector).forEach((n) => n.setAttribute("aria-pressed", String(n === b)));
  }
  function route(b) {
    const i = Number(b.dataset.role);
    select("[data-role]", b);
    $(".branchmap").dataset.f = String(i === 2);
    all(".engines article").forEach((a, j) => a.classList.toggle("active", j === Number(i === 2)));
    $("#pathText").textContent =
      b.textContent + "视口 → " + (i === 2 ? "Filament" : "VTK") + " 工厂创建会话 → 返回画面";
  }
  all("[data-role]").forEach((b) => (b.onclick = () => route(b)));
  route($("[data-role]"));
  // Journal stills are previews. Request the matching video only when that side plays.
  const stills = JSON.parse(document.getElementById("cue-frames").textContent);
  function previewCue(v, t) {
    suppressed.add(v);
    positions.set(v, t);
    const button = v.nextElementSibling;
    let freeze = button.querySelector("img");
    if (!freeze) {
      freeze = document.createElement("img");
      freeze.alt = "";
      button.prepend(freeze);
    }
    freeze.src = stills[v.id][String(t)];
    showButton(v);
  }
  function cue(b) {
    pauseAll();
    select("[data-pair]", b);
    const times = b.dataset.pair.split(" ").map(Number);
    [$("#record"), $("#replay")].forEach((v, i) => previewCue(v, times[i]));
    $("#cueState").textContent = [
      "观察模型导入后，两边视角如何转动。",
      "对照工艺选择，层高从 0.20 mm 调至 0.16 mm。",
      "看层位滑块，两边的显示上限都停在第 322 层。",
    ][all("[data-pair]").indexOf(b)];
  }
  all("[data-pair]").forEach(
    (b) =>
      (b.onclick = () => {
        history.replaceState(null, "", "#" + b.id);
        cue(b);
      }),
  );
  all("[data-step]").forEach(
    (b) =>
      (b.onclick = () => {
        const v = $("#ai");
        if (owner?.video !== v || owner.kind !== "preview") pauseAll();
        select("[data-step]", b);
        positions.set(v, Number(b.dataset.step));
        startPlayback(v, "preview");
        $("#aiState").textContent =
          b.dataset.step === "14.8"
            ? "三项操作在同一段快速完成。请查看助手面板中的执行清单。"
            : "所选步骤为「" + b.querySelector("b").textContent + "」，可点击播放实录。";
        if (v.getBoundingClientRect().top < 60) v.scrollIntoView({ block: "start" });
      }),
  );
  const tabs = all(".j-tabs [role=tab]");
  function useJournal(id, focus = false) {
    const tab = tabs.find((t) => t.getAttribute("aria-controls") === id);
    if (!tab) return;
    pauseAll();
    for (const t of tabs) {
      const chosen = t === tab;
      t.setAttribute("aria-selected", String(chosen));
      t.tabIndex = chosen ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !chosen;
    }
    if (focus) {
      tab.focus({ preventScroll: true });
      const target = id === "reproduce" ? "journal-reproduce" : id;
      history.replaceState(null, "", "#" + target);
      const top = $(".j-tabs").getBoundingClientRect().top;
      if (top < $("header").offsetHeight || top > innerHeight * 0.46)
        $("#journal").scrollIntoView({ block: "start" });
    }
    mark();
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => useJournal(tab.getAttribute("aria-controls"), true);
    tab.addEventListener("keydown", (e) => {
      const index = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
      if (typeof index !== "number") return;
      e.preventDefault();
      useJournal(tabs[index].getAttribute("aria-controls"), true);
    });
  });
  all("[data-diff]").forEach(
    (b) =>
      (b.onclick = () => {
        const same = b.dataset.diff === "no";
        select("[data-diff]", b);
        $("#verify").classList.toggle("matches", same);
        $("#diffCopy").textContent = same ? "两张整图相同，没有差异。" : "两张整图不同，标出差异位置。";
        $("#diffTitle").textContent = same ? "画面一致" : "发现差异";
        $("#diffReason").textContent = same
          ? "两张图里的箭头都居中，仅表示这一个验证点一致。"
          : "回放图中的箭头向右偏移，可查看差异图排查原因。";
      }),
  );
  function lessonCue(b) {
    pauseAll();
    select("[data-course]", b);
    previewCue($("#lesson"), Number(b.dataset.course));
    $("#lesson-status").textContent = "预览 " + b.querySelector("time").textContent + " 的画面，点击播放对应实录。";
  }
  all("[data-course]").forEach(
    (b) =>
      (b.onclick = () => {
        history.replaceState(null, "", "#" + b.id);
        lessonCue(b);
        if ($("#lesson").getBoundingClientRect().top < $("header").offsetHeight)
          $("#lesson").scrollIntoView({ block: "start" });
      }),
  );
  // Map bookmarked sections before choosing a Journal tab or seeking a clip.
  const aliases = {
    "journal-reproduce": "reproduce",
    "journal-verify": "verify",
    "journal-tutorial": "tutorial",
    history: "transaction",
    "feature-cases": "transaction",
    replay: "journal",
    mechanism: "backend",
    threading: "backend",
    "ai-demo": "ai-example",
    "ai-control": "ai-example",
    "transform-title": "isolation",
  };
  function jump() {
    pauseAll();
    closeMenu();
    siteMenu.open = false;
    const hash = location.hash.slice(1);
    const t = document.getElementById(aliases[hash] || (/^state-/.test(hash) ? "isolation" : hash));
    if (!t) return;
    if (t.id === "journal") useJournal("reproduce");
    const panel = t.closest("#journal [role=tabpanel]");
    if (panel) {
      useJournal(panel.id);
      if (t === panel) {
        document.getElementById(panel.id + "-tab").focus({ preventScroll: true });
        $("#journal").scrollIntoView({ block: "start" });
        mark();
        return;
      }
    }
    if (t.matches("[data-course]")) lessonCue(t);
    if (t.matches("[data-pair]")) cue(t);
    if (t.matches("details")) t.open = true;
    if (t.matches("main,details,div")) t.tabIndex = -1;
    t.focus({ preventScroll: true });
    t.scrollIntoView({ block: "start" });
    mark();
  }
  all('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (location.hash !== a.hash) history.pushState(null, "", a.hash);
      jump();
    }),
  );
  addEventListener("hashchange", jump);
  // Let the browser finish its initial fragment scroll before resolving aliases
  // and revealing hidden tabs, including when animation frames are suspended.
  const initialHash = location.hash;
  if (initialHash) {
    addEventListener(
      "load",
      () => {
        setTimeout(() => {
          if (location.hash === initialHash) jump();
        }, 0);
      },
      { once: true },
    );
  }
})();
