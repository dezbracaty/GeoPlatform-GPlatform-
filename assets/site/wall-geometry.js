const targetHeight = 1.55;
const studioYaw = .67;
const studioPitch = .30;

export const wallStudio = Object.freeze({
  targetHeight,
  yaw: studioYaw,
  pitch: studioPitch,
  viewSpan: (aspect) => Math.max(4.64, 5.98 / aspect),
  eye(x = 0, yaw = studioYaw, pitch = studioPitch) {
    return [x + Math.sin(yaw) * 10, targetHeight + Math.sin(pitch) * 10, Math.cos(yaw) * 10];
  },
});

export const materials = {
  concrete: { color: [.69, .64, .55], roughness: .89 },
  reveal: { color: [.53, .49, .41], roughness: .85 },
  concreteSide: { color: [.61, .57, .51], roughness: .9 },
  aggregate: { color: [.75, .67, .52], roughness: .92 },
  insulation: { color: [.91, .60, .22], roughness: 1 },
  inner: { color: [.53, .72, .70], roughness: .9 },
  hatch: { color: [.25, .34, .31], roughness: 1 },
  frame: { color: [.15, .12, .09], roughness: .41, metallic: .35 },
  glass: { color: [.07, .17, .19], roughness: .18, metallic: .18 },
  reflection: { color: [.115, .23, .24], roughness: .22, metallic: .15 },
  sill: { color: [.29, .24, .19], roughness: .55, metallic: .28 },
  groove: { color: [.43, .39, .32], roughness: .92 },
  joint: { color: [.40, .36, .31], roughness: .91 },
  floor: { color: [.83, .93, 1], roughness: .94 },
  sectionFloor: { color: [.97, .981, .978], roughness: 1 },
  sectionGrid: { color: [.78, .84, .82], roughness: 1 },
  shadow: { color: [.79, .84, .82], roughness: 1 },
};

const lerp = (a, b, t) => a + (b - a) * t;

function rectangle(x0, y0, x1, y1, notch, z) {
  return [
    [x0 + notch, y0, z], [x1 - notch, y0, z], [x1, y0 + notch, z], [x1, y1 - notch, z],
    [x1 - notch, y1, z], [x0 + notch, y1, z], [x0, y1 - notch, z], [x0, y0 + notch, z],
  ];
}

