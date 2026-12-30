(() => {
  "use strict";
  const root = document.querySelector(".transform-demo");
  if (!root) return;
  const $ = (selector) => root.querySelector(selector);

  // The original Vane 06 binary STL is also the site's downloadable sample.
  // Preserve its triangle strip order for the sparse mesh overlay below.
  function decodeVane(buffer) {
    const view = new DataView(buffer);
    const count = view.getUint32(80, true);
    if (count !== 5760 || buffer.byteLength !== 84 + 50 * count) throw new Error("Unexpected Vane 06 mesh");
    const points = [],
      triangles = [],
      indices = new Map();
    for (let face = 0; face < count; face++) {
      const triangle = [];
      for (let vertex = 0; vertex < 3; vertex++) {
        const offset = 84 + face * 50 + 12 + vertex * 12;
        const point = [0, 4, 8].map((delta) => Number(view.getFloat32(offset + delta, true).toFixed(4)));
        const key = point.join(",");
        if (!indices.has(key)) {
          indices.set(key, points.length);
          points.push(point);
        }
        triangle.push(indices.get(key));
      }
      triangles.push(triangle);
    }
    return { points, triangles };
  }
  async function load() {
    const control = $("#turn");
    control.disabled = true;
    $("#turn span").textContent = "加载模型中";
    try {
      const response = await fetch("assets/media/vane-06/Vane-06.stl");
      if (!response.ok) throw new Error("Model unavailable");
      const geometry = decodeVane(await response.arrayBuffer());
      mount(geometry);
    } catch (error) {
      console.error("Vane 06 demo unavailable", error);
      $("#turn span").textContent = "重新加载模型";
      $("#announce").textContent = "模型加载失败，请重试。";
      control.disabled = false;
      control.addEventListener("click", load, { once: true });
    }
  }
  function mount(geometry) {
    function lock(obj) {
      if (obj && typeof obj === "object") {
        Object.values(obj).forEach(lock);
        Object.freeze(obj);
      }
      return obj;
    }
    const narrow = matchMedia("(max-width: 700px)");
    // The model geometry and camera stay fixed. Only the document instance's Transform changes.
    const data = lock({ geometry, camera: { elevation: 0.69, azimuth: 0, zoom: 10.15 } });
    // The notification identifies the object and field. Adapters read the pose later.
    const id = "vane-06";
    const instances = new Map();
    function changeAngle(deg) {
      instances.set(id, lock({ Transform: { rotationZ: deg } }));
      return Object.freeze({ id, propertyName: "Transform" });
    }
    function readTransform(objectId) {
      return instances.get(objectId).Transform;
    }
    // The four canvases render serially. Reuse the two working resolutions on every replay.
    function surface(width, height) {
      const layer = document.createElement("canvas");
      layer.width = width;
      layer.height = height;
      const ink = layer.getContext("2d");
      return { layer, ink, buffer: new Float32Array(width * height), rgba: ink.createImageData(width, height) };
    }
    const still = surface(1120, 708);
    const preview = surface(560, 354);
    // Orthographic software rendering keeps all four views on the same camera.
    function draw(mode, pose, moving = false) {
      const { points, triangles } = data.geometry;
      const { camera } = data;
      const canvas = mode === "data" ? $("#mesh") : $("#" + mode);
      const { layer, ink, buffer, rgba } = moving ? preview : still;
      const W = layer.width,
        H = layer.height,
        ratio = W / 1120,
        ctx = canvas.getContext("2d");
      canvas.dataset.angle = String(pose);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const pixels = rgba.data;
      pixels.fill(0);
      buffer.fill(-1e6);
      const elevation = camera.elevation,
        c = Math.cos(elevation),
        s = Math.sin(elevation);
      const normalize = (a, b, c) => {
        let l = Math.hypot(a, b, c) || 1;
        return [a / l, b / l, c / l];
      };
      const light = normalize(-0.54, 0.8, 0.71),
        shine = normalize(-0.55, 0.66, 1.62);
      let projected;
      function project(cx, cy, k, theta) {
        const ca = Math.cos(theta),
          sa = Math.sin(theta);
        const rz = (pose * Math.PI) / 180,
          co = Math.cos(rz),
          si = Math.sin(rz);
        const vertices = points.map(([x, y, z]) => {
          const localX = x;
          x = x * co - y * si;
          y = localX * si + y * co;
          const u = x * ca - y * sa,
            v = x * sa + y * ca;
          return [cx + u * k, cy - (v * s + (z - 7) * c) * k, ((z - 7) * s - v * c) * k + cy];
        });
        projected = vertices;
        const faceN = [],
          smooth = new Map();
        for (let j = 0; j < triangles.length; j++) {
          let ids = triangles[j],
            A = vertices[ids[0]],
            B = vertices[ids[1]],
            C = vertices[ids[2]];
          const x = B[0] - A[0],
            y = A[1] - B[1],
            z = B[2] - A[2],
            u = C[0] - A[0],
            v = A[1] - C[1],
            w = C[2] - A[2];
          const n = normalize(y * w - z * v, z * u - x * w, x * v - y * u);
          faceN.push(n);
          for (let id of ids) {
            const key = Math.floor(j / 720) * points.length + id;
            let m = smooth.get(key) || [0, 0, 0];
            smooth.set(key, [m[0] + n[0], m[1] + n[1], m[2] + n[2]]);
          }
        }
        for (const [i, m] of smooth) smooth.set(i, normalize(...m));
        for (let j = 0; j < triangles.length; j++) {
          if (faceN[j][2] <= 0) continue;
          let [a, b, d] = triangles[j],
            A = vertices[a],
            B = vertices[b],
            D = vertices[d],
            base = Math.floor(j / 720) * points.length;
          let n = smooth.get(base + a),
            m = smooth.get(base + b),
            o = smooth.get(base + d);
          const lx = Math.max(0, Math.floor(Math.min(A[0], B[0], D[0]))),
            rx = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], D[0])));
          const ty = Math.max(0, Math.floor(Math.min(A[1], B[1], D[1]))),
            by = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], D[1])));
          const bu = B[0] - A[0],
            bv = B[1] - A[1],
            du = D[0] - A[0],
            dv = D[1] - A[1],
            det = bu * dv - bv * du;
          if (Math.abs(det) < 0.000001) continue;
          for (let y = ty; y <= by; y++)
            for (let x = lx; x <= rx; x++) {
              const u = ((x - A[0]) * dv - (y - A[1]) * du) / det,
                v = (bu * (y - A[1]) - bv * (x - A[0])) / det,
                t = 1 - u - v;
              if (t < -0.00001 || u < -0.00001 || v < -0.00001) continue;
              let idx = y * W + x,
                z = t * A[2] + u * B[2] + v * D[2];
              if (z <= buffer[idx]) continue;
              buffer[idx] = z;
              let nx = t * n[0] + u * m[0] + v * o[0],
                ny = t * n[1] + u * m[1] + v * o[1],
                nz = t * n[2] + u * m[2] + v * o[2];
              const diffuse = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
              const spec = Math.max(0, nx * shine[0] + ny * shine[1] + nz * shine[2]);
              const sheen =
                53 * Math.pow(spec, 12) + 65 * Math.pow(spec, 62) + Math.pow(1 - Math.max(nz, 0), 3) * 65;
              const local = (x - cx) / (k * 84),
                height = (cy - y) / (k * 84);
              let gloss = 0.21 + 0.57 * diffuse + 0.17 * ny - 0.13 * local + 0.17 * height;
              if (j >= 5040) gloss *= 0.47;
              let rim = Math.max(0, Math.sin(nx * 5 + ny * 3 + 1)) * 22;
              let rgb = idx * 4;
              if (mode === "data") {
                const dim = 1 - Math.min(1, Math.max(0, gloss));
                pixels[rgb] = 221 - 75 * dim;
                pixels[rgb + 1] = 249 - 42 * dim;
                pixels[rgb + 2] = 237 - 39 * dim;
              } else if (mode === "web") {
                pixels[rgb] = 8 + gloss * 90 + sheen + rim;
                pixels[rgb + 1] = 60 + gloss * 168 + sheen * 0.88 + rim;
                pixels[rgb + 2] = 51 + gloss * 135 + sheen + rim;
              } else if (mode === "vtk") {
                let k = 0.21 + 0.53 * diffuse + 0.12 * ny + 0.12 * nz + 0.04 * height;
                if (j >= 5040) k *= 0.6;
                pixels[rgb] = 28 + 142 * k;
                pixels[rgb + 1] = 45 + 175 * k;
                pixels[rgb + 2] = 71 + 185 * k;
              } else {
                let stripe = ny * 0.83 + nx * 0.35 + nz * 0.23;
                const env = 0.49 + 0.18 * Math.sin(stripe * 9) + 0.08 * Math.cos(stripe * 23) + 0.27 * gloss;
                let g =
                  env * (0.61 + 0.4 * diffuse) +
                  0.36 * Math.pow(spec, 20) +
                  0.22 * Math.pow(1 - Math.max(nz, 0), 3);
                if (j >= 5040) g *= 0.56;
                pixels[rgb] = 32 + 262 * g;
                pixels[rgb + 1] = 31 + 213 * g + sheen * 0.21;
                pixels[rgb + 2] = 28 + 140 * g + sheen * 0.41;
              }
              pixels[rgb + 3] = 255;
            }
        }
      }
      project(W / 2, H * 0.493, camera.zoom * ratio, camera.azimuth);
      for (let i = 0; i < buffer.length; i++) {
        if (buffer[i] < 0 || mode === "data") continue;
        let occlusion = 0;
        for (let step of [4, 10, 18, 36]) {
          for (const d of [step, -step, step * W, -step * W]) {
            let gap = buffer[i + d] - buffer[i];
            if (gap > step * 1.15 && gap < 160) occlusion += 0.035;
          }
        }
        for (let k = 0; k < 3; k++) pixels[i * 4 + k] *= 1 - occlusion;
      }
      ink.putImageData(rgba, 0, 0);
      if (mode === "data" || mode === "web") {
        ink.save();
        const isData = mode === "data";
        if (!isData) ink.globalCompositeOperation = "source-atop";
        const spacing = isData ? 9 : 15;
        ink.lineCap = "round";
        ink.lineJoin = "round";
        // The eight rings follow the triangle strips of the original Vane 06 mesh.
        const ring = (r, i) => projected[triangles[720 * (r % 8) + 2 * ((i + 360) % 360)][0]];
        const visible = ([x, y, z]) => buffer[Math.round(y) * W + Math.round(x)] <= z + 3.2 * ratio;
        function segment(a, b) {
          const len = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
          let last = false;
          for (let p = 0; p <= len; p++) {
            const t = p / len,
              pt = a.map((n, i) => n + (b[i] - n) * t),
              seen = visible(pt);
            if (seen && last) ink.lineTo(pt[0], pt[1]);
            else ink.moveTo(pt[0], pt[1]);
            last = seen;
          }
        }
        for (let r = 0; r < 8; r++) {
          ink.beginPath();
          for (let i = 0; i < 360; i++) segment(ring(r, i), ring(r, i + 1));
          ink.strokeStyle = isData ? "#06694f" : "rgba(5,69,52,.70)";
          ink.lineWidth = (isData ? 3.7 : 2.1) * ratio;
          ink.stroke();
        }
        ink.beginPath();
        for (let r = 0; r < 8; r++) {
          for (let i = 0; i < 360; i += spacing) {
            segment(ring(r, i), ring(r + 1, i));
            if (isData && (r === 4 || r === 2)) segment(ring(r, i), ring(r + 1, i + spacing));
          }
        }
        ink.strokeStyle = isData ? "#178365b0" : "rgba(4,72,56,.61)";
        ink.lineWidth = (isData ? 2.6 : 2.15) * ratio;
        ink.stroke();
        if (isData) {
          ink.fillStyle = "#006047";
          ink.strokeStyle = "#eefff8";
          ink.lineWidth = 1.6 * ratio;
          for (let r of [2, 4, 5, 6, 7])
            for (let i = 0; i < 360; i += spacing * 2) {
              const v = ring(r, i);
              if (visible(v)) {
                ink.beginPath();
                ink.arc(v[0], v[1], (r === 4 ? 8 : 5) * ratio, 0, Math.PI * 2);
                ink.fill();
                ink.stroke();
              }
            }
          ink.globalCompositeOperation = "source-atop";
          ink.fillStyle = "rgba(0,120,72,.035)";
          ink.fillRect(0, 0, W, H);
        }
        ink.restore();
      }
      if (mode !== "data") {
        ctx.shadowColor = "rgba(0,14,9,.62)";
        ctx.shadowBlur = 27;
        ctx.shadowOffsetX = 13;
        ctx.shadowOffsetY = 30;
      }
      if (!moving && (mode !== "data" || narrow.matches)) {
        const { layer: down, ink: reduced } = preview;
        reduced.save();
        reduced.clearRect(0, 0, down.width, down.height);
        reduced.imageSmoothingQuality = "high";
        reduced.drawImage(layer, 0, 0, W / 2, H / 2);
        reduced.restore();
        ctx.drawImage(down, 0, 0, W, H);
      } else ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
    }
    const results = Array.from(root.querySelectorAll(".result"));
    const diagram = $(".figure"),
      source = $(".route .port");
    function route() {
      const box = $(".route").getBoundingClientRect();
      const W = box.width,
        H = box.height,
        stack = narrow.matches;
      if (W < 1 || H < 1) return;
      const junction = stack ? Math.round(W * 0.21) : Math.round(W * 0.44);
      const x0 = stack ? junction : 5,
        y0 = stack ? 5 : H / 2,
        end = W - (stack ? 6 : 8);
      const bend = stack ? 9 : Math.min(17, W * 0.15);
      const stem = stack ? "M" + x0 + " " + y0 : "M" + x0 + " " + y0 + "H" + junction;
      $(".route .stem").setAttribute("d", stem);
      source.setAttribute("cx", x0);
      source.setAttribute("cy", y0);

      for (const el of results) {
        const r = el.getBoundingClientRect(),
          y = r.top - box.top + r.height / 2;
        const dir = Math.sign(y - y0),
          start = "M" + junction + " " + y0;
        const delta = Math.abs(y - y0);
        let path = "";
        if (stack) {
          path = "V" + (y - bend) + " Q" + junction + " " + y + " " + (junction + bend) + " " + y;
        } else if (delta > 2) {
          path =
            "H" +
            (junction - bend) +
            " Q" +
            junction +
            " " +
            y0 +
            " " +
            junction +
            " " +
            (y0 + dir * bend) +
            " V" +
            (y - dir * bend) +
            " Q" +
            junction +
            " " +
            y +
            " " +
            (junction + bend) +
            " " +
            y;
        }
        const arrow = stack ? 5 : 7;
        path +=
          "H" + end + " m-" + arrow + " -" + arrow + " l" + arrow + " " + arrow + " -" + arrow + " " + arrow;
        const d = stack ? start + path : "M" + x0 + " " + y0 + path;
        $('.branch[data-to="' + el.dataset.key + '"]').setAttribute("d", d);
      }
    }
    const turn = $("#turn"),
      reset = $("#reset"),
      notice = $("#notice"),
      line = $("#output-title small");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pulses = Array.from(root.querySelectorAll(".pulse"));
    const paths = Array.from(root.querySelectorAll(".branch"));
    const announce = $("#announce");
    let generation = 0;
    const tasks = new Set();
    function later(ms, fn) {
      const key = generation;
      const handle = setTimeout(() => {
        tasks.delete(handle);
        if (key === generation) fn();
      }, ms);
      tasks.add(handle);
    }
    function stop() {
      generation++;
      for (const timer of tasks) clearTimeout(timer);
      tasks.clear();
      pulses.forEach((p) => p.setAttribute("visibility", "hidden"));
    }
    function state(el, name, description) {
      el.dataset.state = name;
      el.querySelector(".status").textContent = description;
    }
    function label(phase, routeText, summary) {
      diagram.dataset.phase = phase;
      notice.textContent = routeText;
      line.textContent = summary;
    }
    function button(text, busy) {
      turn.querySelector("span").textContent = text;
      turn.setAttribute("aria-disabled", String(busy));
    }
    function resetScene() {
      stop();
      changeAngle(0);
      label("ready", "变更通知", "读取文档，各自重绘");
      $("#before").hidden = true;
      $("#angle").textContent = "0°";
      button("旋转叶轮", false);
      reset.disabled = true;
      draw("data", 0);
      paths.forEach((path) => path.classList.remove("arrived"));
      for (const el of results) {
        state(el, "ready", "当前 0°");
        draw(el.dataset.key, readTransform(id).rotationZ);
      }
    }
    function sweep(mode, from, to, finish) {
      if (motion.matches) {
        draw(mode, to);
        finish();
        return;
      }
      const start = performance.now();
      function frame() {
        const p = Math.min(1, (performance.now() - start) / 430);
        if (p === 1) {
          draw(mode, to);
          finish();
          return;
        }
        draw(mode, from + (to - from) * p * p * (3 - 2 * p), true);
        later(17, frame);
      }
      frame();
    }
    function complete() {
      label("done", "已通知变更", "已读最新变换");
      button("再看一次", false);
      announce.textContent = "实例变换已通知。三个画面都已读取最新变换并重绘到 30 度。";
    }
    function repaint(el, event, immediate) {
      // This read happens when each adapter processes the change.
      const transform = readTransform(event.id);
      const canvas = el.querySelector("canvas");
      const finish = () => {
        state(el, "done", "已重绘 " + transform.rotationZ + "°");
        if (results.every((r) => r.dataset.state === "done")) complete();
      };
      if (immediate) {
        draw(el.dataset.key, transform.rotationZ);
        finish();
      } else sweep(el.dataset.key, Number(canvas.dataset.angle), transform.rotationZ, finish);
    }
    function receive(el, event, immediate) {
      if (event.propertyName !== "Transform") return;
      state(el, "received", "收到变更");
      if (immediate) {
        repaint(el, event, true);
        return;
      }
      later(620, () => {
        state(el, "reading", "读取最新变换");
        later(240, () => repaint(el, event, false));
      });
    }
    // Stagger the three paths for clarity. This is not engine timing.
    function notify(event, immediate) {
      label("notify", "变换已更改", event.propertyName + " 已变更");
      announce.textContent = "文档发出实例变换通知。各路将从文档读取最新变换。";
      results.forEach((el, i) => {
        const pulse = pulses[i],
          path = paths[i];
        const arrive = () => {
          pulse.setAttribute("visibility", "hidden");
          path.classList.add("arrived");
          receive(el, event, immediate);
        };
        if (immediate) {
          arrive();
          return;
        }
        const start = performance.now(),
          duration = 710 + i * 400;
        function travel() {
          const t = Math.min(1, (performance.now() - start) / duration);
          if (t === 1) {
            arrive();
            return;
          }
          const point = path.getPointAtLength((path.getTotalLength() - (narrow.matches ? 14 : 20)) * t);
          pulse.setAttribute("cx", point.x);
          pulse.setAttribute("cy", point.y);
          pulse.setAttribute("visibility", "visible");
          later(17, travel);
        }
        travel();
      });
    }
    function rotate() {
      if (turn.getAttribute("aria-disabled") === "true") return;
      if (diagram.dataset.phase === "done") resetScene();
      stop();
      const prior = readTransform(id).rotationZ;
      const event = changeAngle(30);
      const current = readTransform(event.id).rotationZ;
      label("write", "待通知", "文档已更新");
      $("#before").textContent = prior + "° →";
      $("#before").hidden = false;
      $("#angle").textContent = current + "°";
      button("演示中", true);
      reset.disabled = false;
      announce.textContent = "叶轮实例的变换已更新，旋转角度由 0 度变为 30 度。";
      if (motion.matches) {
        draw("data", current);
        notify(event, true);
        return;
      }
      sweep("data", prior, current, () => later(160, () => notify(event, false)));
    }
    turn.addEventListener("click", rotate);
    reset.addEventListener("click", () => {
      resetScene();
      turn.focus({ preventScroll: true });
      announce.textContent = "已复位，文档和三个画面均为 0 度。";
    });
    motion.addEventListener("change", () => {
      if (motion.matches && turn.getAttribute("aria-disabled") === "true") {
        stop();
        draw("data", readTransform(id).rotationZ);
        notify({ id, propertyName: "Transform" }, true);
      }
    });
    resetScene();
    // The overview uses the initial pose, independent of later interaction.
    for (const [id, source] of [["solid", "web"], ["wire", "mesh"]]) {
      const canvas = document.getElementById(id);
      canvas.getContext("2d").drawImage(document.getElementById(source), 0, 0);
    }
    route();
    turn.disabled = false;
    window.addEventListener("resize", route);
    if (window.ResizeObserver) new ResizeObserver(route).observe(diagram);
  }
  load();
})();
