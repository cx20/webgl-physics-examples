import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];

const dataSet = [
    { imageFile: '../../../../assets/textures/Basketball.jpg', scale: 1.0 },
    { imageFile: '../../../../assets/textures/BeachBall.jpg',  scale: 0.9 },
    { imageFile: '../../../../assets/textures/Football.jpg',   scale: 1.0 },
    { imageFile: '../../../../assets/textures/Softball.jpg',   scale: 0.3 },
    { imageFile: '../../../../assets/textures/TennisBall.jpg', scale: 0.3 },
];

let HK, worldId, engine;
const entities = [];
const bodyIds = [];
const ballScales = [];

let showWireframe = true;
const debugEntities = [];      // all collider wireframes (W toggles visibility)
const ballDebugEntities = [];  // per-ball wireframes, parallel to bodyIds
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
  // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
  // ball friction 0.4 / restitution 0.8 and mass 1, combined like Babylon's HavokPlugin (friction
  // MINIMUM, restitution MAXIMUM).
  HK.HP_Shape_SetMaterial(sRes[1], [0.4, 0.4, 0.6, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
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

  const sampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.ClampToEdge,
    wrapT: Rn.TextureParameter.ClampToEdge,
  });

  // Load ball textures
  const textures = await Promise.all(
    dataSet.map(d => Rn.Texture.loadFromUrl(engine, d.imageFile))
  );

  const grassTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');

  // Ground
  createStaticBody([40, 0.4, 40], [0, -1.5, 0]);
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
  groundMat.setTextureParameter('baseColorTexture', grassTex, sampler);
  groundMat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1])); // not metallic: PBR's default metallic 1 reflects no diffuse light
  const groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -1.5, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([40, 0.4, 40]);
  entities.push(groundEntity);
  createDebugBox([40, 0.4, 40], [0, -1.5, 0], DEBUG_COLOR_STATIC);

  // Walls (shared material): the reference boards are white, lit, emissive 0.5 and half transparent.
  const wallMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
  wallMat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([1, 1, 1, 0.5]));
  wallMat.setParameter('emissiveFactor', Rn.Vector3.fromCopyArray3([0.5, 0.5, 0.5]));
  wallMat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
  wallMat.alphaMode = Rn.AlphaMode.Blend;
  const wallDefs = [
    { size: [5, 5, 0.5], pos: [0, 1, -2.5] },
    { size: [5, 5, 0.5], pos: [0, 1,  2.5] },
    { size: [0.5, 5, 5], pos: [-2.5, 1, 0] },
    { size: [0.5, 5, 5], pos: [ 2.5, 1, 0] },
  ];
  for (const { size, pos } of wallDefs) {
    createStaticBody(size, pos);
    const wallEntity = Rn.MeshHelper.createCube(engine, { material: wallMat });
    wallEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray(pos);
    wallEntity.getTransform().localScale = Rn.Vector3.fromCopyArray(size);
    entities.push(wallEntity);
    createDebugBox(size, pos, DEBUG_COLOR_STATIC);
  }

  // Pre-build 5 type-specific physics shapes and sphere meshes
  const typeData = dataSet.map((d, idx) => {
    const diameter = 1.5 * d.scale;
    const radius = diameter * 0.5;
    const sRes = HK.HP_Shape_CreateSphere([0, 0, 0], radius);
    checkResult(sRes[0], 'HP_Shape_CreateSphere type ' + idx);
    HK.HP_Shape_SetMaterial(sRes[1], [0.4, 0.4, 0.8, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    HK.HP_Shape_SetDensity(sRes[1], 1 / (4 / 3 * Math.PI * radius ** 3));
    const smRes = HK.HP_Shape_BuildMassProperties(sRes[1]);
    checkResult(smRes[0], 'HP_Shape_BuildMassProperties type ' + idx);

    const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
    mat.setTextureParameter('baseColorTexture', textures[idx], sampler);
    mat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
    const helper = Rn.MeshHelper.createSphere(engine, {
      radius: 0.5,
      widthSegments: 20,
      heightSegments: 10,
      material: mat,
    });
    try { helper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity

    return { shapeId: sRes[1], massProps: smRes[1], mesh: helper.getMesh().mesh, scale: diameter };
  });

  // Shared ball collider wireframe (radius-0.5 base sphere reused by every ball, scaled per entity
  // by its type scale like the visual meshes).
  const ballWireHelper = makeLineEntity(sphereLinePoints(0.5), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
  try { ballWireHelper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
  const ballWireMesh = ballWireHelper.getMesh().mesh;

  // Balls
  for (let i = 0; i < 150; i++) {
    const x = -2.5 + Math.random() * 5;
    const y = 5 + Math.random() * 10 + i * 0.02;
    const z = -2.5 + Math.random() * 5;
    const typeIdx = Math.floor(Math.random() * dataSet.length);
    const td = typeData[typeIdx];

    const sbRes = HK.HP_Body_Create();
    checkResult(sbRes[0], 'HP_Body_Create ball');
    const bodyId = sbRes[1];
    HK.HP_Body_SetShape(bodyId, td.shapeId);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
    HK.HP_Body_SetMassProperties(bodyId, td.massProps);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, bodyId, false);
    bodyIds.push(bodyId);
    ballScales.push(td.scale);

    const entity = Rn.createMeshEntity(engine);
    entity.getMesh().setMesh(td.mesh);
    entity.getTransform().localScale = Rn.Vector3.fromCopyArray([td.scale, td.scale, td.scale]);
    entities.push(entity);

    const debugEntity = Rn.createMeshEntity(engine);
    debugEntity.getMesh().setMesh(ballWireMesh);
    debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([td.scale, td.scale, td.scale]);
    debugEntities.push(debugEntity);
    ballDebugEntities.push(debugEntity);
  }

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 2, 30]);
  const cameraComponent = cameraEntity.getCamera();
  // Give the direction as the vector to the target, not as a rotation of the entity: the camera
  // controller orbits the point at its end. By default that point is only 1 unit ahead.
  cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.01;
  cameraComponent.zFar = 300;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
  // down ((0.2, -1, 0.2), intensity 0.2) and the main one travelling down and away from the
  // camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame), z mirrored here. Rhodonite shades
  // in linear space, so no one factor matches Babylon's gamma-space lighting everywhere: 1.3 x
  // Babylon's intensities gives the reference's ground (0.77 x the grass). The lights shine along
  // their local -z: turned by x first, then y, -z becomes (-cos x sin y, sin x, -cos x cos y).
  const lights = [
    [0.2 * 1.3, [-Math.asin(1 / Math.hypot(0.2, 1, 0.2)), -Math.PI / 4, 0]], // along (0.2, -1, -0.2)
    [1.3, [-Math.asin(1 / Math.sqrt(3)), Math.PI / 4, 0]], // along (-0.5, -0.5, -0.5)
  ];
  for (const [intensity, euler] of lights) {
    const lightEntity = Rn.createLightEntity(engine);
    lightEntity.getLight().type = Rn.LightType.Directional;
    lightEntity.getLight().intensity = intensity;
    lightEntity.localEulerAngles = Rn.Vector3.fromCopyArray(euler);
  }

  // RenderPass
  const renderPass = new Rn.RenderPass(engine);
  renderPass.cameraComponent = cameraComponent;
  renderPass.toClearColorBuffer = true;
  renderPass.clearColor = Rn.Vector4.fromCopyArray4([0.2, 0.2, 0.3, 1]);
  renderPass.addEntities(entities);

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

  const expression = new Rn.Expression();
  expression.addRenderPasses([renderPass, debugRenderPass]);

  setWireframeVisible(showWireframe);

  // 1 ground + 4 walls = 5 static entities before ball entities
  const physicsEntityOffset = 5;

  const draw = function() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    for (let i = 0; i < bodyIds.length; i++) {
      const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
      const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
      const entity = entities[physicsEntityOffset + i];
      entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      const debugEntity = ballDebugEntities[i];
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      debugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      if (pos[1] < -10) {
        const nx = -2.5 + Math.random() * 5;
        const ny = 10 + Math.random() * 10;
        const nz = -2.5 + Math.random() * 5;
        HK.HP_Body_SetPosition(bodyIds[i], [nx, ny, nz]);
        HK.HP_Body_SetLinearVelocity(bodyIds[i], [0, 0, 0]);
        HK.HP_Body_SetAngularVelocity(bodyIds[i], [0, 0, 0]);
      }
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
