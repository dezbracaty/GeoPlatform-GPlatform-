import * as vtk from "./vendor/vtk-geometry.js";
import { wallMesh, materials, sceneSize, wallStudio } from "./wall-geometry.js";

export function createView(container) {
  const renderWindow = vtk.RenderWindow.newInstance();
  const renderer = vtk.Renderer.newInstance({ background: [1, 1, 1] });
  const view = vtk.OpenGLRenderWindow.newInstance();
  renderWindow.addRenderer(renderer);
  renderWindow.addView(view);
  view.setContainer(container);
  const camera = renderer.getActiveCamera();
  camera.setParallelProjection(true);
  camera.setPosition(...wallStudio.eye(-.72));
  camera.setFocalPoint(-.72, wallStudio.targetHeight, 0);
  camera.setViewUp(0,1,0);

  const actors = new Map();
  let pending = false;
  function draw() {
    const [width, height] = sceneSize(container);
    view.setSize(width, height);
    camera.setParallelScale(wallStudio.viewSpan(width/height) / 2);
    renderer.resetCameraClippingRange();
    renderWindow.render();
  }
  new ResizeObserver(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw();
    });
  }).observe(container);

  return {
    update(wall) {
      for (const part of wallMesh(wall, "section")) {
        let entry = actors.get(part.material);
        if (!entry) {
          const data = vtk.PolyData.newInstance();
          const mapper = vtk.Mapper.newInstance();
          mapper.setInputData(data);
          mapper.setScalarVisibility(false);
          const actor = vtk.Actor.newInstance();
          actor.setMapper(mapper);
          const property = actor.getProperty();
          property.setColor(...materials[part.material].color);
          const ground = ["sectionFloor", "sectionGrid", "shadow"].includes(part.material);
          property.setAmbient(ground ? 1 : .51);
          property.setDiffuse(ground ? 0 : .69);
          property.setSpecular(ground ? 0 : part.material === "glass" ? .36 : .065);
          property.setSpecularPower(part.material === "glass" ? 42 : 18);
          renderer.addActor(actor);
          const normals = vtk.DataArray.newInstance({name:"Normals", values:part.normal, numberOfComponents:3});
          data.getPointData().setNormals(normals);
          entry = { data, normals };
          actors.set(part.material, entry);
        }
        const data = entry.data;
        data.getPoints().setData(part.position,3);
        const n = part.position.length/9;
        // Only the clipped hatch strips can change the triangle count.
        if (data.getPolys().getData().length !== n*4) {
          const cells = new Uint32Array(n*4);
          for (let i=0; i<n; ++i) cells.set([3,i*3,i*3+1,i*3+2],i*4);
          data.getPolys().setData(cells);
        }
        entry.normals.setData(part.normal,3);
        data.modified();
      }
      draw();
    },
  };
}
