import { wallMesh, materials, sceneSize, wallStudio } from "./wall-geometry.js";

let initialization;
function filamentRuntime() {
  initialization ??= new Promise((resolve, reject) => {
    const wasm = document.createElement("link");
    wasm.rel = "preload";
    wasm.as = "fetch";
    wasm.type = "application/wasm";
    wasm.crossOrigin = "anonymous";
    wasm.href = new URL("./vendor/filament.wasm", import.meta.url).href;
    document.head.append(wasm);

    const script = document.createElement("script");
    script.src = new URL("./vendor/filament.js", import.meta.url).href;
    script.onload = () => window.Filament.init([], () => resolve(window.Filament));
    script.onerror = () => reject(new Error("Filament WASM loader unavailable"));
    document.head.append(script);
  });
  return initialization;
}

function range(position) {
  const low = [Infinity,Infinity,Infinity], high=[-Infinity,-Infinity,-Infinity];
  for (let i=0; i<position.length; ++i) {
    const axis=i%3;
    low[axis]=Math.min(low[axis],position[i]);
    high[axis]=Math.max(high[axis],position[i]);
  }
  return { min:low, max:high };
}

// The solid mesh has fixed topology. Each vertex is affine in the three
// dimensions, so three positional targets reproduce wallMesh at any size.
// The reveal, window, hardware and floor keep their own fixed measurements.
const axes = ["length", "width", "thickness"];
function modelBuffer(fields, grain, surfaceNormals) {
  const views=[], accessors=[], primitives=[], definitions=[], segments=[];
  let size=0;
  const align = n => (n+3)&~3;
  function chunk(bytes, target) {
    const view = {buffer:0, byteOffset:size, byteLength:bytes.byteLength};
    if (target) view.target=target;
    segments.push({bytes,offset:size});
    size += align(bytes.byteLength);
    views.push(view);
    return views.length-1;
  }
  function accessor(data, type, count, bounds={}) {
    accessors.push({bufferView:chunk(new Uint8Array(data.buffer),34962),
      componentType:5126, count, type, ...bounds});
    return accessors.length-1;
  }
  const surfaceTexture=chunk(grain), normalTexture=chunk(surfaceNormals);
  const base = Object.fromEntries(axes.map(name => [name, fields[name].initial]));
  const offsets = axes.map(name => wallMesh({...base, [name]:fields[name].max}));
  for (const [index, part] of wallMesh(base).entries()) {
    const style=materials[part.material], count=part.position.length/3;
    const pbr={baseColorFactor:[...style.color,1],
      roughnessFactor:style.roughness, metallicFactor:style.metallic??0};
    const concrete = ["concrete","reveal","concreteSide"].includes(part.material);
    if (concrete) pbr.baseColorTexture={index:0};
    const attributes={
      POSITION:accessor(part.position,"VEC3",count,range(part.position)),
      NORMAL:accessor(part.normal,"VEC3",count),
      TEXCOORD_0:accessor(part.uv,"VEC2",count),
    };
    const targets = offsets.map(parts => {
      const delta = parts[index].position.map((v, i) => v - part.position[i]);
      return { POSITION:accessor(delta, "VEC3", count, range(delta)) };
    });
    primitives.push({attributes, targets, material:definitions.length});
    const material = {name:part.material,pbrMetallicRoughness:pbr,doubleSided:true};
    if (concrete) material.normalTexture={index:1,scale:.72};
    // A neutral fill lifts the cyclorama without washing out the concrete or the cast shadow.
    if (part.material === "floor") material.emissiveFactor=[.08,.12,.17];
    definitions.push(material);
  }

  const json=new TextEncoder().encode(JSON.stringify({
    asset:{version:"2.0"}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    meshes:[{primitives,weights:[0,0,0]}], materials:definitions, accessors,
    bufferViews:views,buffers:[{byteLength:size}],
    images:[{bufferView:surfaceTexture,mimeType:"image/png"},{bufferView:normalTexture,mimeType:"image/png"}],
    samplers:[{wrapS:10497,wrapT:10497,minFilter:9987,magFilter:9729}],
    textures:[{source:0,sampler:0},{source:1,sampler:0}],
  }));
  const data = new Uint8Array(28+align(json.length)+size);
  const words = new DataView(data.buffer);
  const bin=20+align(json.length);
  words.setUint32(0,0x46546c67,true);
  words.setUint32(4,2,true);
  words.setUint32(8,data.length,true);
  words.setUint32(12,align(json.length),true);
  words.setUint32(16,0x4e4f534a,true);
  data.fill(0x20,20,bin);
  data.set(json,20);
  words.setUint32(bin,size,true);
  words.setUint32(bin+4,0x004e4942,true);
  for (const {bytes,offset} of segments) data.set(bytes,bin+8+offset);
  return data;
}