function clipAtX(points, limit) {
  if (limit === null) return points;
  const polygon = [];
  for (let i = 0; i < points.length; ++i) {
    const a = points[i], b = points[(i + 1) % points.length];
    const inside = a[0] <= limit, nextInside = b[0] <= limit;
    if (inside) polygon.push(a);
    if (inside !== nextInside) {
      const t = (limit - a[0]) / (b[0] - a[0]);
      polygon.push([limit, lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
    }
  }
  return polygon;
}

export function wallMesh(wall, mode = "solid") {
  const l = wall.length / 1000, h = wall.width / 1000, t = wall.thickness / 1000;
  const front = t / 2, back = -front;
  const wx = -.08, halfOpening = .655, bottom = .73, top = 1.69;
  const edge = .045, bevel = .023;
  const crossSection = mode === "section";
  const cutX = crossSection ? wx + .11 : null;
  const surfaces = new Map();
  function polygon(material, points, exact = false) {
    const clipped = exact ? points : clipAtX(points, cutX);
    if (clipped.length < 3) return;
    if (!surfaces.has(material)) surfaces.set(material, { position: [], normal: [], uv: [] });
    const buffer = surfaces.get(material);
    for (let i = 1; i < clipped.length - 1; ++i) {
      const a = clipped[0], b = clipped[i], c = clipped[i + 1];
      const u = b.map((v, j) => v - a[j]), v = c.map((p, j) => p - a[j]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const magnitude = Math.hypot(...n);
      if (magnitude < 1e-9) continue;
      const normal = n.map(value => value / magnitude);
      for (const p of [a, b, c]) {
        buffer.position.push(...p);
        buffer.normal.push(...normal);
        buffer.uv.push(p[0] * .219 + p[2] * .284, p[1] * .309 + p[2] * .097);
      }
    }
  }

  function ring(a, b, material, reverse = false) {
    for (let i = 0; i < a.length; ++i) {
      const j = (i + 1) % a.length;
      const quad = [a[i], a[j], b[j], b[i]];
      polygon(material, reverse ? quad.reverse() : quad);
    }
  }

  function outer(z, off = 0) {
    return rectangle(-l / 2 + off, off, l / 2 - off, h - off, edge, z);
  }
  function opening(z, expand = 0) {
    return rectangle(wx - halfOpening - expand, bottom - expand,
      wx + halfOpening + expand, top + expand, .042, z);
  }

  const faceF = outer(front, bevel), faceB = outer(back, bevel);
  const outerF = outer(front - bevel), outerB = outer(back + bevel);
  const mouthF = opening(front, bevel), mouthB = opening(back, bevel);
  const innerF = opening(front - bevel), innerB = opening(back + bevel);
  ring(faceF, mouthF, "concrete");
  ring(faceB, mouthB, "concreteSide", true);
  ring(faceF, outerF, "concreteSide", true);
  ring(faceB, outerB, "concreteSide");
  ring(outerF, outerB, "concreteSide", true);
  ring(mouthF, innerF, "reveal");
  ring(mouthB, innerB, "reveal", true);
  ring(innerF, innerB, "reveal");

  function box(material, x0, y0, z0, x1, y1, z1, whole = false) {
    const a = [x0,y0,z0], b = [x1,y0,z0], c = [x1,y1,z0], d = [x0,y1,z0];
    const e = [x0,y0,z1], f = [x1,y0,z1], g = [x1,y1,z1], k = [x0,y1,z1];
    for (const quad of [[e,f,g,k],[b,a,d,c],[a,e,k,d],[f,b,c,g],[k,g,c,d],[a,b,f,e]]) {
      polygon(material, quad, whole);
    }
  }

  const frameZ = lerp(back, front, .28);
  const x0 = wx - halfOpening + .016, x1 = wx + halfOpening - .016;
  const y0 = bottom + .016, y1 = top - .016, f = .046;
  box("frame",x0,y0,frameZ-.021,x0+f,y1,frameZ+.021);
  box("frame",x1-f,y0,frameZ-.021,x1,y1,frameZ+.021);
  box("frame",x0,y0,frameZ-.021,x1,y0+f,frameZ+.021);
  box("frame",x0,y1-f,frameZ-.021,x1,y1,frameZ+.021);
  box("frame",wx-.018,y0,frameZ-.019,wx+.018,y1,frameZ+.019);
  box("glass",x0+f,y0+f,frameZ-.006,x1-f,y1-f,frameZ+.004);
  if (mode === "solid") {
    // A soft variation in the glazing tint reads as glazing even without a sky texture.
    const z = frameZ+.0046;
    polygon("reflection", [[x0+f,y1-.39,z],[x1-f,y1-.63,z],[x1-f,y1-.22,z],[x0+f,y1-f,z]]);
    for (const x of [-l*.34,l*.34]) {
      const z = front+.001;
      for (const y of [.35,h-.36]) {
        const circle = Array.from({length:12}, (_,index) => {
          const angle = index*Math.PI/6;
          return [x+Math.cos(angle)*.023,y+Math.sin(angle)*.023,z];
        });
        polygon("groove", circle);
      }
    }
    // Panel joints follow the jambs and preserve the clear opening at all sizes.
    for (const x of [wx-halfOpening-.155,wx+halfOpening+.155]) {
      box("joint",x-.004,.157,front-.001,x+.004,h-.12,front+.001);
    }
    box("joint",-l/2+.045,top+.05,front-.001,l/2-.045,top+.057,front+.001);
  }
  box("sill",x0-.019,bottom-.041,frameZ-.017,x1+.019,bottom-.005,front+.071);
  box("groove",-l/2+.052,.149,front-.002,l/2-.052,.157,front+.0006);
  if (mode !== "section") {
    box("groove",-l/2+.052,h-.117,front-.002,l/2-.052,h-.11,front+.0006);
  }
  if (crossSection) {
    const slices = [[0,.28,"inner"],[.28,.62,"insulation"],[.62,1,"aggregate"]];
    for (const [u,v,material] of slices) {
      const z0 = lerp(back,front,u), z1 = lerp(back,front,v);
      for (const [y0,y1] of [[0,bottom],[top,h]]) {
        polygon(material, [[cutX,y0,z1],[cutX,y0,z0],[cutX,y1,z0],[cutX,y1,z1]], true);
        const x = cutX+.001;
        const slope = material === "insulation" ? .9 : -.65;
        for (let y=y0-.11; y<y1+.15; y+= material === "insulation" ? .057 : .103) {
          const strip = [[x,y,z0],[x,y-.008,z0],
            [x,y-.008+(z1-z0)*slope,z1],[x,y+(z1-z0)*slope,z1]];
          const clipped = clipAtY(clipAtY(strip, y0+.014, 1), y1-.014, -1);
          polygon("hatch", clipped, true);
        }
      }
    }
  }

  if (crossSection) {
    box("sectionFloor",-24,-.045,-24,24,-.015,24,true);
    const y = -.013;
    for (let n=-5; n<=5; ++n) {
      const edge = n*.6;
      polygon("sectionGrid", [[-7,y,edge],[7,y,edge],[7,y,edge-.012],[-7,y,edge-.012]], true);
      polygon("sectionGrid", [[edge,y,7],[edge+.012,y,7],[edge+.012,y,-7],[edge,y,-7]], true);
    }
    box("shadow",-l/2-.09,-.014,back-.10,cutX+.05,-.012,front+.12,true);
  } else if (mode === "solid") {
    box("floor",-16,-.036,-16,16,-.004,16,true);
  }
  return [...surfaces.entries()].map(([material, { position, normal, uv }]) => ({
    material,
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
  }));
}

function clipAtY(points, boundary, direction) {
  const swaps = points.map(([x,y,z]) => [-y*direction,x,z]);
  return clipAtX(swaps, -boundary*direction).map(([y,x,z]) => [x,-y*direction,z]);
}

export function sceneSize(element) {
  const rect = element.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 1.6);
  return [Math.max(1, Math.round(rect.width * ratio)), Math.max(1, Math.round(rect.height * ratio))];
}
