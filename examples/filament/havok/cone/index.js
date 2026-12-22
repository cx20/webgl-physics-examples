// Filament + Havok — Falling Cone sample (PBR).
//
// Many carrot-textured cones drop into a walled box and pile up, simulated by Havok and rendered
// by Filament with lit, physically-based materials. Each cone collides as a convex hull (apex +
// base ring). The slab and the four semi-transparent container walls are solid boxes.
//
// The scene is emitted as an in-code glTF (GLB) and loaded through Filament's gltfio: one carrot-
// textured cone mesh referenced by N nodes, plus the dark slab and wall boxes. gltfio's own PBR
// materials are used, so the sample loads no precompiled .filamat (a .filamat only works with the
// Filament version that compiled it). The papermill IBL and a directional sun light the scene.
// Each cone node is matched to a Havok body and synced every frame.
//
// Collider wireframes are baked into the same GLB as LINES primitives with KHR_materials_unlit
// (orange = cones, green = ground + walls), so they render in the same Filament pass — no second
// canvas. Press W to toggle the wireframe entities in / out of the scene.
//
// Libraries are loaded as globals via <script> tags: Filament, HavokPhysics, gl-matrix
// (vec3 / quat / mat4).

const IBL_URL = 'https://cx20.github.io/gltf-test/textures/ktx/papermill/papermill_ibl.ktx';
const CARROT_URL = '../../../../assets/textures/carrot.jpg';

const CONE_COUNT = 200;
const CONE_HALF_HEIGHT = 2;
const CONE_RADIUS = 1;
const CONE_SEGMENTS = 20;
const CONE_ROUGHNESS = 0.8;
const WIREFRAME_OUTSET = 1.005; // slight outset so lines don't z-fight with the textured surfaces

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const RESET_Y_THRESHOLD = -10;
const GROUND = { size: [40, 4, 40], pos: [0, -2, 0] };
// Slab / wall colour (0.24, 0.25, 0.28 in sRGB) as a linear glTF base colour.
const STATIC_COLOR = [0.047, 0.051, 0.064];
const WALLS = [
  { size: [10, 10, 1], pos: [0, 5, -5] },
  { size: [10, 10, 1], pos: [0, 5, 5] },
  { size: [1, 10, 10], pos: [-5, 5, 0] },
  { size: [1, 10, 10], pos: [5, 5, 0] },
];

const COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0]; // orange = cone colliders
const COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];  // green  = ground + walls

let HK = null;
let worldId = null;

let engine = null;
let scene = null;
let asset = null;
let showWireframe = true;
const cones = [];                    // { entity, wireframeEntity, bodyId }
const staticWireframeEntities = [];  // ground + walls

// ---- Havok helpers ----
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

// ---- Cone collider (convex hull of apex + base ring) ----
function buildConeHullPoints(halfHeight, radius, segments = 16) {
  const pts = [0, halfHeight, 0];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(radius * Math.cos(a), -halfHeight, radius * Math.sin(a));
  }
  return new Float32Array(pts);
}

function createConeShape() {
  if (typeof HK.HP_Shape_CreateConvexHull === 'function') {
    const pts = buildConeHullPoints(CONE_HALF_HEIGHT, CONE_RADIUS);
    const nPoints = pts.length / 3;
    let shapeId = null;
    if (typeof HK._malloc === 'function' && HK.HEAPU8) {
      const ptr = HK._malloc(pts.byteLength);
      new Float32Array(HK.HEAPU8.buffer, ptr, pts.length).set(pts);
      const res = HK.HP_Shape_CreateConvexHull(ptr, nPoints);
      HK._free(ptr);
      if (enumToNumber(res[0]) === enumToNumber(HK.Result.RESULT_OK) && res[1]) shapeId = res[1];
    }
    if (!shapeId) {
      const res = HK.HP_Shape_CreateConvexHull(pts, nPoints);
      if (enumToNumber(res[0]) === enumToNumber(HK.Result.RESULT_OK) && res[1]) shapeId = res[1];
    }
    if (shapeId) return shapeId;
  }
  if (typeof HK.HP_Shape_CreateCylinder === 'function') {
    const res = HK.HP_Shape_CreateCylinder([0, -CONE_HALF_HEIGHT, 0], [0, CONE_HALF_HEIGHT, 0], CONE_RADIUS);
    checkResult(res[0], 'HP_Shape_CreateCylinder cone fallback');
    return res[1];
  }
  const res = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [CONE_RADIUS * 2, CONE_HALF_HEIGHT * 2, CONE_RADIUS * 2]);
  checkResult(res[0], 'HP_Shape_CreateBox cone fallback');
  return res[1];
}

