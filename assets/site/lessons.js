(() => {
  // Keep previously shared evidence links useful after moving the evidence.
  function oldLink() {
    if (["#journal-story", "#journal-title"].includes(location.hash)) {
      location.replace("features.html#journal");
      return true;
    }
    return false;
  }
  if (oldLink()) return;
  window.addEventListener("hashchange", oldLink);

  const films = [...document.querySelectorAll("[data-course] video")];
  const stamp = seconds => "00:" + String(Math.floor(seconds)).padStart(2, "0");
  for (const video of films) {
    const course = video.closest("[data-course]");
    const screen = video.closest(".course-screen");
    const name = course.querySelector("h2").textContent;
    const controls = screen.querySelector(".course-controls");
    const play = controls.querySelector("[data-play]");
    const expand = controls.querySelector("[data-expand]");
    const progress = controls.querySelector("input");
    const clock = controls.querySelector(".course-clock");
    const chapters = [...course.querySelectorAll("button[data-at]")];

    function sync() {
      const pos = video.currentTime;
      const next = video.ended ? "重播" : video.paused ? "播放" : "暂停";
      play.title = next;
      play.setAttribute("aria-label", next + "，" + name);
      screen.dataset.state = video.ended ? "ended" : !video.paused ? "playing" : pos ? "paused" : "initial";
      progress.value = pos;
      clock.textContent = stamp(pos);
      progress.setAttribute("aria-valuetext", Math.floor(pos) + " 秒，共 " + progress.max + " 秒");
      const current = chapters.findLast(button => pos >= Number(button.dataset.at));
      for (const step of chapters) {
        if (step === current && (pos || !video.paused)) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
      }
    }

    function start(at) {
      if (at !== undefined) video.currentTime = at;
      video.play().catch(error => {
        if (error.name === "AbortError" || video.controls) return;
        // Native controls and a direct file link remain usable if playback is restricted.
        video.controls = true;
        controls.hidden = true;
        delete screen.dataset.state;
        const link = document.createElement("a");
        link.href = video.src;
        link.className = "first-link";
        link.textContent = "打开教学视频 ↗";
        screen.after(link);
      });
    }
    function toggle() {
      if (video.paused) start(video.ended ? 0 : undefined);
      else video.pause();
    }
    video.addEventListener("play", () => {
      for (const other of films) if (other !== video && !other.paused) other.pause();
    });
    for (const type of ["play", "pause", "timeupdate", "loadedmetadata", "seeked", "ended"]) {
      video.addEventListener(type, sync);
    }
    play.addEventListener("click", toggle);
    video.addEventListener("click", () => { if (!video.controls) toggle(); });
    controls.querySelector("[data-restart]").addEventListener("click", () => start(0));
    progress.addEventListener("input", () => {
      if (video.preload === "none") video.preload = "metadata";
      video.currentTime = progress.valueAsNumber;
      sync();
    });

    for (const button of chapters) {
      button.addEventListener("click", () => {
        start(Number(button.dataset.at));
        const rect = screen.getBoundingClientRect();
        const top = document.querySelector(".topbar").getBoundingClientRect().bottom;
        if (rect.top < top || rect.bottom > innerHeight) {
          screen.scrollIntoView({ block: "center", behavior: "instant" });
        }
      });
    }

    function expanded() {
      return document.fullscreenElement === screen || screen.classList.contains("is-expanded");
    }
    function label() {
      expand.title = expanded() ? "退出全屏" : "全屏观看";
      expand.setAttribute("aria-label", expand.title + "，" + name);
    }
    function fallback(on) {
      screen.classList.toggle("is-expanded", on);
      label();
    }
    expand.addEventListener("click", async () => {
      if (document.fullscreenElement === screen) return document.exitFullscreen();
      if (expanded()) return fallback(false);
      if (document.fullscreenEnabled && screen.requestFullscreen) {
        try {
          await screen.requestFullscreen();
          return;
        } catch { /* Embedded browsers may restrict the Fullscreen API. */ }
      }
      if (video.webkitSupportsFullscreen && video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      } else fallback(true);
    });
    document.addEventListener("fullscreenchange", label);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && screen.classList.contains("is-expanded")) fallback(false);
    });
    video.controls = false;
    controls.hidden = false;
    sync();
  }
})();
