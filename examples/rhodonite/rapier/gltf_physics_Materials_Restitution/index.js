import Rn from 'rhodonite';

// Rhodonite (rendering) + Rapier (physics, raw world/rigid-body API). Loads a glTF that uses the
// KHR_physics_rigid_bodies / KHR_implicit_shapes extensions with physics materials (restitution).
// Mirrors the Rhodonite + Havok Materials Restitution sample, with the physics engine swapped to Rapier.

const MODEL_URL = 'https://raw.githubusercontent.com/eoineoineoin/glTF_Physics/9dc61cb3474ff9a51f58d3592f79d5c9e572056a/samples/Materials_Restitution/Materials_Restitution.glb';
const FIXED_TIMESTEP = 1 / 60;
const RESET_Y_THRESHOLD = -20;
const LABEL = 'Restitution';

let RAPIER, world, engine;
let showWireframe = true;

const dynamicNodes = [];   // { entity, debugEntity, body, initialPosition, initialRotation }
const debugEntities = [];

// Fetch the GLB JSON chunk to read the KHR_physics_rigid_bodies / KHR_implicit_shapes extensions.
async function fetchGltfJsonFromGlb(url) {
  const response = await fetch(url);
  const data = await response.arrayBuffer();
  const header = new Uint32Array(data, 0, 3);
  if (header[0] !== 0x46546c67) throw new Error('Invalid GLB header.');
  let offset = 12;
  const decoder = new TextDecoder();
  while (offset < data.byteLength) {
    const view = new DataView(data, offset, 8);
    const chunkLength = view.getUint32(0, true);
    const chunkType = view.getUint32(4, true);
    if (chunkType === 0x4e4f534a) {
      const chunkData = data.slice(offset + 8, offset + 8 + chunkLength);
      return JSON.parse(decoder.decode(chunkData).replace(/\0+$/, ''));
    }
    offset += 8 + chunkLength;
  }
  throw new Error('GLB JSON chunk is missing.');
}

function initPhysics() {
  world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = FIXED_TIMESTEP;
}

// Build a Rapier collider descriptor for box / sphere implicit shapes, plus the { size, shapeType }
// metadata for the wireframe gizmo.
function createImplicitShape(shapeDef, scale) {
  const sx = Math.abs(scale[0]);
  const sy = Math.abs(scale[1]);
  const sz = Math.abs(scale[2]);

  if (shapeDef.type === 'box' && shapeDef.box) {
    const s = shapeDef.box.size || [1, 1, 1];
    const size = [Math.abs(s[0] * sx), Math.abs(s[1] * sy), Math.abs(s[2] * sz)];
    const colliderDesc = RAPIER.ColliderDesc.cuboid(
      Math.max(size[0] * 0.5, 0.0001), Math.max(size[1] * 0.5, 0.0001), Math.max(size[2] * 0.5, 0.0001)
    );
    return { colliderDesc, size, shapeType: 'box' };
  }

  if (shapeDef.type === 'sphere' && shapeDef.sphere) {
    const baseR = shapeDef.sphere.radius !== undefined ? shapeDef.sphere.radius : 0.5;
    const r = Math.max(Math.abs(baseR * Math.max(sx, sy, sz)), 0.0001);
    return { colliderDesc: RAPIER.ColliderDesc.ball(r), size: [r * 2, r * 2, r * 2], shapeType: 'sphere' };
  }

  return null;
}

// Apply the glTF physics material to the collider descriptor. Use the Max restitution combine rule
// (so a bouncy body wins against a non-bouncy floor), matching the three.js + Rapier sample.
function applyMaterial(colliderDesc, matDef) {
  const df = matDef?.dynamicFriction !== undefined ? matDef.dynamicFriction : 0.5;
  const r = matDef?.restitution !== undefined ? matDef.restitution : 0.0;
  colliderDesc.setFriction(df);
  colliderDesc.setRestitution(r);
  // Havok combines both friction and restitution with MAXIMUM, so an object's own material wins
  // against a low-friction / non-bouncy floor. Match that so the demo reads the same.
  try { colliderDesc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max); } catch (e) {}
  try { colliderDesc.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max); } catch (e) {}
}

function createBody(colliderDesc, isDynamic, position, rotation) {
  const bodyDesc = (isDynamic ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.fixed())
    .setTranslation(position[0], position[1], position[2])
    .setRotation({ x: rotation[0], y: rotation[1], z: rotation[2], w: rotation[3] });
  const body = world.createRigidBody(bodyDesc);
  world.createCollider(colliderDesc, body);
  return body;
}

// Collider outlines are line primitives: the 12 edges of a box, three rings for a sphere. They
// are drawn in a depth-tested pass, slightly larger than the collider, so that the visible mesh
// does not swallow them.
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

const DEBUG_SCALE = 1.03;
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

