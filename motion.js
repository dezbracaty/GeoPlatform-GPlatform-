const motionPlayback = (() => {
  const desktop = matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const iPadDesktopMode = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const header = document.querySelector(".topbar");
  const clips = new Map();
  let owner;
  let candidateTimer;
  let pageReady = document.readyState === "complete";
  let focused = true;
  let autoplayDenied = false;

  function visibleArea(video, bounds = video.getBoundingClientRect()) {
    const top = header?.getBoundingClientRect().bottom ?? 0;
    return Math.max(0, Math.min(bounds.right, innerWidth) - Math.max(bounds.left, 0))
      * Math.max(0, Math.min(bounds.bottom, innerHeight) - Math.max(bounds.top, top));
  }

  function isFullscreen(video) {
    return video.webkitDisplayingFullscreen || document.fullscreenElement === video;
  }

  function desktopMotion() {
    return desktop.matches && !iPadDesktopMode && !reducedMotion.matches;
  }

  function canAutoPlay() {
    return pageReady && focused && !document.hidden && desktopMotion() && !autoplayDenied;
  }

  function setButton(clip, label, status = "", busy = false) {
    clip.button.textContent = label;
    clip.button.setAttribute("aria-label", label + "：" + clip.video.getAttribute("aria-label"));
    if (busy) clip.button.setAttribute("aria-disabled", "true");
    else clip.button.removeAttribute("aria-disabled");
    clip.status.textContent = status;
  }

  function showPlay(clip, label = clip.cued ? "播放定位片段" : "播放", status = "") {
    clip.video.controls = false;
    clip.video.removeAttribute("tabindex");
    clip.button.hidden = false;
    clip.box?.classList.remove("has-frame");
    setButton(clip, label, status);
  }

  function stop({ remember = true } = {}) {
    if (!owner) return;
    const { clip, ready } = owner;
    owner = undefined;
    clearTimeout(clip.timeout);
    const { video } = clip;
    if (remember && ready && !video.ended && !video.seeking) {
      clip.position = video.currentTime;
    }
    video.pause();
    // A paused player can still fill its buffer. Release its source before any handoff.
    video.removeAttribute("src");
    video.preload = "none";
    video.load();
    showPlay(clip);
  }

  function disarm() {
    clearTimeout(candidateTimer);
    stop();
  }

  function scheduleCandidate() {
    clearTimeout(candidateTimer);
    if (!canAutoPlay() || (owner && owner.kind !== "auto")) return;
    candidateTimer = setTimeout(() => {
      if (!canAutoPlay() || (owner && owner.kind !== "auto")) return;
      if (owner) {
        const { video } = owner.clip;
        const bounds = video.getBoundingClientRect();
        if (isFullscreen(video) || visibleArea(video, bounds) >= bounds.width * bounds.height * 0.45) return;
      }
      let best;
      let largest = 0;
      for (const clip of clips.values()) {
        if (clip.suppressed || clip.blocked) continue;
        const { video } = clip;
        const bounds = video.getBoundingClientRect();
        const visible = visibleArea(video, bounds);
        if (!visible || visible < bounds.width * bounds.height * 0.45) continue;
        if (video.hasAttribute("data-primary-video") && scrollY <= 1) {
          best = clip;
          break;
        }
        if (visible > largest) {
          best = clip;
          largest = visible;
        }
      }
      if (best) start(best, "auto");
    }, 320);
  }

  function checkViewport() {
    if (owner) {
      const { video } = owner.clip;
      if (video.closest("[hidden]") || (!isFullscreen(video) && !visibleArea(video))) stop();
    }
    scheduleCandidate();
  }

  function fail(attempt, denied = false) {
    if (owner !== attempt) return;
    const { clip, kind } = attempt;
    if (kind === "auto") {
      clip.blocked = true;
      if (denied) autoplayDenied = true;
    }
    stop();
    if (denied && kind === "auto") {
      showPlay(clip, "点击播放", "浏览器已阻止自动播放，可以手动播放。");
    } else {
      showPlay(clip, "重试播放", "视频暂时无法播放。");
    }
  }

  function checkReady(attempt) {
    if (!attempt || owner !== attempt || attempt.ready) return;
    const { clip, kind, target } = attempt;
    const { video } = clip;
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.seeking) return;
    if (target !== undefined && Math.abs(video.currentTime - target) > 0.35) return;
    if (kind !== "preview" && (!attempt.playing || video.paused)) return;
    if (document.hidden || (!isFullscreen(video) && !visibleArea(video))) {
      stop();
      return;
    }
    attempt.ready = true;
    clearTimeout(clip.timeout);
    const hadFocus = clip.button === document.activeElement;
    video.controls = true;
    video.tabIndex = 0;
    clip.box?.classList.add("has-frame");
    if (clip.box) {
      setButton(clip, kind === "preview" ? "播放" : "暂停",
        kind === "preview" ? "已定位，可点击播放。" : "播放中");
    } else {
      clip.button.hidden = true;
      clip.status.textContent = kind === "preview" ? "已定位，可点击播放。" : "";
      if (hadFocus) video.focus({ preventScroll: true });
    }
  }

  function start(clip, kind) {
    if (document.hidden || !visibleArea(clip.video)) return;
    if (owner?.clip === clip && owner.kind === kind) return;
    clearTimeout(candidateTimer);
    if (owner?.clip === clip) clearTimeout(clip.timeout);
    else stop();
    const { video, position: target } = clip;
    const attempt = { clip, kind, target };
    owner = attempt;
    if (kind === "auto") video.muted = true;
    if (kind === "manual") clip.suppressed = true;
    const label = target === undefined ? "正在加载…" : "正在定位…";
    setButton(clip, label, label, kind !== "auto");
    clip.timeout = setTimeout(() => fail(attempt), kind === "auto" ? 8000 : 18000);
    if (!video.hasAttribute("src")) {
      video.preload = kind === "preview" ? "auto" : "none";
      video.src = video.dataset.src;
      // Set a default start before metadata while the manual play call still has user activation.
      if (target !== undefined) video.currentTime = target;
    }
    if (kind === "preview") checkReady(attempt);
    else video.play().catch((error) => fail(attempt, error.name === "NotAllowedError"));
  }

  function manualButton(clip) {
    if (owner?.clip === clip && owner.kind !== "preview") {
      if (owner.ready) {
        clip.suppressed = true;
        stop();
        return;
      }
      if (owner.kind === "manual") return;
    }
    start(clip, "manual");
  }

  const observe = new IntersectionObserver(checkViewport);
  for (const video of document.querySelectorAll("video[data-src]")) {
    const box = video.closest(".motion-player");
    let button = box?.querySelector(".motion-toggle");
    let status = box?.querySelector(".motion-state");
    if (!button) {
      const frame = document.createElement("div");
      frame.className = "deferred-video";
      video.before(frame);
      button = document.createElement("button");
      button.className = "motion-toggle deferred-video-play";
      button.type = "button";
      status = document.createElement("span");
      status.className = "deferred-video-status";
      frame.append(video, button, status);
    }
    status.setAttribute("role", "status");
    const clip = { video, box, button, status };
    clips.set(video, clip);
    showPlay(clip);
    button.addEventListener("click", () => manualButton(clip));
    observe.observe(video);

    video.addEventListener("loadedmetadata", () => {
      if (owner?.clip !== clip || owner.target === undefined) return;
      if (Math.abs(video.currentTime - owner.target) > 0.08) video.currentTime = owner.target;
    });
    for (const event of ["seeked", "loadeddata", "playing"]) {
      video.addEventListener(event, () => {
        if (owner?.clip !== clip) return;
        if (event === "playing") owner.playing = true;
        checkReady(owner);
      });
    }
    video.addEventListener("play", () => {
      if (video.paused) return;
      if (owner?.clip !== clip || document.hidden) {
        video.pause();
      } else if (owner.kind === "preview") {
        owner.kind = "manual";
        clip.suppressed = true;
        setButton(clip, "暂停");
      }
    });
    function takeNativeControl(event) {
      if (!event.isTrusted || owner?.clip !== clip || owner.kind !== "auto" || !owner.ready) return;
      owner.kind = "manual";
      clip.suppressed = true;
    }
    video.addEventListener("pointerdown", takeNativeControl);
    video.addEventListener("keydown", takeNativeControl);
    video.addEventListener("pause", () => {
      if (owner?.clip !== clip || owner.kind === "preview" || !video.paused || !owner.ready || video.ended) return;
      if (!document.hidden && visibleArea(video)) clip.suppressed = true;
      const hadFocus = video === document.activeElement;
      stop();
      if (hadFocus && !document.hidden) button.focus({ preventScroll: true });
    });
    video.addEventListener("error", () => {
      if (owner?.clip === clip && video.error) fail(owner);
    });
    video.addEventListener("ended", () => {
      if (owner?.clip !== clip || !video.ended) return;
      clip.suppressed = true;
      clip.cued = false;
      clip.position = undefined;
      stop({ remember: false });
      showPlay(clip, "重播");
    });
  }

  addEventListener("load", () => {
    pageReady = true;
    scheduleCandidate();
  }, { once: true });
  addEventListener("pagehide", () => {
    pageReady = false;
    disarm();
  });
  addEventListener("pageshow", () => {
    pageReady = document.readyState === "complete";
    scheduleCandidate();
  });
  addEventListener("blur", () => {
    focused = false;
    if (!owner || !isFullscreen(owner.clip.video)) disarm();
  });
  addEventListener("focus", () => {
    focused = true;
    scheduleCandidate();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) disarm();
    else scheduleCandidate();
  });
  function conditionsChanged() {
    if (owner && owner.kind !== "manual" && !desktopMotion()) stop();
    checkViewport();
  }
  desktop.addEventListener("change", conditionsChanged);
  reducedMotion.addEventListener("change", conditionsChanged);
  addEventListener("scroll", checkViewport, { passive: true });
  addEventListener("resize", checkViewport);
  addEventListener("hashchange", checkViewport);

  function locate(videos, times, preview = false) {
    if (owner) stop({ remember: !videos.includes(owner.clip.video) });
    videos.forEach((video, index) => {
      const clip = clips.get(video);
      clip.cued = true;
      clip.position = times[index];
      clip.suppressed = true;
      showPlay(clip);
    });
    if (preview && desktopMotion() && focused) start(clips.get(videos[0]), "preview");
  }

  return { checkViewport, locate };
})();

