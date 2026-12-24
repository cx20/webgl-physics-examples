import Rn from 'rhodonite';

// Rhodonite (rendering) + Rapier (physics, raw world/rigid-body API). A Duck glTF drops onto a
// ground slab with a box collider; click to bounce it. Mirrors the Rhodonite + Havok glTF sample.

const DUCK_URL = 'https://rawcdn.githack.com/cx20/gltf-test/5465cc37/sampleModels/Duck/glTF/Duck.gltf';

// Half extents of the duck collider: the reference box is 1.5 x 1.5 x 1.0 around the unscaled model.
const cubeSizeX = 0.75;
const cubeSizeY = 0.75;
const cubeSizeZ = 0.5;

let RAPIER, world, engine;
let duckBody;
let groundEntity, wireEntity;
let expression;
let showWireframe = true;

const debugEntities = [];      // collider wireframes (W toggles visibility)
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

// Collider outlines are line primitives (the 12 edges of a box). They are drawn in a
// depth-tested pass, slightly larger than the collider, so that the visible mesh does not
// swallow them.
const DEBUG_OUTSET = 1.03;

function makeDebugMaterial(color) {
  const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false, isSkinning: false, isMorphing: false });
  try { mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4(color)); } catch (e) {}
  return mat;
}

// points: flat xyz array, two points per line segment.
function makeLineMesh(points, material) {
  const primitive = Rn.Primitive.createPrimitive(engine, {
    attributes: [new Float32Array(points)],
    attributeSemantics: [Rn.VertexAttribute.Position.XYZ],
    indices: Uint32Array.from({ length: points.length / 3 }, (_, i) => i),
    primitiveMode: Rn.PrimitiveMode.Lines,
    material,
  });
  const mesh = new Rn.Mesh(engine);
  mesh.addPrimitive(primitive);
  return mesh;
}

function makeLineEntity(points, material) {
  const entity = Rn.createMeshEntity(engine);
  entity.getMesh().setMesh(makeLineMesh(points, material));
  return entity;
}

// The 12 edges of a box of full size w x h x d, centred on the origin.
function boxLinePoints(w = 1, h = 1, d = 1) {
  const points = [];
  for (let i = 0; i < 8; i++) {
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      for (const k of [i, i | bit]) {
        points.push((k & 1 ? 0.5 : -0.5) * w, (k & 2 ? 0.5 : -0.5) * h, (k & 4 ? 0.5 : -0.5) * d);
      }
    }
  }
  return points;
}

function createDebugBox(size, pos, color) {
  const entity = makeLineEntity(boxLinePoints(), makeDebugMaterial(color));
  entity.getTransform().localScale = Rn.Vector3.fromCopyArray([size[0], size[1], size[2]]);
  entity.getTransform().localPosition = Rn.Vector3.fromCopyArray(pos);
  debugEntities.push(entity);
  return entity;
}

function rotateVec3ByQuat(v, q) {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + qy * tz - qz * ty,
    vy + qw * ty + qz * tx - qx * tz,
    vz + qw * tz + qx * ty - qy * tx,
  ];
}

function initPhysics() {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

  // Ground (static). Rapier cuboid takes half-extents; the Havok box size [20, 0.2, 20] is full.
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10), groundBody);

  // Duck body: box collider (half-extents = cubeSize*), spinning as it falls.
  duckBody = world.createRigidBody(
    // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the reference.
    RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 10, 0)
      .setRotation({ x: 0.0695, y: -0.0061, z: 0.0869, w: 0.9938 })
      .setAngvel({ x: 0, y: 0, z: 4.5 })
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(cubeSizeX, cubeSizeY, cubeSizeZ).setDensity(1), duckBody);
}