function createDebugEntity(shapeResult, color) {
  const mat = makeDebugMaterial(color);
  let entity;
  if (shapeResult.shapeType === 'sphere') {
    const r = Math.max(shapeResult.size[0] * 0.5, 0.01) * DEBUG_SCALE;
    entity = makeLineEntity(sphereLinePoints(r), mat);
  } else {
    entity = makeLineEntity(boxLinePoints(), mat);
    entity.getTransform().localScale = Rn.Vector3.fromCopyArray([
      Math.max(shapeResult.size[0], 0.02) * DEBUG_SCALE,
      Math.max(shapeResult.size[1], 0.02) * DEBUG_SCALE,
      Math.max(shapeResult.size[2], 0.02) * DEBUG_SCALE
    ]);
  }
  debugEntities.push(entity);
  return entity;
}

// Rhodonite shades both sides of a double-sided material with the vertex normal as it is; it does
// not turn the normal around on a back face. A mesh modelled inside out (the floor of this model:
// its triangles and normals face into the box) is therefore black from outside. Turn the normals
// of such a mesh around. A negative signed volume tells that the triangles face inwards.
// Call it before the first frame, while the vertex data has not been uploaded yet.
function fixInsideOutNormals(entities) {
  for (const entity of entities) {
    const meshComponent = entity.tryToGetMesh();
    const mesh = meshComponent && meshComponent.mesh;
    if (!mesh) continue;
    for (const primitive of mesh.primitives) {
      if (primitive.material.cullFace !== false) continue; // single-sided: the back faces are culled
      const positionAccessor = primitive.getAttribute(Rn.VertexAttribute.Position.XYZ);
      const normalAccessor = primitive.getAttribute(Rn.VertexAttribute.Normal.XYZ);
      if (!positionAccessor || !normalAccessor) continue;
      const p = positionAccessor.getTypedArray();
      const normals = normalAccessor.getTypedArray();
      const indices = primitive.indicesAccessor ? primitive.indicesAccessor.getTypedArray() : null;
      const count = indices ? indices.length : p.length / 3;
      let volume = 0;
      for (let t = 0; t + 2 < count; t += 3) {
        const a = (indices ? indices[t] : t) * 3, b = (indices ? indices[t + 1] : t + 1) * 3, c = (indices ? indices[t + 2] : t + 2) * 3;
        volume += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
          + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2])
          + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
      }
      if (volume < 0) {
        for (let i = 0; i < normals.length; i++) normals[i] = -normals[i];
      }
    }
  }
}

// Rhodonite's glTF importer also tries to bind the model's KHR_physics_rigid_bodies colliders to
// its own built-in Rapier backend, and warns that the backend is not initialised. This sample
// drives Rapier itself, so those warnings are noise: raise Rhodonite's log level to Error just
// for the import. (Remove the level change to see the importer's warnings again.)
async function importModel(engine, url, options) {
  const logger = Rn.Logger.default;
  const prevLogLevel = logger.logLevel;
  logger.logLevel = Rn.LogLevel.Error;
  try {
    return await Rn.GltfImporter.importFromUrl(engine, url, options);
  } finally {
    logger.logLevel = prevLogLevel;
  }
}

