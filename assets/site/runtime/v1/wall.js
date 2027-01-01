import { wallMotion } from "./wall-motion.js";

const wallId = "WALL-001";
const fields = {
  length: { label: "长度", min: 2400, max: 4800, initial: 3600 },
  width: { label: "宽度", min: 1800, max: 3200, initial: 2400 },
  thickness: { label: "厚度", min: 160, max: 720, initial: 360 },
};
const sceneModules = {
  web: () => import("./wall-web.js"),
  vtk: () => import("./wall-vtk.js"),
  material: () => import("./wall-filament.js"),
};

export class Wall {
  #length = fields.length.initial;
  #width = fields.width.initial;
  #thickness = fields.thickness.initial;

  set(property, value) {
    const field = fields[property];
    if (!Object.hasOwn(fields, property) || !Number.isFinite(value) || value < field.min || value > field.max) return false;
    if (property === "length") {
      if (value === this.#length) return false;
      this.#length = value;
    } else if (property === "width") {
      if (value === this.#width) return false;
      this.#width = value;
    } else {
      if (value === this.#thickness) return false;
      this.#thickness = value;
    }
    return true;
  }

  snapshot() {
    return Object.freeze({ id: wallId, length: this.#length, width: this.#width, thickness: this.#thickness });
  }
}

export class WallDocument {
  #object = new Wall();
  #events = new EventTarget();

  readView = Object.freeze({
    getDB: id => id === wallId ? this.#object.snapshot() : undefined,
    subscribe: listener => {
      const onChange = event => listener(event.detail);
      this.#events.addEventListener("DocumentChange", onChange);
      return () => this.#events.removeEventListener("DocumentChange", onChange);
    },
  });

  setDimension(property, value) {
    if (this.#object.set(property,value)) {
      const detail = Object.freeze({ id: wallId, dbType:"Wall", changeType:"PROPERTY_CHANGED", propertyName:property });
      this.#events.dispatchEvent(new CustomEvent("DocumentChange",{detail}));
    }
  }
}

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const description = wall => `${wall.length} × ${wall.width} × ${wall.thickness} mm`;
const svgNamespace = "http://www.w3.org/2000/svg";

function drawConnections(lab, cards) {
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.classList.add("wall-connections");
  svg.setAttribute("aria-hidden", "true");
  const route = classes => {
    const path = document.createElementNS(svgNamespace, "path");
    path.classList.add(...classes);
    svg.append(path);
    return path;
  };
  const connection = route(["wall-trunk"]);
  const trunkPulse = route(["wall-pulse"]);
  const inputs = new Map(cards.map(card => [card, {
    line: route(["wall-branch"]),
    arrow: route(["wall-arrow"]),
    pulse: route(["wall-pulse"]),
  }]));
  lab.prepend(svg);
  const form = lab.querySelector("form");
  const rail = lab.querySelector(".wall-split");
  const compact = matchMedia("(max-width: 760px)");
  function arrange() {
    const base = svg.getBoundingClientRect();
    const db = form.getBoundingClientRect();
    const label = rail.getBoundingClientRect();
    const left = db.left - base.left;
    const start = (compact.matches ? left + 6 : left + db.width / 2);
    const top = db.bottom - base.top;
    const fork = label.bottom - base.top;
    connection.setAttribute("d", `M ${start} ${top} V ${fork}`);
    trunkPulse.setAttribute("d", connection.getAttribute("d"));
    for (const [card, {line, arrow, pulse}] of inputs) {
      const rect = card.getBoundingClientRect();
      if (compact.matches) {
        const tip = rect.left - base.left;
        const y = card.querySelector(".backend-head").getBoundingClientRect().top - base.top + 27;
        line.setAttribute("d", `M ${start} ${fork} V ${y} H ${tip-3}`);
        arrow.setAttribute("d", `M ${tip-7} ${y-3} L ${tip-2} ${y} L ${tip-7} ${y+3}`);
      } else {
        const x = rect.left + rect.width/2 - base.left;
        const y = rect.top - base.top;
        line.setAttribute("d", `M ${start} ${fork} H ${x} V ${y-3}`);
        arrow.setAttribute("d", `M ${x-3} ${y-7} L ${x} ${y-2} L ${x+3} ${y-7}`);
      }
      pulse.setAttribute("d", line.getAttribute("d"));
    }
  }

  function sync() {
    for (const [card, pieces] of inputs) {
      for (const path of Object.values(pieces)) path.dataset.connected = card.dataset.connected;
    }
    // Draw active routes over the shared mobile bus so each detached spur stays dashed.
    for (const [card, {line, arrow, pulse}] of inputs) {
      if (card.dataset.connected === "true") svg.append(line, arrow, pulse);
      else {
        for (const animation of pulse.getAnimations()) animation.cancel();
      }
    }
  }

  arrange();
  sync();
  new ResizeObserver(arrange).observe(lab);
  compact.addEventListener("change", arrange);

  function travel(pulse, duration, delay = 0) {
    for (const animation of pulse.getAnimations()) animation.cancel();
    if (reducedMotion.matches) return;
    const length = pulse.getTotalLength();
    pulse.style.strokeDasharray = `9 ${length + 9}`;
    pulse.animate([
      {strokeDashoffset: 9, opacity: 0},
      {opacity: 1, offset: .16},
      {strokeDashoffset: -length, opacity: 0},
    ], {duration, delay, easing: "ease-out"});
  }

  // Group frequent document changes into legible pulses. Interrupting
  // every in-flight pulse on each frame would keep it pinned at the DB.
  let nextPulse = 0, sendPulse;
  return {
    sync,
    notify() {
      const now = performance.now();
      sendPulse = now >= nextPulse && !reducedMotion.matches;
      if (!sendPulse) return;
      nextPulse = now + 770;
      travel(trunkPulse, 145);
    },
    publish(card) {
      if (sendPulse) travel(inputs.get(card).pulse, 570, 130);
    },
  };
}

class Subscriber {
  #read;
  #element;
  #viewport;
  #loading;
  #engine;
  #indicator;
  #dimensionOutput;
  #button;
  #connections;
  #disconnect;
  #snapshot;
  #version = 0;
  #started = false;
  #module;
  #onReady;

  constructor(element, read, connections, onReady) {
    this.#onReady = onReady;
    this.#read = read;
    this.#connections = connections;
    this.#element = element;
    this.#viewport = element.querySelector("[data-viewport]");
    this.#loading = element.querySelector("[data-loading]");
    this.#indicator = element.querySelector("[data-subscription-state]");
    this.#dimensionOutput = element.querySelector("[data-backend-dims]");
    this.#button = element.querySelector("[data-subscribe-toggle]");
    this.#reconnect();
    this.#button.addEventListener("click", () => {
      if (this.#disconnect) {
        this.#disconnect();
        this.#disconnect = undefined;
        ++this.#version;
        this.#element.dataset.connected = "false";
        this.#button.textContent = "恢复订阅";
        this.#button.setAttribute("aria-label","恢复"+this.#element.querySelector("h4").textContent+"订阅");
        this.#indicator.textContent = "已暂停 · 保留旧场景";
      } else {
        this.#reconnect();
        this.#element.dataset.connected = "true";
        this.#button.textContent = "暂停订阅";
        this.#button.setAttribute("aria-label","暂停"+this.#element.querySelector("h4").textContent+"订阅");
        this.#indicator.textContent = "已订阅";
      }
      this.#connections.sync();
    });
  }

  preload() {
    this.#module ??= sceneModules[this.#element.dataset.backend]();
    return this.#module;
  }

  async start() {
    if (this.#started) return;
    this.#started = true;
    try {
      const module = await this.preload();
      this.#engine = await module.createView(this.#viewport, fields);
      this.#draw(this.#snapshot);
    } catch (error) {
      this.#showError(error);
    }
  }

  #reconnect() {
    this.#disconnect = this.#read.subscribe(change => {
      this.#connections.publish(this.#element);
      this.#refresh(change.id);
    });
    this.#refresh(wallId);
  }

  #refresh(id) {
    const wall = this.#read.getDB(id);
    if (wall) {
      this.#snapshot = wall;
      this.#draw(wall);
    }
  }

