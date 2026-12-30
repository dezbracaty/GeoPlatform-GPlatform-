const running = new Set();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 570px)");
const players = Array.from(document.querySelectorAll(".motion-player"), (box) => {
  const video = box.querySelector("video");
  video.muted = true;
  return {
    box, video, toggle: box.querySelector(".motion-toggle"),
    state: box.querySelector(".motion-state"), ratio: 0, userPaused: false, blocked: false
  };
});
let current = null;
let preferred = null;

function findVisible() {
  const candidates = players.filter((item) => item.ratio >= .48 && !item.box.closest("[hidden]"));
  if (preferred && candidates.includes(preferred)) return preferred;
  const center = innerHeight / 2;
  return candidates.sort((a, b) => {
    const middle = (item) => {
      const bounds = item.video.getBoundingClientRect();
      return Math.abs((bounds.top + bounds.bottom) / 2 - center);
    };
    return middle(a) - middle(b);
  })[0] || null;
}

function status(item, text) {
  item.state.textContent = text;
}

function choose() {
  const next = document.hidden ? null : findVisible();
  current = next;
  for (const item of players) {
    if (item !== next && (!item.video.paused || running.has(item))) item.video.pause();
  }
  if (!next || next.userPaused || next.blocked || (reduced.matches && preferred !== next)) return;
  if (!next.video.getAttribute("src")) {
    const { src, mobileSrc, mobilePoster } = next.video.dataset;
    if (narrow.matches && mobileSrc) {
      next.video.poster = mobilePoster;
      next.video.src = mobileSrc;
    } else {
      next.video.src = src;
    }
  }
  if (!next.video.paused || running.has(next)) return;
  running.add(next);
  status(next, "正在缓冲…");
  next.video.play().then(() => {
    if (current !== next || next.userPaused) next.video.pause();
  }).catch((error) => {
    if (error.name === "AbortError") return;
    next.blocked = true;
    status(next, "可点播放");
  }).finally(() => {
    running.delete(next);
    if (current === next && next.video.paused && !next.blocked && !next.userPaused) requestAnimationFrame(choose);
  });
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const item = players.find(({ video }) => video === entry.target);
    item.ratio = entry.intersectionRatio;
  }
  choose();
}, { threshold: [0, .48, .55, .7, .9, 1] });

for (const item of players) {
  observer.observe(item.video);
  item.toggle.addEventListener("click", () => {
    if (item.toggle.textContent === "暂停") {
      item.userPaused = true;
      item.video.pause();
      status(item, "已暂停");
    } else {
      item.userPaused = false;
      item.blocked = false;
      preferred = item;
      choose();
    }
  });
  item.video.addEventListener("playing", () => {
    if (current !== item || item.userPaused) {
      item.video.pause();
      return;
    }
    if (!item.box.hasAttribute("data-first-activation")) {
      item.box.dataset.firstActivation = String(navigator.userActivation?.hasBeenActive ?? "unavailable");
    }
    const reveal = () => item.box.classList.add("has-frame");
    if ("requestVideoFrameCallback" in item.video) item.video.requestVideoFrameCallback(reveal);
    else reveal();
    item.toggle.textContent = "暂停";
    status(item, "静音播放");
  });
  item.video.addEventListener("pause", () => {
    item.toggle.textContent = "播放";
    status(item, item.userPaused ? "已暂停" : "静音 · 进入视野播放");
  });
  item.video.addEventListener("error", () => {
    item.blocked = true;
    status(item, "可打开 MP4");
  });
}
document.addEventListener("visibilitychange", choose);
reduced.addEventListener("change", () => {
  if (reduced.matches && current && preferred !== current) current.video.pause();
  choose();
});

document.querySelectorAll("[data-tabset]").forEach((group) => {
  const tabs = [...group.querySelectorAll(":scope > [role=tablist] [role=tab]")];
  function select(tab) {
    for (const entry of tabs) {
      const on = entry === tab;
      entry.setAttribute("aria-selected", String(on));
      entry.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(entry.getAttribute("aria-controls"));
      panel.hidden = !on;
      if (!on) panel.querySelectorAll(".manual-demo-video").forEach((video) => video.pause());
    }
    preferred = null;
    choose();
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
      if (journal && /^#journal-(camera|profile|result)$/.test(location.hash)) {
        select(journal);
      }
    };
    restoreAnchor();
    addEventListener("hashchange", restoreAnchor);
  }
});

const lesson = players.find((item) => item.box.id === "print-lesson-player");
if (lesson) {
  const chapters = [...document.querySelectorAll("[data-lesson-time]")];
  const caption = document.querySelector("#lesson-caption");
  let queuedTime = null;
  function markChapter(chapter) {
    for (const other of chapters) other.setAttribute("aria-current", String(other === chapter));
    caption.textContent = chapter.dataset.caption;
  }
  function visitChapter(chapter) {
    queuedTime = Number(chapter.dataset.lessonTime);
    markChapter(chapter);
    lesson.userPaused = false;
    lesson.blocked = false;
    preferred = lesson;
    lesson.video.scrollIntoView({ block: "center", behavior: "instant" });
    if (lesson.video.readyState > 0) {
      lesson.video.currentTime = queuedTime;
      queuedTime = null;
    }
    choose();
  }
  chapters.forEach((chapter) => chapter.addEventListener("click", () => visitChapter(chapter)));
  const visitChapterLink = () => {
    const anchor = location.hash.slice(1);
    const chapter = chapters.find((item) => item.id === anchor || item.id === anchor + "-tab");
    if (chapter) visitChapter(chapter);
  };
  addEventListener("load", visitChapterLink, { once: true });
  addEventListener("hashchange", visitChapterLink);
  lesson.video.addEventListener("loadedmetadata", () => {
    if (queuedTime !== null) {
      lesson.video.currentTime = queuedTime;
      queuedTime = null;
    }
  });
  lesson.video.addEventListener("timeupdate", () => {
    const chapter = [...chapters].reverse().find((item) => lesson.video.currentTime + .035 >= Number(item.dataset.lessonTime));
    if (chapter) markChapter(chapter);
  });
}

// These clips use the browser's controls and never enter the visibility autoplay queue.
const manualClips = document.querySelectorAll(".manual-demo-video");
if (manualClips.length) {
  const pauseOffscreen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting && document.fullscreenElement !== entry.target) entry.target.pause();
    }
  });
  manualClips.forEach((video) => pauseOffscreen.observe(video));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) manualClips.forEach((video) => video.pause());
  });
}

for (const comparison of document.querySelectorAll(".journal-pair")) {
  const cues = [...comparison.querySelectorAll("[data-journal-cue]")];
  const clips = comparison.querySelectorAll(".manual-demo-video");

  function seek(cue) {
    if (!cue) return;
    const times = cue.dataset.journalCue.split(" ").map(Number);
    clips.forEach((video, index) => {
      video.pause();
      video.currentTime = times[index];
    });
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
