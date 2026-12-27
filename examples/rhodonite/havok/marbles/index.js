import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const GLTF_URL = 'https://cx20.github.io/gltf-test/tutorialModels/IridescenceMetallicSpheres/glTF/IridescenceMetallicSpheres.gltf';
const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];

let HK, worldId, engine;
const entities = [];
const bodyIds = [];

let showWireframe = true;
const debugEntities = [];        // all collider wireframes (W toggles visibility)
const marbleDebugEntities = [];  // per-marble wireframes, parallel to bodyIds
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

// Collider outlines are line primitives: the 12 edges of a box, three rings for a sphere. They
// are drawn in a depth-tested pass, slightly larger than the collider, so that the visible mesh
// does not swallow them.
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

// Three great circles of a sphere.
function sphereLinePoints(radius, segments = 24) {
  const points = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < segments; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2, c = Math.cos(t) * radius, s = Math.sin(t) * radius;
        if (axis === 0) points.push(0, c, s);
        else if (axis === 1) points.push(c, 0, s);
        else points.push(c, s, 0);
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

function enumToNumber(value) {
  if (typeof value === 'number' || typeof value === 'bigint') return Number(value);
  if (!value || typeof value !== 'object') return NaN;
  if (typeof value.value === 'number' || typeof value.value === 'bigint') return Number(value.value);
  if (typeof value.m_value === 'number' || typeof value.m_value === 'bigint') return Number(value.m_value);
  return NaN;
}

function checkResult(result, label) {
  if (result === HK.Result.RESULT_OK) return;
  const rc = enumToNumber(result);
  const ok = enumToNumber(HK.Result.RESULT_OK);
  if (!Number.isNaN(rc) && !Number.isNaN(ok) && rc === ok) return;
  console.warn('[Havok] ' + label + ' returned:', result);
}

function createStaticBody(size, pos) {
  const sRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
  checkResult(sRes[0], 'HP_Shape_CreateBox static');
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
}

// Environment background: an inside-out sphere textured with the papermill cube map, drawn in its
// own pass before the scene (same idiom as the Rhodonite marbles samples).
async function createSkyRenderPass(cameraComponent) {
  const environmentCubeTexture = new Rn.CubeTexture(engine);
  await environmentCubeTexture.loadTextureImages({
    baseUrl: 'https://cx20.github.io/gltf-test/textures/papermill_hdr/environment/environment',
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.LDR_SRGB,
    mipmapLevelNumber: 1,
  });
  const material = Rn.MaterialHelper.createEnvConstantMaterial(engine);
  const sampler = new Rn.Sampler(engine, {
    wrapS: Rn.TextureParameter.ClampToEdge,
    wrapT: Rn.TextureParameter.ClampToEdge,
    minFilter: Rn.TextureParameter.Linear,
    magFilter: Rn.TextureParameter.Linear,
  });
  material.setTextureParameter('colorEnvTexture', environmentCubeTexture, sampler);
  material.setParameter('envHdriFormat', Rn.HdriFormat.LDR_SRGB.index);
  material.setParameter('makeOutputSrgb', 0);

  const primitive = new Rn.Sphere(engine);
  primitive.generate({ radius: 1, widthSegments: 40, heightSegments: 40, material });
  const mesh = new Rn.Mesh(engine);
  mesh.addPrimitive(primitive);
  const entity = Rn.createMeshEntity(engine);
  entity.getTransform().localScale = Rn.Vector3.fromCopyArray([-400, 400, 400]);
  entity.getMesh().setMesh(mesh);

  const pass = new Rn.RenderPass(engine);
  pass.cameraComponent = cameraComponent;
  pass.toClearColorBuffer = true;
  pass.clearColor = Rn.Vector4.fromCopyArray4([0.12, 0.12, 0.14, 1.0]);
  pass.addEntities([entity]);
  return pass;
}

const load = async function() {
  HK = await HavokPhysics();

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

  const worldRes = HK.HP_World_Create();
  checkResult(worldRes[0], 'HP_World_Create');
  worldId = worldRes[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');

  // Ground
  createStaticBody([40, 0.4, 40], [0, -1.5, 0]);
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
  const grassTexture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');
  const grassSampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.Repeat,
    wrapT: Rn.TextureParameter.Repeat,
  });
  groundMat.setTextureParameter('baseColorTexture', grassTexture, grassSampler);
  const groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -1.5, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([40, 0.4, 40]);
  entities.push(groundEntity);
  createDebugBox([40, 0.4, 40], [0, -1.5, 0], DEBUG_COLOR_STATIC);


  // Camera
  // Reference view: 30 units from the origin, 60 deg from the vertical, looking down -x.
  const camEye = [25.98, 15, 0];
  const camTarget = [0, 0, 0];
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray(camEye);
  const cameraComponent = cameraEntity.getCamera();
  // The camera controller orbits the end point of `direction`, and a vertical drag turns about the
  // entity's own X axis. So turn the entity about Y to face the target, and give the direction as the
  // vector to the target in the entity's space; otherwise a camera off the Z axis tilts the wrong way.
  const [dx, dy, dz] = camTarget.map((v, i) => v - camEye[i]);
  cameraEntity.localEulerAngles = Rn.Vector3.fromCopyArray([0, Math.atan2(-dx, -dz), 0]);
  cameraComponent.direction = Rn.Vector3.fromCopyArray([0, dy, -Math.hypot(dx, dz)]);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.01;
  cameraComponent.zFar = 1000;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // Lights
  const lightEntity1 = Rn.createLightEntity(engine);
  const lc1 = lightEntity1.getLight();
  lc1.type = Rn.LightType.Directional;
  lc1.intensity = 3;
  lightEntity1.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.PI / 4, Math.PI / 6, 0]);
  const lightEntity2 = Rn.createLightEntity(engine);
  const lc2 = lightEntity2.getLight();
  lc2.type = Rn.LightType.Directional;
  lc2.intensity = 1;
  lightEntity2.localEulerAngles = Rn.Vector3.fromCopyArray([Math.PI / 4, -Math.PI / 4, 0]);

  // RenderPass for static geometry
  const renderPass = new Rn.RenderPass(engine);
  renderPass.cameraComponent = cameraComponent;
  renderPass.toClearColorBuffer = false;
  renderPass.addEntities(entities);

  const expression = new Rn.Expression();
  const skyRenderPass = await createSkyRenderPass(cameraComponent);
  expression.addRenderPasses([skyRenderPass, renderPass]);

  // Load gltf
  const gltfExpression = await Rn.GltfImporter.importFromUrl(engine, GLTF_URL, {
    defaultMaterialHelperArgumentArray: [{ makeOutputSrgb: false }],
  });

  const gltfRenderPass = gltfExpression.renderPasses[0];
  gltfRenderPass.cameraComponent = cameraComponent;
  gltfRenderPass.toClearColorBuffer = false;

  // Image-based lighting for the metallic marbles (they render black without an environment).
  const diffuseCubeTexture = new Rn.CubeTexture(engine);
  await diffuseCubeTexture.loadTextureImages({
    baseUrl: 'https://cx20.github.io/gltf-test/textures/papermill_hdr/diffuse/diffuse',
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.RGBE_PNG,
    mipmapLevelNumber: 1,
  });
  const specularCubeTexture = new Rn.CubeTexture(engine);
  await specularCubeTexture.loadTextureImages({
    baseUrl: 'https://cx20.github.io/gltf-test/textures/papermill_hdr/specular/specular',
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.RGBE_PNG,
    mipmapLevelNumber: 10,
  });
  for (const entity of gltfRenderPass.entities) {
    const meshRenderer = entity.tryToGetMeshRenderer ? entity.tryToGetMeshRenderer() : null;
    if (meshRenderer) await meshRenderer.setIBLCubeMap(diffuseCubeTexture, specularCubeTexture);
  }

  const sphereEntities = [];
  // The glTF marble geometry is a radius-1 sphere (POSITION min/max = +/-1, no node scale),
  // so the collider must use radius 1 to match the visible mesh.
  const physicsRadius = 1.0;

  // Shared marble collider wireframe (one sphere mesh reused by every marble, instanced so the
  // debug pass doesn't add hundreds of extra unique meshes).
  const marbleWireHelper = makeLineEntity(sphereLinePoints(physicsRadius), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
  try { marbleWireHelper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
  const marbleWireMesh = marbleWireHelper.getMesh().mesh;

  gltfRenderPass.entities.forEach(entity => {
    const name = entity.uniqueName || '';
    if (name.includes('Plane')) {
      const sg = entity.getSceneGraph ? entity.getSceneGraph() : null;
      if (sg) sg.isVisible = false;
    } else if (name.includes('Sphere')) {
      // Start on the model's own 7 x 7 x 7 grid, jittered in x/z like the reference.
      const gridPos = entity.getTransform().localPosition;
      const dropX = gridPos.x + Math.random();
      const dropY = gridPos.y;
      const dropZ = gridPos.z + Math.random();

      entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([dropX, dropY, dropZ]);

      const ssRes = HK.HP_Shape_CreateSphere([0, 0, 0], physicsRadius);
      checkResult(ssRes[0], 'HP_Shape_CreateSphere marble');
      const smRes = HK.HP_Shape_BuildMassProperties(ssRes[1]);
      checkResult(smRes[0], 'HP_Shape_BuildMassProperties marble');
      const sbRes = HK.HP_Body_Create();
      checkResult(sbRes[0], 'HP_Body_Create marble');
      const bodyId = sbRes[1];
      HK.HP_Body_SetShape(bodyId, ssRes[1]);
      HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
      HK.HP_Body_SetMassProperties(bodyId, smRes[1]);
      HK.HP_Body_SetPosition(bodyId, [dropX, dropY, dropZ]);
      HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
      HK.HP_World_AddBody(worldId, bodyId, false);

      bodyIds.push(bodyId);
      sphereEntities.push(entity);

      const debugEntity = Rn.createMeshEntity(engine);
      debugEntity.getMesh().setMesh(marbleWireMesh);
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([dropX, dropY, dropZ]);
      debugEntities.push(debugEntity);
      marbleDebugEntities.push(debugEntity);
    }
  });

  expression.addRenderPasses([gltfRenderPass]);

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

  setInterval(() => {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (let i = 0; i < bodyIds.length; i++) {
      const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
      const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
      sphereEntities[i].getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      sphereEntities[i].getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      const debugEntity = marbleDebugEntities[i];
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      debugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      if (pos[1] < -10) {
        const x = (Math.random() - 0.5) * 10;
        const y = 20 + Math.random() * 20;
        const z = (Math.random() - 0.5) * 10;
        HK.HP_Body_SetPosition(bodyIds[i], [x, y, z]);
        HK.HP_Body_SetLinearVelocity(bodyIds[i], [0, 0, 0]);
        HK.HP_Body_SetAngularVelocity(bodyIds[i], [0, 0, 0]);
      }
    }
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
  if (event.repeat) return;
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

document.body.onload = load;
