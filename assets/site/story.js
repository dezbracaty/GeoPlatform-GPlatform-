(() => {
  const reels = [...document.querySelectorAll("[data-reel]")].map((article) => ({
    video: article.querySelector("video"),
    frame: article.querySelector(".story-reel-frame"),
    button: article.querySelector("[data-reel-control]"),
    area: 0,
    ratio: 0,
    preference: "auto",
    wanted: false,
    blocked: false,
    near: false,
    warmed: false,
  }));
  if (!reels.length) return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const reduceData = matchMedia("(prefers-reduced-data: reduce)");
  const singlePreview = matchMedia("(max-width: 720px), (pointer: coarse)");
  const connection = navigator.connection;
  const dialog = document.querySelector(".home-dialog");
  const topbar = document.querySelector(".topbar");
  const priority = reels.find(reel => reel.video.hasAttribute("data-priority-reel"));
  let priorityReady = !priority;
  const firehorse = reels.filter(reel => reel.video.dataset.reelGroup === "firehorse");
  let lastManual;
  let scheduled = false;

  function label(reel) {
    const action = reel.video.paused ? "播放预览" : "暂停预览";
    reel.button.textContent = action;
    reel.button.setAttribute("aria-label", action + "：" + reel.button.dataset.reelLabel);
  }

  function canAutoPlay() {
    return !reduceMotion.matches && !reduceData.matches && !connection?.saveData;
  }

  function canWarm() {
    return priorityReady && canAutoPlay() && !document.hidden && !dialog?.open &&
      !["slow-2g", "2g", "3g"].includes(connection?.effectiveType);
  }

  function warmCandidate(reel) {
    return reel.near && !reel.blocked && reel.preference !== "pause" && !reel.video.hasAttribute("src");
  }

  let warmPending = false;
  function warmNearby() {
    if (warmPending || !canWarm() || !reels.some(warmCandidate)) return;
    warmPending = true;
    const warm = () => {
      warmPending = false;
      if (!canWarm()) return;
      for (const reel of reels) {
        if (!warmCandidate(reel)) continue;
        reel.warmed = true;
        reel.video.preload = "metadata";
        reel.video.src = reel.video.dataset.reelSource;
      }
    };
    if (window.requestIdleCallback) window.requestIdleCallback(warm);
    else setTimeout(warm, 80);
  }

  if (priority) {
    const presented = () => {
      priorityReady = true;
      priority.video.dataset.reelPresented = "";
      priority.video.dispatchEvent(new Event("reel-presented"));
      schedule();
    };
    if (priority.video.requestVideoFrameCallback) priority.video.requestVideoFrameCallback(presented);
    else priority.video.addEventListener("loadeddata", presented, { once: true });
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const reel = reels.find(item => (item.frame || item.video) === entry.target);
        reel.near = entry.isIntersecting;
      }
      schedule();
    }, { rootMargin: "0px 0px 240px 0px" });
    for (const reel of reels) {
      if (!reel.video.hasAttribute("data-reel-warm")) continue;
      const target = reel.frame || reel.video;
      observer.observe(target);
    }
  }

  function showFallback(reel) {
    reel.blocked = true;
    request(reel, false, true);
    label(reel);
    if (reel === priority) reel.video.dispatchEvent(new Event("reel-unavailable"));
    schedule();
  }

  function request(reel, wanted, release = false) {
    const { video } = reel;
    if (!wanted) {
      if (reel.wanted) video.pause();
      reel.wanted = false;
      const keepWarm = reel.warmed && reel.near && reel.preference !== "pause" && !reel.blocked && canWarm();
      if (release && !keepWarm && video.hasAttribute("src") && (!video.hasAttribute("data-keep-position") || reel.blocked)) {
        reel.warmed = false;
        video.preload = "none";
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    if (reel.wanted) return;
    reel.wanted = true;
    if (!video.hasAttribute("src")) video.src = video.dataset.reelSource;
    video.muted = true;
    video.play().catch((error) => {
      if (!reel.wanted || error.name === "AbortError") return;
      showFallback(reel);
    });
  }

  function measure() {
    const top = topbar?.getBoundingClientRect().bottom ?? 0;
    for (const reel of reels) {
      const rect = (reel.frame || reel.video).getBoundingClientRect();
      const width = Math.max(0, Math.min(innerWidth, rect.right) - Math.max(0, rect.left));
      const height = Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(top, rect.top));
      reel.area = width * height;
      reel.ratio = rect.width && rect.height ? reel.area / (rect.width * rect.height) : 0;
    }
  }

  function reconcile() {
    measure();
    const autoplay = canAutoPlay();
    const slowLink = ["slow-2g", "2g"].includes(connection?.effectiveType);
    let visible = document.hidden || dialog?.open ? [] : reels.filter((reel) => {
      if (reel.blocked || reel.preference === "pause") return false;
      const manual = reel.preference === "play";
      return manual ? reel.ratio >= .10 : autoplay && reel.ratio >= .46 &&
        !(slowLink && reel.video.hasAttribute("data-save-bandwidth"));
    });
    if (!priorityReady && visible.includes(priority) && !visible.some(reel => reel.preference === "play")) {
      visible = [priority];
    }
    if (firehorse.length === 2 && firehorse.every(reel => visible.includes(reel))) {
      const [hero, print] = firehorse;
      const active = firehorse.includes(lastManual) ? lastManual : hero.area >= print.area ? hero : print;
      visible = visible.filter(reel => !firehorse.includes(reel) || reel === active);
    }
    if (singlePreview.matches && visible.length > 1) {
      const active = visible.reduce((largest, reel) => reel.area > largest.area ? reel : largest);
      visible = [active];
    }

    for (const reel of reels) {
      if (visible.includes(reel)) continue;
      const otherFirehorse = firehorse.includes(reel) && firehorse.some(other => visible.includes(other));
      const release = reel.ratio < .10 || reel.blocked || dialog?.open || otherFirehorse || (reel.preference === "auto" && !autoplay);
      request(reel, false, release);
    }
    for (const reel of visible) request(reel, true);
    warmNearby();
  }

  for (const reel of reels) {
    const { video } = reel;
    const rate = Number(video.dataset.reelRate) || 1;
    const stages = [...video.closest("[data-reel]").querySelectorAll("[data-stage]")];
    if (stages.length) {
      const cue = video.parentElement.querySelector(".ai-cue");
      const initial = cue.textContent;
      let selected;
      const highlight = () => {
        const current = stages.findLast(stage => video.currentTime >= Number(stage.dataset.stage));
        if (selected === current) return;
        selected = current;
        cue.textContent = current
          ? [stages.indexOf(current) + 1 + " / " + stages.length, ...Array.from(current.children, node => node.textContent)].join(" · ")
          : initial;
        for (const stage of stages) stage.classList.toggle("is-current", stage === current);
      };
      video.addEventListener("timeupdate", highlight);
      video.addEventListener("emptied", highlight);
    }
    video.defaultPlaybackRate = video.playbackRate = rate;
    reel.button.hidden = false;
    label(reel);
    video.addEventListener("playing", () => label(reel));
    video.addEventListener("pause", () => label(reel));
    video.addEventListener("error", () => {
      if (video.hasAttribute("src")) showFallback(reel);
    });
    if (video.dataset.reelStart) {
      const start = Number(video.dataset.reelStart);
      const end = Number(video.dataset.reelEnd);
      video.addEventListener("loadedmetadata", () => {
        if (video.currentTime < start) video.currentTime = start;
      });
      video.addEventListener("timeupdate", () => {
        if (reel.wanted && !video.seeking && video.currentTime >= end) video.currentTime = start;
      });
    }
    reel.button.addEventListener("click", () => {
      if (!reel.video.paused || reel.wanted) {
        reel.preference = "pause";
      } else {
        reel.preference = "play";
        lastManual = reel;
        reel.blocked = false;
        measure();
        const otherIsLarger = singlePreview.matches && reels.some((other) => other.area > reel.area);
        if (reel.ratio < .10 || otherIsLarger) reel.video.scrollIntoView({ block: "center" });
      }
      reconcile();
    });
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      reconcile();
    });
  }

  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  addEventListener("pageshow", reconcile);
  document.addEventListener("visibilitychange", reconcile);
  for (const preference of [reduceMotion, reduceData, singlePreview, connection]) {
    preference?.addEventListener?.("change", reconcile);
  }
  if (dialog) new MutationObserver(reconcile).observe(dialog, { attributeFilter: ["open"] });
  reconcile();
})();
