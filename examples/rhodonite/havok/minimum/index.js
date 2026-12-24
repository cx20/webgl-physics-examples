import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];

let HK, worldId;
let engine;
let entityGround, entityCube;
let groundBodyId, cubeBodyId;

let showWireframe = true;
const debugEntities = [];     // collider wireframes (W toggles visibility)
let cubeDebugEntity = null;   // dynamic cube wireframe (follows the body)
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

function initPhysics() {
  const worldRes = HK.HP_World_Create();
  worldId = worldRes[1];
  HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
  HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

  // Ground (static)
  const gsRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [20, 0.1, 20]);
  // Materials as in the reference, with the combine modes of Babylon's HavokPlugin.
  HK.HP_Shape_SetMaterial(gsRes[1], [0.1, 0.1, 0.1, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const gbRes = HK.HP_Body_Create();
  groundBodyId = gbRes[1];
  HK.HP_Body_SetShape(groundBodyId, gsRes[1]);
  HK.HP_Body_SetMotionType(groundBodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(groundBodyId, [0, -2, 0]);
  HK.HP_Body_SetOrientation(groundBodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, groundBodyId, false);

  // Cube (dynamic)
  const csRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [5, 5, 5]);
  HK.HP_Shape_SetMaterial(csRes[1], [0.2, 0.2, 0.5, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  HK.HP_Shape_SetDensity(csRes[1], 1 / 125); // mass 1
  const cbRes = HK.HP_Body_Create();
  cubeBodyId = cbRes[1];
  HK.HP_Body_SetShape(cubeBodyId, csRes[1]);
  HK.HP_Body_SetMotionType(cubeBodyId, HK.MotionType.DYNAMIC);
  const mRes = HK.HP_Shape_BuildMassProperties(csRes[1]);
  HK.HP_Body_SetMassProperties(cubeBodyId, mRes[1]);
  HK.HP_Body_SetPosition(cubeBodyId, [0, 10, 0]);
  // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
  // this right-handed frame, the angle about x is negative.
  HK.HP_Body_SetOrientation(cubeBodyId, [-0.0868241, 0.0075961, 0.0868241, 0.9924039]);
  HK.HP_World_AddBody(worldId, cubeBodyId, false);
}

// Rn.MeshHelper.createCube maps the picture with v = 0 at its top row: the frog stands upside down
// on the side faces, and on the top face its top edge points away from the camera. Set the UVs of
// the two faces that are seen so that the frog stands upright on the cube (front face, vertices
// 8-11) and lies head to the left on the ground (top face, vertices 0-3), as in the Babylon.js
// reference. Call it before the first frame, while the vertex data has not been uploaded yet.
function setFrogUVs(entity) {
  const primitive = entity.tryToGetMesh().mesh.primitives[0];
  const uv = primitive.getAttribute(Rn.VertexAttribute.Texcoord0.XY).getTypedArray();
  uv.set([1, 0, 1, 1, 0, 1, 0, 0], 0);  // top face
  uv.set([0, 1, 1, 1, 1, 0, 0, 0], 16); // front face
}

const load = async function() {
  HK = await HavokPhysics();

  const canvas = document.getElementById('world');

  engine = await Rn.Engine.init({
    backend: Rn.RenderBackend.WebGL2,
    canvas: canvas,
  });

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }

  const texture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/frog.jpg');

  const sampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.ClampToEdge,
    wrapT: Rn.TextureParameter.ClampToEdge,
  });

  const material = Rn.MaterialHelper.createClassicUberMaterial(engine);
  material.setTextureParameter('diffuseColorTexture', texture, sampler);

  // Ground
  entityGround = Rn.MeshHelper.createCube(engine, { material });
  setFrogUVs(entityGround);
  entityGround.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -2, 0]);
  entityGround.getTransform().localScale = Rn.Vector3.fromCopyArray([20, 0.1, 20]);

  // Cube
  entityCube = Rn.MeshHelper.createCube(engine, { material });
  setFrogUVs(entityCube);
  entityCube.getTransform().localScale = Rn.Vector3.fromCopyArray([5, 5, 5]);

  initPhysics();

  // Collider wireframes (green = static ground, orange = dynamic cube)
  createDebugBox([20, 0.1, 20], [0, -2, 0], DEBUG_COLOR_STATIC);
  cubeDebugEntity = createDebugBox([5, 5, 5], [0, 10, 0], DEBUG_COLOR_DYNAMIC);

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  // Fixed reference view: eye (0, 2, 20) looking at the origin.
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 2, 20]);
  const cameraComponent = cameraEntity.getCamera();
  // Give the direction as the vector to the target, not as a rotation of the entity: the camera
  // controller orbits the point at its end. By default that point is only 1 unit ahead.
  cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 500;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // RenderPass
  const renderPass = new Rn.RenderPass(engine);
  renderPass.cameraComponent = cameraComponent;
  renderPass.toClearColorBuffer = true;
  renderPass.clearColor = Rn.Vector4.fromCopyArray4([1, 1, 1, 1]);
  renderPass.addEntities([entityGround, entityCube]);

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

  // Expression
  const expression = new Rn.Expression();
  expression.addRenderPasses([renderPass, debugRenderPass]);

  setWireframeVisible(showWireframe);

  const draw = function() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    const [, pos] = HK.HP_Body_GetPosition(cubeBodyId);
    const [, ori] = HK.HP_Body_GetOrientation(cubeBodyId);

    entityCube.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
    entityCube.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

    if (cubeDebugEntity) {
      cubeDebugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      cubeDebugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);
    }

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
  if (event.repeat) return;
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

document.body.onload = load;