  #draw(wall) {
    if (!this.#engine || !wall) return;
    const version = ++this.#version;
    // Coalesce compound resets while painting the new scene and its
    // readout in the same frame as the sliders and document notification.
    queueMicrotask(async () => {
      const valid = () => version === this.#version;
      if (!valid()) return;
      try {
        await this.#engine.update(wall, valid);
        if (!valid()) return;
        this.#loading.hidden = true;
        this.#button.disabled = false;
        this.#dimensionOutput.value = description(wall);
        const first = !this.#element.hasAttribute("data-rendered");
        this.#element.dataset.rendered = description(wall);
        if (first) this.#onReady();
      } catch (error) {
        this.#showError(error);
      }
    });
  }

  #showError(error) {
    this.#engine = undefined;
    this.#loading.textContent = "三维视图不可用。请检查浏览器的 WebGL 2 支持。";
    this.#loading.hidden = false;
    this.#indicator.textContent = "渲染不可用";
    this.#element.dataset.rendererError = error.message ?? String(error);
    console.error("Wall renderer", this.#element.dataset.backend, error);
  }
}

function scheduleScenes(scenes) {
  const lead = document.querySelector("video[data-priority-reel]");
  const dialog = document.querySelector(".home-dialog");
  const reduceData = matchMedia("(prefers-reduced-data: reduce)");
  const connection = navigator.connection;
  const visible = new Set();
  let leadReady = !lead || lead.hasAttribute("data-reel-presented");
  let leadUnavailable = false;
  let near = false;
  let queued = false;
  let prewarmed = false;

  function allowed() {
    return !document.hidden && !dialog?.open;
  }

  function canPrewarm() {
    return allowed() && leadReady && near && !reduceData.matches && !connection?.saveData &&
      !["slow-2g", "2g", "3g"].includes(connection?.effectiveType);
  }

  function reconcile() {
    if (!allowed()) return;
    // Tall home viewports can see Wall on arrival. An actual scroll or direct
    // interaction can start it immediately; otherwise let the lead frame win.
    if (leadReady || leadUnavailable || reducedMotion.matches || reduceData.matches ||
        connection?.saveData || scrollY > 24) {
      for (const scene of visible) scene.subscriber.start();
    }
    if (prewarmed || queued || !canPrewarm()) return;
    queued = true;
    const warm = () => {
      queued = false;
      if (!canPrewarm()) return;
      prewarmed = true;
      // Prewarm the interactive wireframe. The other clients start when their
      // view becomes visible, or when the user goes directly to the demo.
      scenes[0].subscriber.preload().catch(() => {});
    };
    if (window.requestIdleCallback) window.requestIdleCallback(warm);
    else setTimeout(warm, 100);
  }

  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const scene = scenes.find(item => item.view === entry.target);
      if (entry.intersectionRatio >= .15) visible.add(scene);
      else visible.delete(scene);
    }
    reconcile();
  }, { rootMargin: "-72px 0px 0px", threshold: .15 });
  for (const scene of scenes) visibility.observe(scene.view);

  const approach = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    reconcile();
  }, { rootMargin: "0px 0px 320px 0px" });
  approach.observe(scenes[0].view);
  lead?.addEventListener("reel-presented", () => { leadReady = true; reconcile(); }, { once: true });
  lead?.addEventListener("reel-unavailable", () => { leadUnavailable = true; reconcile(); }, { once: true });
  reducedMotion.addEventListener("change", reconcile);
  reduceData.addEventListener("change", reconcile);
  connection?.addEventListener("change", reconcile);
  if (lead) addEventListener("scroll", reconcile, { passive: true });
  document.addEventListener("visibilitychange", reconcile);
  if (dialog) new MutationObserver(reconcile).observe(dialog, { attributeFilter: ["open"] });
}

