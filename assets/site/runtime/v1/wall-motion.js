// The clock only advances while the demonstration is visible and playing.
// Each pass visits both extremes, then returns to the user's starting size.
const order = ["thickness", "length", "width"];
const idleDelay = 4000;
const frameInterval = 1000 / 30;
const hint = "拖动滑杆或线框可手动操作，松开约 4 秒后自动继续。";

export function wallMotion(lab, form, controls, edit, reducedMotion, initialize) {
  const toggle = lab.querySelector("[data-wall-playback]");
  const status = lab.querySelector("[data-wall-status]");
  const pointers = new Set();
  const keys = new Set();
  const visible = new Set();
  const dialog = document.querySelector(".home-dialog");
  let preference;
  let frame, timer, resumeAt = 0;
  let previous, elapsed = 0, index = 0, pass;

  function prepare() {
    const input = controls.find(control => control.name === order[index]);
    const low = Number(input.min), high = Number(input.max);
    const start = input.valueAsNumber;
    const ends = start > high - (high - low) * .2 ? [low, high] : [high, low];
    const legs = [];
    let from = start, time = 0;
    for (const to of [...ends, start]) {
      if (to === from) continue;
      const duration = 240 + 2160 * Math.abs(to - from) / (high - low);
      legs.push({ from, to, time, duration });
      from = to;
      time += duration + 220;
    }
    return { input, legs, duration: time + 270 };
  }

  function advance(now) {
    frame = requestAnimationFrame(advance);
    const delta = now - previous;
    if (delta < frameInterval - 1) return;
    previous = now;
    // Never fast-forward over a whole leg after a slow frame or initial shader compile.
    elapsed += Math.min(delta, 90);
    pass ??= prepare();
    const leg = pass.legs.findLast(item => elapsed >= item.time);
    const t = Math.min(1, (elapsed - leg.time) / leg.duration);
    const value = Math.round(leg.from + (leg.to - leg.from) * (.5 - .5 * Math.cos(Math.PI * t)));
    if (pass.input.valueAsNumber !== value) {
      pass.input.valueAsNumber = value;
      edit(pass.input);
    }
    if (elapsed >= pass.duration) {
      index = (index + 1) % order.length;
      elapsed = 0;
      pass = undefined;
    }
  }

  function sync() {
    clearTimeout(timer);
    const enabled = preference ?? !reducedMotion.matches;
    const action = enabled ? "暂停演示" : preference === false ? "继续演示" : "播放演示";
    if (toggle.textContent !== action) toggle.textContent = action;
    toggle.dataset.playing = String(enabled);
    const now = performance.now();
    const blocked = !enabled || document.hidden || dialog?.open || !visible.size ||
      !lab.querySelector("[data-rendered]") || keys.size || pointers.size;
    if (blocked || now < resumeAt) {
      cancelAnimationFrame(frame);
      frame = undefined;
      if (!blocked) timer = setTimeout(sync, resumeAt - now);
      return;
    }
    if (frame !== undefined) return;
    if (status.textContent !== hint) status.textContent = hint;
    // Draw the first small step immediately, even when an idle browser
    // has reduced its animation frame rate during the manual hold.
    previous = now - (pass ? frameInterval : 2 * frameInterval);
    advance(now);
  }

  // Observe the controls and renderings independently. The mobile layout is
  // taller than a viewport, and the header may cover the top of the lab.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.intersectionRatio >= .25) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    sync();
  }, { rootMargin: "-72px 0px -6px", threshold: .25 });
  observer.observe(form.querySelector('[data-field="thickness"]'));
  for (const view of lab.querySelectorAll("[data-viewport]")) observer.observe(view);
  document.addEventListener("visibilitychange", sync);
  if (dialog) new MutationObserver(sync).observe(dialog, { attributes: true, attributeFilter: ["open"] });

  function showMode() {
    sync();
    status.textContent = (preference ?? !reducedMotion.matches) ? hint : "自动演示已暂停。可以手动调整尺寸或转动线框。";
  }
  reducedMotion.addEventListener("change", () => {
    if (preference !== false) preference = undefined;
    showMode();
  });
  toggle.addEventListener("click", () => {
    preference = !(preference ?? !reducedMotion.matches);
    resumeAt = 0;
    if (preference) initialize();
    showMode();
  });
  toggle.hidden = false;
  showMode();

  function hold() {
    resumeAt = performance.now() + idleDelay;
    sync();
  }
  function releasePointer(event) {
    if (pointers.delete(event.pointerId)) hold();
  }
  lab.addEventListener("pointerdown", event => {
    if (!event.target.closest(".wall-field, [data-backend=web] canvas")) return;
    initialize();
    pointers.add(event.pointerId);
    sync();
  }, true);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    window.addEventListener(type, releasePointer, true);
  }
  lab.addEventListener("keydown", event => {
    if (!event.target.matches('input[type="range"], [data-backend=web] canvas')) return;
    if (!/^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(event.key)) return;
    initialize();
    keys.add(event.key);
    sync();
  }, true);
  window.addEventListener("keyup", event => {
    if (keys.delete(event.key)) hold();
  }, true);
  window.addEventListener("blur", () => {
    if (!keys.size && !pointers.size) return;
    keys.clear();
    pointers.clear();
    hold();
  });

  // A manual edit starts a new pass from exactly the displayed values.
  // A camera drag or explicit pause only freezes the current pass.
  return {
    sync,
    edited(name) {
      initialize();
      index = order.indexOf(name);
      elapsed = 0;
      pass = undefined;
      hold();
    },
  };
}
