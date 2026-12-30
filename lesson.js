const course = document.querySelector("[data-native-course]");
const courseVideo = course.querySelector("video");
const steps = [...course.querySelectorAll("[data-course-time]")];
const oldLayerLinks = [
  "#first-lesson", "#print-lesson-player", "#lesson-video", "#lesson-caption",
  "#chapter-range", "#chapter-range-tab", "#chapter-layer", "#chapter-layer-tab",
];

function followSection() {
  const hash = location.hash;
  if (oldLayerLinks.includes(hash)) {
    location.replace("cases.html#inspect");
    return;
  }
  if (hash === "#chapter-slice" || hash === "#chapter-slice-tab") {
    location.replace("cases.html#slice");
    return;
  }

  const step = steps.find((item) => item.hash === hash);
  if (!step) return;

  courseVideo.pause();
  courseVideo.preload = "metadata";
  courseVideo.currentTime = Number(step.dataset.courseTime);
  for (const item of steps) {
    if (item === step) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  courseVideo.scrollIntoView({ block: "center", behavior: "instant" });
}

for (const step of steps) {
  step.addEventListener("click", () => {
    if (location.hash === step.hash) followSection();
  });
}
addEventListener("hashchange", followSection);
followSection();