const load = async function () {
  // Rhodonite v0.19.9 added a Rapier physics backend. This sample drives Rapier directly
  // (raw world / rigid-body API), mirroring how the Havok version used the Havok low-level API.
  RAPIER = (await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs')).default;
  await RAPIER.init();

  const canvas = document.getElementById('world');
  engine = await Rn.Engine.init({ backend: Rn.RenderBackend.WebGL2, canvas });

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  initPhysics();

  const gltfJson = await fetchGltfJsonFromGlb(MODEL_URL);

  // Reference view: the camera authored in the model (yfov 0.4 rad). Drag to orbit it; no auto-rotation.
  const camEye = [-0.02, 2.53, 7.24];
  const camTarget = [-0.02, 0.39, 0.12];
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray(camEye);
  const cameraComponent = cameraEntity.getCamera();
  // The camera controller orbits the end point of `direction`, and a vertical drag turns about the
  // entity's own X axis. So turn the entity about Y to face the target, and give the direction as the
  // vector to the target in the entity's space; otherwise a camera on the -Z side tilts the wrong way.
  const [dx, dy, dz] = camTarget.map((v, i) => v - camEye[i]);
  cameraEntity.localEulerAngles = Rn.Vector3.fromCopyArray([0, Math.atan2(-dx, -dz), 0]);
  cameraComponent.direction = Rn.Vector3.fromCopyArray([0, dy, -Math.hypot(dx, dz)]);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 1000;
  cameraComponent.setFovyAndChangeFocalLength(22.92);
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

  // Load and render the glTF model first (clears color + depth).
  const gltfExpression = await importModel(engine, MODEL_URL, {
    defaultMaterialHelperArgumentArray: [{ makeOutputSrgb: false }],
  });
  const modelRenderPass = gltfExpression.renderPasses[0];
  modelRenderPass.cameraComponent = cameraComponent;
  modelRenderPass.toClearColorBuffer = true;
  modelRenderPass.clearColor = Rn.Vector4.fromCopyArray4([0.96, 0.97, 0.99, 1]);

  // Collider wireframes are drawn in a second pass that keeps the scene's depth buffer and
  // tests against it, so a body hides the wireframes behind it.
  const debugRenderPass = new Rn.RenderPass(engine);
  debugRenderPass.cameraComponent = cameraComponent;
  debugRenderPass.toClearColorBuffer = false;
  debugRenderPass.toClearDepthBuffer = false;
  debugRenderPass.isDepthTest = true;

  const expression = new Rn.Expression();
  expression.addRenderPasses([modelRenderPass, debugRenderPass]);

  fixInsideOutNormals(modelRenderPass.entities);

  // Map glTF node -> Rhodonite entity by unique name (Rhodonite appends a _(NN) suffix, so
  // register the suffix-stripped name as well).
  const nameToEntity = new Map();
  for (const entity of modelRenderPass.entities) {
    const nm = entity.uniqueName;
    if (nm && !nameToEntity.has(nm)) {
      nameToEntity.set(nm, entity);
      const stripped = nm.replace(/_\(\d+\)$/, '');
      if (stripped && !nameToEntity.has(stripped)) nameToEntity.set(stripped, entity);
    }
  }

  const shapeDefs = gltfJson.extensions?.KHR_implicit_shapes?.shapes || [];
  const materialDefs = gltfJson.extensions?.KHR_physics_rigid_bodies?.physicsMaterials || [];
  const sceneNodeIndices = (gltfJson.scenes?.[gltfJson.scene || 0]?.nodes) || [];

  for (const nodeIndex of sceneNodeIndices) {
    const nodeDef = gltfJson.nodes[nodeIndex];
    const physicsExt = nodeDef?.extensions?.KHR_physics_rigid_bodies;
    if (!physicsExt) continue;

    const motion = physicsExt.motion || null;
    const geometry = physicsExt.collider?.geometry;
    if (geometry?.shape === undefined || !shapeDefs[geometry.shape]) continue;

    const isDynamic = !!motion;
    const translation = nodeDef.translation || [0, 0, 0];
    const rotation = nodeDef.rotation || [0, 0, 0, 1];
    const scale = nodeDef.scale || [1, 1, 1];

    const shapeResult = createImplicitShape(shapeDefs[geometry.shape], scale);
    if (!shapeResult) continue;

    const matDef = physicsExt.collider.physicsMaterial !== undefined
      ? materialDefs[physicsExt.collider.physicsMaterial]
      : null;
    applyMaterial(shapeResult.colliderDesc, matDef);

    const position = [translation[0], translation[1], translation[2]];
    const body = createBody(shapeResult.colliderDesc, isDynamic, position, rotation);

    if (!isDynamic) {
      // Static collider (floor): a fixed wireframe box at the body's transform.
      const staticDebug = createDebugEntity(shapeResult, DEBUG_COLOR_STATIC);
      staticDebug.getTransform().localPosition = Rn.Vector3.fromCopyArray(position);
      staticDebug.getTransform().localRotation = Rn.Quaternion.fromCopyArray(rotation);
      continue;
    }

    const entity = nodeDef.name ? nameToEntity.get(nodeDef.name) : null;
    if (!entity) console.warn('[' + LABEL + '] no entity for node', nodeIndex, nodeDef.name);

    dynamicNodes.push({
      entity,
      debugEntity: createDebugEntity(shapeResult, DEBUG_COLOR_DYNAMIC),
      body,
      initialPosition: { x: position[0], y: position[1], z: position[2] },
      initialRotation: { x: rotation[0], y: rotation[1], z: rotation[2], w: rotation[3] },
    });
  }

  if (debugEntities.length > 0) debugRenderPass.addEntities(debugEntities);
  setWireframeVisible(showWireframe);

  setInterval(() => {
    world.step();
    for (const node of dynamicNodes) {
      const p = node.body.translation();
      if (p.y < RESET_Y_THRESHOLD) {
        node.body.setTranslation(node.initialPosition, true);
        node.body.setRotation(node.initialRotation, true);
        node.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        node.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        continue;
      }
      const pos = node.body.translation();
      const ori = node.body.rotation();
      const v = Rn.Vector3.fromCopyArray([pos.x, pos.y, pos.z]);
      const q = Rn.Quaternion.fromCopyArray([ori.x, ori.y, ori.z, ori.w]);
      if (node.entity) {
        node.entity.getTransform().localPosition = v;
        node.entity.getTransform().localRotation = q;
      }
      if (node.debugEntity) {
        node.debugEntity.getTransform().localPosition = v;
        node.debugEntity.getTransform().localRotation = q;
      }
    }
  }, 1000 / 60);

  const draw = function () {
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