// ---- Geometry (triangle meshes) ----
// Cone with its apex at +halfHeight and its base at -halfHeight. The side uses one apex vertex per
// segment so each strip gets its own normal; the base is a separate cap facing down. Triangles
// are counter-clockwise seen from outside.
function buildConeGeometry(halfHeight, radius, segments) {
  const positions = [], normals = [], uvs = [], indices = [];
  const slant = Math.hypot(2 * halfHeight, radius);
  const nr = 2 * halfHeight / slant, ny = radius / slant; // side normal: radial part + up part
  for (let i = 0; i < segments; i++) {
    const a = ((i + 0.5) / segments) * Math.PI * 2;
    positions.push(0, halfHeight, 0);
    normals.push(nr * Math.cos(a), ny, nr * Math.sin(a));
    uvs.push((i + 0.5) / segments, 0);
  }
  const ring = positions.length / 3;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(a), -halfHeight, radius * Math.sin(a));
    normals.push(nr * Math.cos(a), ny, nr * Math.sin(a));
    uvs.push(i / segments, 1);
  }
  for (let i = 0; i < segments; i++) indices.push(i, ring + i + 1, ring + i);

  const capCenter = positions.length / 3;
  positions.push(0, -halfHeight, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(a), -halfHeight, radius * Math.sin(a));
    normals.push(0, -1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  for (let i = 0; i < segments; i++) indices.push(capCenter, capCenter + i + 1, capCenter + i + 2);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    min: [-radius, -halfHeight, -radius],
    max: [radius, halfHeight, radius],
  };
}

// Solid axis-aligned box (24 vertices, flat normals), size + position baked.
function buildBoxGeometry(hx, hy, hz, cx, cy, cz) {
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  ];
  const h = [hx, hy, hz], positions = [], normals = [], uvs = [], indices = [];
  faces.forEach(([n, u, v], f) => {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
      const p = [0, 1, 2].map((k) => (n[k] + u[k] * a + v[k] * b) * h[k]);
      positions.push(cx + p[0], cy + p[1], cz + p[2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push((a + 1) / 2, (b + 1) / 2);
    });
    indices.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  return {
    positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    min: [cx - hx, cy - hy, cz - hz],
    max: [cx + hx, cy + hy, cz + hz],
  };
}

// ---- Geometry (LINES wireframes) ----
// 12 edges of an axis-aligned box, as line-segment index pairs over the 8 corners.
const LINE_BOX_INDICES = new Uint32Array([
  0, 1, 1, 2, 2, 3, 3, 0,
  4, 5, 5, 6, 6, 7, 7, 4,
  0, 4, 1, 5, 2, 6, 3, 7,
]);
function buildLineBox(hx, hy, hz, cx = 0, cy = 0, cz = 0) {
  const positions = new Float32Array([
    cx - hx, cy - hy, cz - hz,  cx + hx, cy - hy, cz - hz,  cx + hx, cy + hy, cz - hz,  cx - hx, cy + hy, cz - hz,
    cx - hx, cy - hy, cz + hz,  cx + hx, cy - hy, cz + hz,  cx + hx, cy + hy, cz + hz,  cx - hx, cy + hy, cz + hz,
  ]);
  return {
    positions,
    indices: LINE_BOX_INDICES,
    min: [cx - hx, cy - hy, cz - hz],
    max: [cx + hx, cy + hy, cz + hz],
  };
}

// Apex + base ring; the spokes and the ring loop form the cone outline.
function buildLineCone(halfHeight, radius, segments = 16) {
  const positions = [0, halfHeight, 0];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(a), -halfHeight, radius * Math.sin(a));
  }
  const indices = [];
  for (let i = 0; i < segments; i++) {
    indices.push(0, 1 + i);                          // apex -> ring vertex
    indices.push(1 + i, 1 + ((i + 1) % segments));   // ring loop edge
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    min: [-radius, -halfHeight, -radius],
    max: [radius, halfHeight, radius],
  };
}