for (const lab of document.querySelectorAll("[data-wall-lab]")) {
  const db = new WallDocument();
  const ui = lab.querySelector("form");
  const status = lab.querySelector("[data-wall-status]");
  const eventOutput=lab.querySelector("[data-wall-event]");
  const dimensions=lab.querySelector("[data-current-dimensions]");
  const reset=ui.querySelector("[data-wall-reset]");
  const controls=[...ui.querySelectorAll("input")];
  const cards = [...lab.querySelectorAll("[data-backend]")];
  const connections = drawConnections(lab, cards);
  db.readView.subscribe(change => {
    connections.notify();
    const wall = db.readView.getDB(change.id);
    if (ui.dataset.changed !== change.propertyName) {
      ui.dataset.changed = change.propertyName;
      eventOutput.value = change.id + " · " + change.propertyName;
    }
    dimensions.value = description(wall);
  });
  const scenes = cards.map(card => ({
    view: card.querySelector("[data-viewport]"),
    subscriber: new Subscriber(card, db.readView, connections, () => motion.sync()),
  }));
  const sectionAnchor = "#" + lab.closest("section").id;
  function initialize() {
    window.removeEventListener("hashchange", followAnchor);
    for (const { subscriber } of scenes) subscriber.start();
  }
  function followAnchor() {
    if (location.hash === sectionAnchor) initialize();
  }
  if (location.hash === sectionAnchor) initialize();
  else window.addEventListener("hashchange", followAnchor);

  function edit(input) {
    const value=input.valueAsNumber;
    const label=value+" mm";
    ui.querySelector('[data-dimension="'+input.name+'"]').value=label;
    input.setAttribute("aria-valuetext",label);
    db.setDimension(input.name,value);
    reset.disabled=controls.every(control=>control.valueAsNumber===fields[control.name].initial);
  }

  const motion = wallMotion(lab, ui, controls, edit, reducedMotion, initialize);
  scheduleScenes(scenes);
  for (const input of controls) {
    input.setAttribute("aria-valuetext",input.value+" mm");
    input.addEventListener("input", () => {
      motion.edited(input.name);
      edit(input);
    });
  }
  ui.addEventListener("reset",event => {
    event.preventDefault();
    motion.edited("thickness");
    for (const input of controls) {
      input.value=fields[input.name].initial;
      edit(input);
    }
    delete ui.dataset.changed;
    status.textContent = "文档尺寸已复位，在线后端读取初始尺寸。";
  });
}
