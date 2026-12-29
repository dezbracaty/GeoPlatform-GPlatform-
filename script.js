const lessonVideo = document.querySelector("#lesson-video");
const lessonStatus = document.querySelector("#lesson-caption");
let pendingSeek;

function seekLesson(time) {
  if (!lessonVideo) return;
  if (lessonVideo.readyState > 0) {
    lessonVideo.currentTime = time;
  } else {
    pendingSeek = time;
  }
}

document.querySelectorAll("[data-tabset]").forEach((group) => {
  const tabs = [...group.querySelectorAll(":scope > [role=tablist] [role=tab]")];
  function select(tab, interact = false) {
    for (const entry of tabs) {
      const selected = entry === tab;
      entry.setAttribute("aria-selected", String(selected));
      entry.tabIndex = selected ? 0 : -1;
      document.getElementById(entry.getAttribute("aria-controls")).hidden = !selected;
    }
    if (interact && tab.hasAttribute("data-seek")) seekLesson(Number(tab.dataset.seek));
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(tab, true));
    tab.addEventListener("keydown", (event) => {
      let next;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowUp":
          next = (index + tabs.length - 1) % tabs.length;
          break;
        case "ArrowRight":
        case "ArrowDown":
          next = (index + 1) % tabs.length;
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
      select(tabs[next], true);
      tabs[next].focus();
    });
  });

  const aiTab = tabs.find((tab) => tab.id === "demo-ai-tab");
  if (aiTab) {
    const selectLegacyDemo = () => {
      if (location.hash === "#ai-control") select(aiTab);
    };
    selectLegacyDemo();
    window.addEventListener("hashchange", selectLegacyDemo);
  }
});

if (lessonVideo && lessonStatus) {
  // The lesson joins the 17.33-second recording and two stills of 5 and 6 seconds.
  const captions = [
    [22.333, "第三章 · 把下端滑块也移至第 40 层，核对轮廓与填充。此处为实机截图。"],
    [17.333, "第二章 · 拖动右侧上端滑块，范围收至第 1–40 层。此处为实机截图。"],
    [0, "第一章 · 点击切片当前盘，等待 76 层刀路生成。"],
  ];
  const updateCaption = () => {
    const chapter = captions.find(([start]) => start <= lessonVideo.currentTime);
    if (chapter && lessonStatus.textContent !== chapter[1]) lessonStatus.textContent = chapter[1];
  };
  lessonVideo.addEventListener("loadedmetadata", () => {
    if (pendingSeek === undefined) return;
    lessonVideo.currentTime = pendingSeek;
    pendingSeek = undefined;
  });
  lessonVideo.addEventListener("timeupdate", updateCaption);
  lessonVideo.addEventListener("seeked", updateCaption);
}

for (const clip of document.querySelectorAll(".clip")) {
  const video = clip.querySelector("video");
  const playButton = clip.querySelector(".clip-start");
  if (!video || !playButton) continue;

  video.hidden = true;
  playButton.hidden = false;
  playButton.addEventListener("click", () => {
    playButton.hidden = true;
    video.hidden = false;
    video.focus();
    video.play().catch(() => {
      // Native controls remain available when the browser blocks scripted playback.
    });
  }, { once: true });
}

const videos = [...document.querySelectorAll("video")];
for (const video of videos) {
  video.addEventListener("play", () => {
    for (const other of videos) {
      if (other !== video && !other.paused) other.pause();
    }
  });
}