// The existing tab selection and fragment routes run before the first candidate is chosen.
document.querySelectorAll("[data-tabset]").forEach((group) => {
  const tabs = [...group.querySelectorAll(":scope > [role=tablist] [role=tab]")];
  function select(tab) {
    for (const entry of tabs) {
      const on = entry === tab;
      entry.setAttribute("aria-selected", String(on));
      entry.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(entry.getAttribute("aria-controls"));
      panel.hidden = !on;
    }
    motionPlayback.checkViewport();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (event) => {
      let next;
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
          next = (index + 1) % tabs.length;
          break;
        case "ArrowLeft":
        case "ArrowUp":
          next = (index + tabs.length - 1) % tabs.length;
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = tabs.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      select(tabs[next]);
      tabs[next].focus();
    });
  });
  const ai = tabs.find((entry) => entry.id === "demo-ai-tab");
  const journal = tabs.find((entry) => entry.id === "demo-journal-tab");
  if (ai) {
    const restoreAnchor = () => {
      if (location.hash === "#ai-control") select(ai);
      if (journal && /^#journal-(camera|profile|result)$/.test(location.hash)) select(journal);
    };
    restoreAnchor();
    addEventListener("hashchange", restoreAnchor);
  }
});

for (const comparison of document.querySelectorAll(".journal-pair")) {
  const cues = [...comparison.querySelectorAll("[data-journal-cue]")];
  const clips = [...comparison.querySelectorAll(".manual-demo-video")];

  function seek(cue) {
    if (!cue) return;
    // Queue both positions. Only the side explicitly played should request its media.
    motionPlayback.locate(clips, cue.dataset.journalCue.split(" ").map(Number));
    for (const link of cues) {
      if (link === cue) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    }
  }

  function restoreCue() {
    seek(cues.find((cue) => cue.hash === location.hash));
  }

  cues.forEach((cue) => cue.addEventListener("click", () => {
    if (cue.hash === location.hash) seek(cue);
  }));
  addEventListener("hashchange", restoreCue);
  restoreCue();
}
