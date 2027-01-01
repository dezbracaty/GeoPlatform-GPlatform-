import * as THREE from "./vendor/three.module.min.js";
import { wallMesh, sceneSize, wallStudio } from "./wall-geometry.js";

export function createView(container) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("aria-label", "工程线框三维视图，拖动或用方向键转动");
  container.append(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  const drawing = new THREE.Group();
  scene.add(drawing);
  const grid = new THREE.GridHelper(12, 24, 0xa7c2bb, 0xd3e2de);
  scene.add(grid);
  grid.position.y = -.045;

  const notes = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  notes.classList.add("wall-dimensions");
  notes.setAttribute("aria-hidden", "true");
  container.append(notes);

  const body = new THREE.MeshBasicMaterial({ color: 0xe3f0eb, side: THREE.DoubleSide });
  const frame = new THREE.MeshBasicMaterial({ color: 0xc5d9d0, side: THREE.DoubleSide });
  const clearGlass = new THREE.MeshBasicMaterial({ color: 0x94b6ab, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide });
  const edges = new THREE.LineBasicMaterial({ color: 0x2d7262 });
  const details = new THREE.LineBasicMaterial({ color: 0x608b82 });
  let dimensions, yaw = wallStudio.yaw, pitch = wallStudio.pitch;
  let pending = false;

  function positionCamera() {
    const [width, height] = sceneSize(container);
    const aspect = width / height;
    const elevation = Math.atan(Math.sin(pitch));
    // Reserve space for the largest supported wall, independently of the current sliders.
    const edgeDepth = 2.44 * Math.abs(Math.sin(yaw)) + .36 * Math.abs(Math.cos(yaw));
    const envelope = 2 * (1.72 * Math.cos(elevation) + edgeDepth * Math.sin(elevation) + .16);
    const vertical = Math.max(wallStudio.viewSpan(aspect), envelope);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    camera.left = -vertical * aspect / 2;
    camera.right = -camera.left;
    camera.top = vertical / 2;
    camera.bottom = -camera.top;
    camera.near = .1;
    camera.far = 80;
    camera.position.set(...wallStudio.eye(0, yaw, pitch));
    camera.lookAt(0, wallStudio.targetHeight, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function drawMeasurements() {
    const viewWidth = container.clientWidth, viewHeight = container.clientHeight;
    notes.setAttribute("viewBox", "0 0 " + viewWidth + " " + viewHeight);
    if (!dimensions) return;
    const { length, width, thickness } = dimensions;
    const l = length / 2000, y = width / 1000, d = thickness / 2000;
    const project = (v) => {
      const p = new THREE.Vector3(...v).project(camera);
      return [(p.x+1)*viewWidth/2, (1-p.y)*viewHeight/2];
    };
    const guide = (a,b,c,d,txt,shift) => {
      const points = [a,b,c,d].map(project);
      const from = points[1], to = points[2];
      const x = THREE.MathUtils.clamp((from[0]+to[0])/2 + shift[0], 27, viewWidth-27);
      const y = THREE.MathUtils.clamp((from[1]+to[1])/2 + shift[1], 12, viewHeight-5);
      return '<polyline points="' + points.map(p=>p.map(n=>n.toFixed(1)).join(",")).join(" ") + '"/>' +
        '<circle cx="' + from[0] + '" cy="' + from[1] + '" r="1.8"/><circle cx="' + to[0] + '" cy="' + to[1] + '" r="1.8"/>' +
        '<text x="' + x + '" y="' + y + '" text-anchor="middle">' + txt + '</text>';
    };
    notes.innerHTML =
      guide([-l,0,d],[-l,-.23,d],[l,-.23,d],[l,0,d],length+" mm",[0,14]) +
      guide([-l,0,d],[-l-.22,0,d],[-l-.22,y,d],[-l,y,d],width+" mm",[-7,-10]) +
      guide([l,y,d],[l+.21,y+.13,d],[l+.21,y+.13,-d],[l,y,-d],thickness+" mm",[6,-7]);
  }

  function draw() {
    positionCamera();
    renderer.render(scene, camera);
    drawMeasurements();
  }

  function render() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw();
    });
  }

  new ResizeObserver(render).observe(container);
  let drag;
  canvas.addEventListener("pointerdown", (e) => {
    drag = [e.pointerId,e.clientX,e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag[0] !== e.pointerId) return;
    yaw = THREE.MathUtils.clamp(yaw + (e.clientX-drag[1])*.008, -.75, 1.05);
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY-drag[2])*.005, .11, .63);
    drag = [e.pointerId,e.clientX,e.clientY];
    render();
  });
  canvas.addEventListener("lostpointercapture", () => drag = undefined);
  canvas.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    yaw = THREE.MathUtils.clamp(yaw + (e.key==="ArrowLeft" ? -.11 : .11), -.75, 1.05);
    render();
  });

  // The wire mesh retains its topology. Compute the crease edges once
  // and share one dynamic position buffer between each skin and its lines.
  const positions = new Map();
  function setup(part) {
    const attribute = new THREE.BufferAttribute(part.position, 3).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry().setAttribute("position", attribute);
    const material = part.material === "glass" ? clearGlass : part.material === "frame" ? frame : body;
    drawing.add(new THREE.Mesh(geometry, material));

    const crease = new THREE.EdgesGeometry(geometry, 20);
    const ends = crease.getAttribute("position");
    const key = (attr, i) => [attr.getX(i), attr.getY(i), attr.getZ(i)].join(",");
    const vertices = new Map();
    for (let i = 0; i < attribute.count; ++i) vertices.set(key(attribute, i), i);
    const lines = new THREE.BufferGeometry().setAttribute("position", attribute);
    lines.setIndex(Array.from({length: ends.count}, (_, i) => vertices.get(key(ends, i))));
    drawing.add(new THREE.LineSegments(lines, part.material === "glass" ? details : edges));
    crease.dispose();
    positions.set(part.material, attribute);
  }
  return {
    update(wall) {
      dimensions = wall;
      for (const part of wallMesh(wall, "wire")) {
        const attribute = positions.get(part.material);
        if (!attribute) setup(part);
        else {
          attribute.array.set(part.position);
          attribute.needsUpdate = true;
        }
      }
      draw();
    },
  };
}