export async function createView(container, fields) {
  const [F, grain, surfaceNormals] = await Promise.all([
    filamentRuntime(),
    texture("concrete-grain.png"),
    texture("concrete-normal.png"),
  ]);
  async function texture(name) {
    const response = await fetch(new URL("./vendor/" + name,import.meta.url));
    if (!response.ok) throw new Error("Concrete texture unavailable: " + name);
    return new Uint8Array(await response.arrayBuffer());
  }
  const canvas = document.createElement("canvas");
  container.append(canvas);
  const engine=F.Engine.create(canvas);
  if (!engine) throw new Error("Filament requires WebGL2");
  const scene=engine.createScene();
  const loader=engine.createAssetLoader();
  const camera=engine.createCamera(F.EntityManager.get().create());
  camera.lookAt(wallStudio.eye(), [0, wallStudio.targetHeight, 0], [0,1,0]);
  camera.setExposure(14,1/100,100);
  const display=engine.createView();
  display.setCamera(camera);
  display.setScene(scene);
  display.setAntiAliasing(F.View$AntiAliasing.FXAA);
  const swap=engine.createSwapChain();
  const renderer=engine.createRenderer();
  renderer.setClearOptions({clear:true,clearColor:[1,1,1,1]});

  function lamp(dir,intensity,color,shadow=false) {
    const entity=F.EntityManager.get().create();
    const light = F.LightManager.Builder(shadow ? F.LightManager$Type.SUN : F.LightManager$Type.DIRECTIONAL)
      .direction(dir).intensity(intensity).color(color).castShadows(shadow);
    if (shadow) {
      light.sunAngularRadius(3.0);
    }
    light.build(engine,entity);
    scene.addEntity(entity);
  }
  const skyFill = F.IndirectLight.Builder()
    .irradianceSh(1, [.67,.78,.91])
    .intensity(13000)
    .build(engine);
  scene.setIndirectLight(skyFill);
  lamp([.39,-.79,-.48],72000,[1,.96,.92],true);
  lamp([-.61,-.48,-.40],16500,[.74,.88,1]);
  lamp([.05,-.45,.89],16000,[.83,.95,1]);
  display.setAmbientOcclusionOptions({enabled:true,radius:.24,intensity:.83,power:1.15});

  const asset = loader.createAsset(modelBuffer(fields, grain, surfaceNormals));
  if (!asset) throw new Error("Filament could not create the Wall mesh");
  await new Promise(resolve => asset.loadResources(resolve, null, null, 12));
  const renderable = engine.getRenderableManager();
  const components = asset.getRenderableEntities().map(entity => {
    const component = renderable.getInstance(entity);
    renderable.setCastShadows(component, true);
    renderable.setReceiveShadows(component, true);
    scene.addEntity(entity);
    return component;
  });
  asset.releaseSourceData();
  let scheduled=false;
  function render(beforeDraw) {
    const [width,height]=sceneSize(container);
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width;
      canvas.height=height;
    }
    const vertical=wallStudio.viewSpan(width/height)/2;
    const horizontal=vertical*width/height;
    camera.setProjection(F.Camera$Projection.ORTHO,-horizontal,horizontal,-vertical,vertical,.1,48);
    display.setViewport([0,0,width,height]);
    const ready = renderer.beginFrame(swap);
    if (ready) {
      try {
        beforeDraw?.();
        renderer.renderView(display);
      } finally {
        renderer.endFrame();
      }
    }
    engine.execute();
    return ready;
  }
  new ResizeObserver(() => {
    if (scheduled) return;
    scheduled=true;
    requestAnimationFrame(() => {
      scheduled=false;
      render();
    });
  }).observe(container);
  return {
    async update(wall, valid) {
      const weights = axes.map(name => (wall[name]-fields[name].initial)/(fields[name].max-fields[name].initial));
      const apply = () => {
        for (const component of components) renderable.setMorphWeights(component, weights);
      };
      while (valid() && !render(apply)) await new Promise(requestAnimationFrame);
    },
  };
}