// ---- In-code GLB assembly ----
function alignTo4(n) { return (n + 3) & ~3; }

// Builds the full scene GLB: the cone mesh + ground + LINES wireframes. Triangle meshes carry
// POSITION + NORMAL + TEXCOORD_0; LINES meshes carry only POSITION (the wireframes are unlit).
function buildSceneGlb(coneSpecs, carrotImage) {
  const accessors = [];
  const bufferViews = [];
  const binChunks = [];
  let binOffset = 0;

  function addBufferView(typedArray, target) {
    const padded = alignTo4(binOffset);
    if (padded > binOffset) { binChunks.push(new Uint8Array(padded - binOffset)); binOffset = padded; }
    const bytes = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const index = bufferViews.length;
    const bv = { buffer: 0, byteOffset: binOffset, byteLength: bytes.byteLength };
    if (target !== undefined) bv.target = target;
    bufferViews.push(bv);
    binChunks.push(bytes);
    binOffset += bytes.byteLength;
    return index;
  }

  function addTriMesh(g) {
    const out = {};
    const posBV = addBufferView(g.positions, 34962);
    out.POSITION = accessors.length;
    accessors.push({ bufferView: posBV, componentType: 5126, count: g.positions.length / 3, type: 'VEC3', min: g.min, max: g.max });
    const nrmBV = addBufferView(g.normals, 34962);
    out.NORMAL = accessors.length;
    accessors.push({ bufferView: nrmBV, componentType: 5126, count: g.normals.length / 3, type: 'VEC3' });
    if (g.uvs) {
      const uvBV = addBufferView(g.uvs, 34962);
      out.TEXCOORD_0 = accessors.length;
      accessors.push({ bufferView: uvBV, componentType: 5126, count: g.uvs.length / 2, type: 'VEC2' });
    }
    const idxBV = addBufferView(g.indices, 34963);
    out.indices = accessors.length;
    accessors.push({ bufferView: idxBV, componentType: 5125, count: g.indices.length, type: 'SCALAR' });
    return out;
  }
  function addLineMesh(g) {
    const posBV = addBufferView(g.positions, 34962);
    const posAcc = accessors.length;
    accessors.push({ bufferView: posBV, componentType: 5126, count: g.positions.length / 3, type: 'VEC3', min: g.min, max: g.max });
    const idxBV = addBufferView(g.indices, 34963);
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxBV, componentType: 5125, count: g.indices.length, type: 'SCALAR' });
    return { POSITION: posAcc, indices: idxAcc };
  }

  const meshes = [];
  const materials = [];

  // ---- PBR cone mesh (carrot texture, clamped) ----
  const coneAccs = addTriMesh(buildConeGeometry(CONE_HALF_HEIGHT, CONE_RADIUS, CONE_SEGMENTS));
  materials.push({
    name: 'cone',
    pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.0, roughnessFactor: CONE_ROUGHNESS },
  });
  meshes.push({ primitives: [{ attributes: { POSITION: coneAccs.POSITION, NORMAL: coneAccs.NORMAL, TEXCOORD_0: coneAccs.TEXCOORD_0 }, indices: coneAccs.indices, material: materials.length - 1 }] });
  const coneMeshIndex = meshes.length - 1;

  // ---- Ground PBR (dark slab, same box as its collider) ----
  const groundAccs = addTriMesh(buildBoxGeometry(GROUND.size[0] / 2, GROUND.size[1] / 2, GROUND.size[2] / 2, GROUND.pos[0], GROUND.pos[1], GROUND.pos[2]));
  materials.push({
    name: 'ground',
    pbrMetallicRoughness: { baseColorFactor: [...STATIC_COLOR, 1.0], metallicFactor: 0.0, roughnessFactor: 0.9 },
  });
  meshes.push({ primitives: [{ attributes: { POSITION: groundAccs.POSITION, NORMAL: groundAccs.NORMAL, TEXCOORD_0: groundAccs.TEXCOORD_0 }, indices: groundAccs.indices, material: materials.length - 1 }] });
  const groundMeshIndex = meshes.length - 1;

  // ---- Semi-transparent container walls ----
  materials.push({
    name: 'wall',
    pbrMetallicRoughness: { baseColorFactor: [...STATIC_COLOR, 0.6], metallicFactor: 0.0, roughnessFactor: 1.0 },
    alphaMode: 'BLEND',
    doubleSided: true,
  });
  const wallMatIndex = materials.length - 1;
  const wallMeshIndices = WALLS.map((d) => {
    const accs = addTriMesh(buildBoxGeometry(d.size[0] / 2, d.size[1] / 2, d.size[2] / 2, d.pos[0], d.pos[1], d.pos[2]));
    meshes.push({ primitives: [{ attributes: { POSITION: accs.POSITION, NORMAL: accs.NORMAL, TEXCOORD_0: accs.TEXCOORD_0 }, indices: accs.indices, material: wallMatIndex }] });
    return meshes.length - 1;
  });

  // ---- Unlit wireframe materials ----
  const coneWireMatIndex = materials.length;
  materials.push({ name: 'coneWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_DYNAMIC } });
  const staticWireMatIndex = materials.length;
  materials.push({ name: 'staticWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_STATIC } });

  // ---- LINES cone wireframe (one shared outline) ----
  const coneWireAccs = addLineMesh(buildLineCone(CONE_HALF_HEIGHT * WIREFRAME_OUTSET, CONE_RADIUS * WIREFRAME_OUTSET));
  meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: coneWireAccs.POSITION }, indices: coneWireAccs.indices, material: coneWireMatIndex }] });
  const coneWireMeshIndex = meshes.length - 1;

  // ---- LINES static wireframes (ground + walls, size + position baked) ----
  const staticDefs = [{ size: GROUND.size, pos: GROUND.pos }, ...WALLS];
  const staticWireMeshIndices = staticDefs.map((d) => {
    const hx = d.size[0] / 2 * WIREFRAME_OUTSET, hy = d.size[1] / 2 * WIREFRAME_OUTSET, hz = d.size[2] / 2 * WIREFRAME_OUTSET;
    const accs = addLineMesh(buildLineBox(hx, hy, hz, d.pos[0], d.pos[1], d.pos[2]));
    meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: accs.POSITION }, indices: accs.indices, material: staticWireMatIndex }] });
    return meshes.length - 1;
  });

  // ---- Nodes ----
  const nodes = [];
  coneSpecs.forEach((c, i) => nodes.push({ name: 'cone' + i, mesh: coneMeshIndex, translation: c.position }));
  nodes.push({ name: 'ground', mesh: groundMeshIndex });
  wallMeshIndices.forEach((mi, i) => nodes.push({ name: 'wall' + i, mesh: mi }));
  coneSpecs.forEach((c, i) => nodes.push({ name: 'coneWireframe' + i, mesh: coneWireMeshIndex, translation: c.position }));
  staticWireMeshIndices.forEach((mi, i) => nodes.push({ name: 'staticWireframe' + i, mesh: mi }));

  // ---- Embedded image (carrot), sampled clamped ----
  const imgs = [], texs = [];
  [carrotImage].forEach((im, i) => {
    const bv = addBufferView(im.bytes, undefined);
    imgs.push({ bufferView: bv, mimeType: im.mimeType });
    texs.push({ sampler: i, source: i });
  });

  const gltf = {
    asset: { version: '2.0', generator: 'filament-havok-cone' },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    images: imgs,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    textures: texs,
    buffers: [{ byteLength: binOffset }],
  };

  let jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = alignTo4(jsonBytes.length) - jsonBytes.length;
  if (jsonPad) {
    const t = new Uint8Array(jsonBytes.length + jsonPad);
    t.set(jsonBytes); t.fill(0x20, jsonBytes.length);
    jsonBytes = t;
  }

  const binBuf = new Uint8Array(alignTo4(binOffset));
  let o = 0;
  for (const ch of binChunks) { binBuf.set(ch, o); o += ch.byteLength; }

  const totalLen = 12 + 8 + jsonBytes.length + 8 + binBuf.length;
  const glb = new Uint8Array(totalLen);
  const dv = new DataView(glb.buffer);
  let p = 0;
  dv.setUint32(p, 0x46546C67, true); p += 4; // 'glTF'
  dv.setUint32(p, 2, true); p += 4;
  dv.setUint32(p, totalLen, true); p += 4;
  dv.setUint32(p, jsonBytes.length, true); p += 4;
  dv.setUint32(p, 0x4E4F534A, true); p += 4; // 'JSON'
  glb.set(jsonBytes, p); p += jsonBytes.length;
  dv.setUint32(p, binBuf.length, true); p += 4;
  dv.setUint32(p, 0x004E4942, true); p += 4; // 'BIN\0'
  glb.set(binBuf, p);
  return glb;
}