const load = async function() {
  const canvas = document.getElementById('world');
  engine = await Rn.Engine.init({
    backend: Rn.RenderBackend.WebGL2,
    canvas,
  });

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }

  // Rhodonite v0.19.9 added a Rapier physics backend. This sample drives Rapier directly
  // (raw world / rigid-body API), mirroring how the Havok version used the Havok low-level API.
  RAPIER = (await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs')).default;
  await RAPIER.init();

  initPhysics();

  // Ground plane (visual)
  // Unlit: the reference ground renders as a uniform grey of 180 (white under a hemispheric light of 0.7).
  // The factor is linear and Rhodonite gamma-encodes the output: 0.4647 = (180 / 255)^2.2.
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false });
  groundMat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([0.4647, 0.4647, 0.4647, 1]));
  groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -0.1, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([20, 0.2, 20]);

  // Collider wireframes: ground box (static, green) + duck box (dynamic, orange, follows the body).
  createDebugBox([20, 0.2, 20], [0, -0.1, 0], DEBUG_COLOR_STATIC);
  wireEntity = createDebugBox([cubeSizeX * 2, cubeSizeY * 2, cubeSizeZ * 2], [0, 10, 0], DEBUG_COLOR_DYNAMIC);

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 14, 15.59]);
  // Reference view: radius 18 around (0, 5, 0), 60 deg from the vertical.
  const cameraComponent = cameraEntity.getCamera();
  // Give the direction as the vector to the target, not as a rotation of the entity: the camera
  // controller orbits the point at its end. By default that point is only 1 unit ahead.
  cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 5, 0]), cameraEntity.localPosition);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 1;
  cameraComponent.zFar = 10000;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // Light
  const lightEntity = Rn.createLightEntity(engine);
  const lightComponent = lightEntity.getLight();
  lightComponent.type = Rn.LightType.Directional;
  lightComponent.intensity = 2;
  lightEntity.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.PI / 4, -Math.PI / 4, 0]);

  // Base render pass (ground + wire box)
  const renderPass = new Rn.RenderPass(engine);
  renderPass.cameraComponent = cameraComponent;
  renderPass.toClearColorBuffer = true;
  renderPass.clearColor = Rn.Vector4.fromCopyArray4([0.2, 0.2, 0.3, 1]);
  renderPass.addEntities([groundEntity]);

  expression = new Rn.Expression();
  expression.addRenderPasses([renderPass]);

  // Load Duck glTF
  const gltfExpression = await Rn.GltfImporter.importFromUrl(engine, DUCK_URL, {
    defaultMaterialHelperArgumentArray: [{ makeOutputSrgb: false }],
  });

  // Scale duck and adjust position offset
  const duckRenderPassObj = gltfExpression.renderPasses[0];
  duckRenderPassObj.cameraComponent = cameraComponent;
  duckRenderPassObj.toClearColorBuffer = false;

  // Scale duck entities
  duckRenderPassObj.entities.forEach(entity => {
    const sg = entity.getSceneGraph ? entity.getSceneGraph() : null;
    if (sg && !sg.parent) {
      entity.getTransform().localScale = Rn.Vector3.fromCopyArray([1, 1, 1]);
    }
  });

  expression.addRenderPasses([duckRenderPassObj]);

  // Collider wireframes are drawn in a second pass that keeps the scene's depth buffer and
  // tests against it, so a body hides the wireframes behind it.
  const debugRenderPass = new Rn.RenderPass(engine);
  debugRenderPass.cameraComponent = cameraComponent;
  debugRenderPass.toClearColorBuffer = false;
  debugRenderPass.toClearDepthBuffer = false;
  debugRenderPass.isDepthTest = true;
  // Draw each wireframe slightly larger than its collider: at the exact size the visual mesh
  // would swallow the depth-tested lines.
  for (const wire of debugEntities) {
    const s = wire.getTransform().localScale;
    wire.getTransform().localScale = Rn.Vector3.fromCopyArray([s.x * DEBUG_OUTSET, s.y * DEBUG_OUTSET, s.z * DEBUG_OUTSET]);
  }
  debugRenderPass.addEntities(debugEntities);
  expression.addRenderPasses([debugRenderPass]);

  setWireframeVisible(showWireframe);

  document.addEventListener('click', () => {
    if (duckBody) {
      duckBody.setLinvel({ x: 0, y: 5, z: 0 }, true);
    }
  });

  setInterval(() => {
    world.step();
    const p = duckBody.translation();
    const o = duckBody.rotation();
    const pos = [p.x, p.y, p.z];
    const ori = [o.x, o.y, o.z, o.w];

    wireEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
    wireEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

    duckRenderPassObj.entities.forEach(entity => {
      const sg = entity.getSceneGraph ? entity.getSceneGraph() : null;
      if (sg && !sg.parent) {
        const [ox, oy, oz] = rotateVec3ByQuat([0, -cubeSizeY, 0], ori);
        entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0] + ox, pos[1] + oy, pos[2] + oz]);
        entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);
      }
    });
  }, 1000 / 60);

  const draw = function() {
    engine.process([expression]);
    requestAnimationFrame(draw);
  };
  draw();
};


function setWireframeVisible(visible) {
  showWireframe = visible;
  for (const entity of debugEntities) {
    try { entity.getSceneGraph().isVisible = visible; } catch (e) {}
  }
  const hint = document.getElementById('hint');
  if (hint) {
    hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
  }
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) {
    return;
  }
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

document.body.onload = load;