// ---- Scene setup ----
function createStaticBox(size, pos) {
  const s = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
  const b = HK.HP_Body_Create();
  HK.HP_Body_SetShape(b[1], s[1]);
  HK.HP_Body_SetMotionType(b[1], HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(b[1], pos);
  HK.HP_Body_SetOrientation(b[1], IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, b[1], false);
}

function randomDrop(half) {
  return [-half + Math.random() * (2 * half), 20 + Math.random() * 10, -half + Math.random() * (2 * half)];
}

function addConeBody(shapeId, entity, wireframeEntity, pos) {
  const cb = HK.HP_Body_Create();
  const bodyId = cb[1];
  HK.HP_Body_SetShape(bodyId, shapeId);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
  const mp = HK.HP_Shape_BuildMassProperties(shapeId);
  HK.HP_Body_SetMassProperties(bodyId, mp[1]);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
  cones.push({ entity, wireframeEntity, bodyId });
}

// Scratch buffers reused by stepAndSync so the per-frame transform updates don't allocate. They
// are filled in from main() once gl-matrix is available.
let tmpMat = null, tmpQuat = null, tmpVec = null;

function stepAndSync() {
  checkResult(HK.HP_World_Step(worldId, FIXED_TIMESTEP), 'HP_World_Step');
  const tcm = engine.getTransformManager();
  tcm.openLocalTransformTransaction();
  for (const b of cones) {
    let p = HK.HP_Body_GetPosition(b.bodyId)[1];
    if (p[1] < RESET_Y_THRESHOLD) {
      HK.HP_Body_SetPosition(b.bodyId, randomDrop(3.5));
      HK.HP_Body_SetLinearVelocity(b.bodyId, [0, 0, 0]);
      HK.HP_Body_SetAngularVelocity(b.bodyId, [0, 0, 0]);
      p = HK.HP_Body_GetPosition(b.bodyId)[1];
    }
    const r = HK.HP_Body_GetOrientation(b.bodyId)[1];
    quat.set(tmpQuat, r[0], r[1], r[2], r[3]);
    vec3.set(tmpVec, p[0], p[1], p[2]);
    mat4.fromRotationTranslation(tmpMat, tmpQuat, tmpVec);
    if (b.entity) {
      const inst = tcm.getInstance(b.entity);
      tcm.setTransform(inst, tmpMat);
      inst.delete();
    }
    if (b.wireframeEntity) {
      const inst = tcm.getInstance(b.wireframeEntity);
      tcm.setTransform(inst, tmpMat);
      inst.delete();
    }
  }
  tcm.commitLocalTransformTransaction();
}

// ---- W-key wireframe toggle (adds / removes the wireframe entities from the scene) ----
function setWireframeVisible(visible) {
  showWireframe = visible;
  const hint = document.getElementById('hint');
  if (hint) hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
  if (!scene) return;
  for (const b of cones) {
    if (!b.wireframeEntity) continue;
    if (visible) scene.addEntity(b.wireframeEntity); else scene.remove(b.wireframeEntity);
  }
  for (const e of staticWireframeEntities) {
    if (visible) scene.addEntity(e); else scene.remove(e);
  }
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

async function fetchBytes(url) {
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

// ---- Filament app ----
Filament.init([IBL_URL], () => {
  window.gltfio = Filament.gltfio;
  window.Fov = Filament.Camera$Fov;
  window.LightType = Filament.LightManager$Type;
  window.ToneMapping = Filament.ColorGrading$ToneMapping;
  main().catch(e => console.error(e));
});

async function main() {
  tmpMat = mat4.create();
  tmpQuat = quat.create();
  tmpVec = vec3.create();

  const canvas = document.getElementsByTagName('canvas')[0];
  engine = Filament.Engine.create(canvas);
  scene = engine.createScene();

  // IBL for lighting + reflections; no skybox, so the background stays the dark clear colour.
  const ibl = engine.createIblFromKtx1(IBL_URL);
  ibl.setIntensity(50000);
  scene.setIndirectLight(ibl);

  const sun = Filament.EntityManager.get().create();
  Filament.LightManager.Builder(LightType.SUN)
    .color([0.98, 0.92, 0.89])
    .intensity(50000.0)
    .direction([0.5, -1.0, -0.6])
    .castShadows(true)
    .build(engine, sun);
  scene.addEntity(sun);

  const swapChain = engine.createSwapChain();
  const renderer = engine.createRenderer();
  const camera = engine.createCamera(Filament.EntityManager.get().create());
  camera.setExposure(16.0, 1.0 / 125.0, 100.0);
  const view = engine.createView();
  view.setCamera(camera);
  view.setScene(scene);
  // Explicit LINEAR color grading; the default path trips a "uniform buffer too small" GL error
  // at feature level 1.
  const colorGrading = Filament.ColorGrading.Builder().toneMapping(ToneMapping.LINEAR).build(engine);
  view.setColorGrading(colorGrading);
  renderer.setClearOptions({ clearColor: [0.047, 0.051, 0.064, 1.0], clear: true });

  // Physics world + static ground / walls (walls are drawn as semi-transparent boxes).
  HK = await HavokPhysics();
  const w = HK.HP_World_Create();
  worldId = w[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');
  createStaticBox(GROUND.size, GROUND.pos);
  for (const wd of WALLS) createStaticBox(wd.size, wd.pos);

  const coneSpecs = [];
  for (let i = 0; i < CONE_COUNT; i++) coneSpecs.push({ position: randomDrop(3.5) });
  const coneShape = createConeShape();

  const carrotImage = { bytes: await fetchBytes(CARROT_URL), mimeType: 'image/jpeg' };
  const glb = buildSceneGlb(coneSpecs, carrotImage);
  const assetLoader = engine.createAssetLoader();
  asset = assetLoader.createAsset(glb);
  await new Promise((resolve) => {
    asset.loadResources(() => {
      assetLoader.delete();
      // Pop every renderable into the scene now so the W toggle can manage wireframes by name.
      let e = asset.popRenderable();
      while (e.getId() !== 0) { scene.addEntity(e); e = asset.popRenderable(); }
      const rm = engine.getRenderableManager();
      for (const ent of asset.getEntities()) {
        const inst = rm.getInstance(ent);
        if (inst) {
          rm.setCastShadows(inst, true);
          rm.setReceiveShadows(inst, true);
          rm.setCulling(inst, false);
          inst.delete();
        }
      }
      resolve();
    }, () => {}, '');
  });

  // Match each cone node to its Filament entity + wireframe entity, then create its Havok body.
  for (let i = 0; i < coneSpecs.length; i++) {
    const entity = asset.getEntitiesByName('cone' + i)[0] || null;
    const wireframeEntity = asset.getEntitiesByName('coneWireframe' + i)[0] || null;
    addConeBody(coneShape, entity, wireframeEntity, coneSpecs[i].position);
  }
  // Static wireframes don't move, but we still want them in the toggle set.
  for (let i = 0; i < 1 + WALLS.length; i++) {
    const ent = asset.getEntitiesByName('staticWireframe' + i)[0];
    if (ent) staticWireframeEntities.push(ent);
  }
  console.log('[Filament+Havok] cones ready:', cones.length, 'static wires:', staticWireframeEntities.length);

  // Fixed view shared by the cone cells: eye (18, 20, 30) looking at the origin, 60 degree FOV.
  const camTarget = [0, 0, 0];
  let camTheta  = 0.5404;   // azimuth (rad)
  let camPhi    = 0.5193;   // elevation (rad)
  let camRadius = 40.3;

  let aspect = 1;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width = Math.floor(window.innerWidth * dpr);
    const height = canvas.height = Math.floor(window.innerHeight * dpr);
    aspect = width / height;
    view.setViewport([0, 0, width, height]);
    const fovAxis = aspect < 1 ? Fov.HORIZONTAL : Fov.VERTICAL;
    camera.setProjectionFov(60, aspect, 0.1, 1000.0, fovAxis);
  }
  window.addEventListener('resize', resize);
  resize();

  // Drag to orbit (mouse or one finger), scroll or pinch to zoom.
  const pointers = new Map(); // pointerId -> [x, y]
  const zoom = factor => { camRadius = Math.max(1.0, Math.min(500.0, camRadius * factor)); };
  canvas.style.touchAction = 'none'; // or the browser takes the drag for scrolling
  canvas.addEventListener('pointerdown', e => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      canvas.setPointerCapture(e.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel']) {
      canvas.addEventListener(type, e => { pointers.delete(e.pointerId); });
  }
  canvas.addEventListener('pointermove', e => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      if (pointers.size === 1) {
          camTheta -= (e.clientX - last[0]) * 0.01;
          camPhi   += (e.clientY - last[1]) * 0.01;
          camPhi = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, camPhi));
      } else if (pointers.size === 2) {
          const [ox, oy] = [...pointers].find(([id]) => id !== e.pointerId)[1];
          const before = Math.hypot(last[0] - ox, last[1] - oy);
          const after = Math.hypot(e.clientX - ox, e.clientY - oy);
          if (before > 0 && after > 0) zoom(before / after);
      }
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
  });
  canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoom(1 + e.deltaY * 0.001);
  }, { passive: false });
  setWireframeVisible(showWireframe);

  function render(now) {
    requestAnimationFrame(render);
    if (HK && worldId) {
      try { stepAndSync(); } catch (e) { console.error('[physics] error:', e); HK = null; }
    }
    const ex = camTarget[0] + camRadius * Math.cos(camPhi) * Math.sin(camTheta);
    const ey = camTarget[1] + camRadius * Math.sin(camPhi);
    const ez = camTarget[2] + camRadius * Math.cos(camPhi) * Math.cos(camTheta);
    camera.lookAt([ex, ey, ez], camTarget, [0, 1, 0]);
    renderer.render(swapChain, view);
  }
  requestAnimationFrame(render);
}
