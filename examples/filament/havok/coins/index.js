// Filament + Havok — Falling Coins sample (PBR).
//
// The reference scene (babylonjs/havok/coins): gold / silver / copper coins start on the vertices of
// the Duck model, one per triangle (4212), and fall onto a 20 x 20 ground that they overflow. They
// are simulated by Havok and rendered by Google Filament with real physically-based metals. There is no PBR .filamat we can load, so the scene is
// emitted as an in-code glTF (GLB): three metallic-roughness cylinder meshes (one per metal, sharing
// a normal map for the minted relief) plus a flat ground slab, referenced by N coin nodes. The GLB
// is loaded through Filament's gltfio, whose ubershader provides the metallic-roughness PBR (and
// computes tangents from the meshes' UVs + normals); the papermill IBL supplies the reflections that
// make the metals read. Each coin is simulated as a Havok sphere (so it rolls and cascades) and the
// matching node is synced every frame; a coin that falls far below the ground drops again over its
// centre.
//
// Collider wireframes are baked into the same GLB as LINES primitives with KHR_materials_unlit
// (orange = coins, green = ground), so they render in the same Filament pass — no second canvas.
// Press W to toggle the wireframe entities in / out of the scene.
//
// Libraries are loaded as globals via <script> tags: Filament, HavokPhysics, gl-matrix
// (vec3 / quat / mat4).

const IBL_URL = 'https://cx20.github.io/gltf-test/textures/ktx/papermill/papermill_ibl.ktx';
const SKY_URL = 'https://cx20.github.io/gltf-test/textures/ktx/papermill/papermill_skybox.ktx';
const NORMAL_URL = '../../../../assets/textures/rockn.png';
const DUCK_GLTF_URL = 'https://cx20.github.io/gltf-test/sampleModels/Duck/glTF/Duck.gltf';
// sRGB hex base colours from the three.js sample. metallic=1 so baseColor is the metal's tint.
// Sizes as in the reference.
const COIN_TYPES = [
  { name: 'gold',   colorHex: 0xffc356, diameter: 1.0, height: 0.10,  metalness: 1.0, roughness: 0.20 },
  { name: 'silver', colorHex: 0xf8f5ea, diameter: 0.8, height: 0.075, metalness: 1.0, roughness: 0.40 },
  { name: 'copper', colorHex: 0xf3a28a, diameter: 0.6, height: 0.05,  metalness: 1.0, roughness: 0.20 },
];

const PHYSICS_SCALE = 0.1;
const COIN_INTERVAL = 3;        // the first index of every Duck triangle
const GROUND_Y = -10;           // top of the ground
const COIN_SEGMENTS = 16;       // radial segments of each cylinder
const WIREFRAME_OUTSET = 1.005; // slight outset so lines don't z-fight with textured surfaces

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const RESET_Y_THRESHOLD = -50;
const GROUND = { size: [20, 1, 20], pos: [0, GROUND_Y - 0.5, 0] };  // top surface at y = -10

const COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

let HK = null;
let worldId = null;

let engine = null;
let scene = null;
let asset = null;
let showWireframe = true;
const coins = [];                    // { entity, wireframeEntity, bodyId, typeIndex }
const staticWireframeEntities = [];  // ground only

// ---- Colour helper ----
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  return [
    srgbToLinear(((hex >> 16) & 0xff) / 255),
    srgbToLinear(((hex >> 8) & 0xff) / 255),
    srgbToLinear((hex & 0xff) / 255),
  ];
}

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

// ---- Geometry (triangle meshes) ----
function buildCylinderGeometry(radius, halfHeight, segments) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const cx = Math.cos(a), sz = Math.sin(a), u = i / segments;
    positions.push(radius * cx, halfHeight, radius * sz); normals.push(cx, 0, sz); uvs.push(u, 0);
    positions.push(radius * cx, -halfHeight, radius * sz); normals.push(cx, 0, sz); uvs.push(u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const t0 = i * 2, b0 = i * 2 + 1, t1 = (i + 1) * 2, b1 = (i + 1) * 2 + 1;
    indices.push(t0, b1, b0, t0, t1, b1);
  }
  const topCenter = positions.length / 3;
  positions.push(0, halfHeight, 0); normals.push(0, 1, 0); uvs.push(0.5, 0.5);
  const topRing = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(a), halfHeight, radius * Math.sin(a)); normals.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  for (let i = 0; i < segments; i++) indices.push(topCenter, topRing + ((i + 1) % segments), topRing + i);
  const botCenter = positions.length / 3;
  positions.push(0, -halfHeight, 0); normals.push(0, -1, 0); uvs.push(0.5, 0.5);
  const botRing = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(radius * Math.cos(a), -halfHeight, radius * Math.sin(a)); normals.push(0, -1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
  }
  for (let i = 0; i < segments; i++) indices.push(botCenter, botRing + i, botRing + ((i + 1) % segments));
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    min: [-radius, -halfHeight, -radius],
    max: [radius, halfHeight, radius],
  };
}

function buildQuadGeometry(halfX, halfZ, y) {
  return {
    positions: new Float32Array([-halfX, y, -halfZ, halfX, y, -halfZ, halfX, y, halfZ, -halfX, y, halfZ]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 2, 1, 0, 3, 2]),   // counter-clockwise seen from above
    min: [-halfX, y, -halfZ],
    max: [halfX, y, halfZ],
  };
}

// ---- Geometry (LINES wireframes) ----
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
    positions, indices: LINE_BOX_INDICES,
    min: [cx - hx, cy - hy, cz - hz], max: [cx + hx, cy + hy, cz + hz],
  };
}

function buildLineSphere(radius, segments = 16) {
  const positions = [];
  for (let plane = 0; plane < 3; plane++) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0) * radius, s0 = Math.sin(a0) * radius;
      const c1 = Math.cos(a1) * radius, s1 = Math.sin(a1) * radius;
      if (plane === 0)      positions.push(c0, s0, 0, c1, s1, 0);
      else if (plane === 1) positions.push(c0, 0, s0, c1, 0, s1);
      else                  positions.push(0, c0, s0, 0, c1, s1);
    }
  }
  const positionArr = new Float32Array(positions);
  const indices = new Uint32Array(positionArr.length / 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  return {
    positions: positionArr, indices,
    min: [-radius, -radius, -radius], max: [radius, radius, radius],
  };
}

// ---- In-code GLB assembly ----
function alignTo4(n) { return (n + 3) & ~3; }

function buildSceneGlb(coinSpecs, normalImageBytes) {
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
    const posBV = addBufferView(g.positions, 34962);
    const posAcc = accessors.length;
    accessors.push({ bufferView: posBV, componentType: 5126, count: g.positions.length / 3, type: 'VEC3', min: g.min, max: g.max });
    const nrmBV = addBufferView(g.normals, 34962);
    const nrmAcc = accessors.length;
    accessors.push({ bufferView: nrmBV, componentType: 5126, count: g.normals.length / 3, type: 'VEC3' });
    const uvBV = addBufferView(g.uvs, 34962);
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvBV, componentType: 5126, count: g.uvs.length / 2, type: 'VEC2' });
    const idxBV = addBufferView(g.indices, 34963);
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxBV, componentType: 5125, count: g.indices.length, type: 'SCALAR' });
    return { POSITION: posAcc, NORMAL: nrmAcc, TEXCOORD_0: uvAcc, indices: idxAcc };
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

  // ---- PBR coin meshes ----
  const coinMeshIndexByType = COIN_TYPES.map((t, ti) => {
    const accs = addTriMesh(buildCylinderGeometry(t.diameter * 0.5, t.height * 0.5, COIN_SEGMENTS));
    const lin = hexToLinear(t.colorHex);
    const mat = {
      name: t.name,
      pbrMetallicRoughness: { baseColorFactor: [lin[0], lin[1], lin[2], 1.0], metallicFactor: t.metalness, roughnessFactor: t.roughness },
    };
    if (normalImageBytes) mat.normalTexture = { index: 0, scale: 0.6 };
    materials.push(mat);
    meshes.push({ primitives: [{ attributes: { POSITION: accs.POSITION, NORMAL: accs.NORMAL, TEXCOORD_0: accs.TEXCOORD_0 }, indices: accs.indices, material: materials.length - 1 }] });
    return meshes.length - 1;
  });

  // ---- Ground ----
  // Unlit: the reference ground (a white StandardMaterial under one hemispheric light (1, 1, 0))
  // shows as a flat 218 grey. The factor is linear: 0.7083 = (218 / 255)^2.2.
  const groundAccs = addTriMesh(buildQuadGeometry(GROUND.size[0] / 2, GROUND.size[2] / 2, GROUND.pos[1] + GROUND.size[1] / 2));
  materials.push({
    name: 'ground',
    extensions: { KHR_materials_unlit: {} },
    pbrMetallicRoughness: { baseColorFactor: [0.7083, 0.7083, 0.7083, 1.0] },
    doubleSided: true,
  });
  meshes.push({ primitives: [{ attributes: { POSITION: groundAccs.POSITION, NORMAL: groundAccs.NORMAL, TEXCOORD_0: groundAccs.TEXCOORD_0 }, indices: groundAccs.indices, material: materials.length - 1 }] });
  const groundMeshIndex = meshes.length - 1;

  // ---- Unlit wireframe materials ----
  const coinWireMatIndex = materials.length;
  materials.push({ name: 'coinWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_DYNAMIC } });
  const staticWireMatIndex = materials.length;
  materials.push({ name: 'staticWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_STATIC } });

  // ---- LINES coin wireframe meshes (one per type, radius baked) ----
  const coinWireMeshIndexByType = COIN_TYPES.map((t) => {
    const accs = addLineMesh(buildLineSphere(t.diameter * 0.5 * WIREFRAME_OUTSET));
    meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: accs.POSITION }, indices: accs.indices, material: coinWireMatIndex }] });
    return meshes.length - 1;
  });

  // ---- LINES static wireframe (ground) ----
  const gHX = GROUND.size[0] / 2 * WIREFRAME_OUTSET, gHY = GROUND.size[1] / 2 * WIREFRAME_OUTSET, gHZ = GROUND.size[2] / 2 * WIREFRAME_OUTSET;
  const groundWireAccs = addLineMesh(buildLineBox(gHX, gHY, gHZ, GROUND.pos[0], GROUND.pos[1], GROUND.pos[2]));
  meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: groundWireAccs.POSITION }, indices: groundWireAccs.indices, material: staticWireMatIndex }] });
  const groundWireMeshIndex = meshes.length - 1;

  // ---- Nodes ----
  const nodes = [];
  coinSpecs.forEach((c, i) => nodes.push({ name: 'coin' + i, mesh: coinMeshIndexByType[c.typeIndex], translation: c.position }));
  nodes.push({ name: 'ground', mesh: groundMeshIndex });
  coinSpecs.forEach((c, i) => nodes.push({ name: 'coinWireframe' + i, mesh: coinWireMeshIndexByType[c.typeIndex], translation: c.position }));
  nodes.push({ name: 'staticWireframe0', mesh: groundWireMeshIndex });

  // ---- Embedded normal map (optional) ----
  const textureBlocks = {};
  if (normalImageBytes) {
    const imgBV = addBufferView(normalImageBytes, undefined);
    textureBlocks.images = [{ bufferView: imgBV, mimeType: 'image/png' }];
    textureBlocks.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    textureBlocks.textures = [{ sampler: 0, source: 0 }];
  }

  const gltf = {
    asset: { version: '2.0', generator: 'filament-havok-coins' },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    ...textureBlocks,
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
  dv.setUint32(p, 0x46546C67, true); p += 4;
  dv.setUint32(p, 2, true); p += 4;
  dv.setUint32(p, totalLen, true); p += 4;
  dv.setUint32(p, jsonBytes.length, true); p += 4;
  dv.setUint32(p, 0x4E4F534A, true); p += 4;
  glb.set(jsonBytes, p); p += jsonBytes.length;
  dv.setUint32(p, binBuf.length, true); p += 4;
  dv.setUint32(p, 0x004E4942, true); p += 4;
  glb.set(binBuf, p);
  return glb;
}

// ---- Scene setup ----
function rand(min, max) {
  return min + Math.random() * (max - min);
}

// A coin that fell far below the ground drops again over its centre, as in the reference.
function getNextPosition() {
  return [rand(-25, 25) * PHYSICS_SCALE, (rand(0, 10) + 100) * PHYSICS_SCALE, rand(-25, 25) * PHYSICS_SCALE];
}

// The Duck model only supplies the start positions: a coin on the first vertex of every triangle,
// model positions x 0.1, as in the reference.
async function loadDuckCoinPositions() {
  const json = await (await fetch(DUCK_GLTF_URL)).json();
  const bin = await (await fetch(new URL(json.buffers[0].uri, DUCK_GLTF_URL))).arrayBuffer();
  const primitive = json.meshes[0].primitives[0];
  const read = (accessorIndex, TypedArray, components) => {
    const accessor = json.accessors[accessorIndex];
    const view = json.bufferViews[accessor.bufferView];
    const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const count = accessor.count * components;
    return new TypedArray(bin.slice(offset, offset + count * TypedArray.BYTES_PER_ELEMENT));
  };
  const positions = read(primitive.attributes.POSITION, Float32Array, 3);
  const indexAccessor = json.accessors[primitive.indices];
  const indices = read(primitive.indices, indexAccessor.componentType === 5125 ? Uint32Array : Uint16Array, 1);
  const coinPositions = [];
  for (let i = 0; i < indices.length; i += COIN_INTERVAL) {
    const v = indices[i];
    coinPositions.push([
      positions[v * 3 + 0] * PHYSICS_SCALE,
      positions[v * 3 + 1] * PHYSICS_SCALE + GROUND_Y,
      positions[v * 3 + 2] * PHYSICS_SCALE,
    ]);
  }
  return coinPositions;
}

function randomQuat() {
  const u1 = Math.random(), u2 = Math.random(), u3 = Math.random();
  const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
  return [
    s1 * Math.sin(2 * Math.PI * u2),
    s1 * Math.cos(2 * Math.PI * u2),
    s2 * Math.sin(2 * Math.PI * u3),
    s2 * Math.cos(2 * Math.PI * u3),
  ];
}

// Materials as in the reference (Babylon's HavokPlugin combines friction with MINIMUM and restitution
// with MAXIMUM): a coin friction 0.4 / restitution 0.8 and mass 1, the ground Babylon's default
// 0.2 / 0.2.
function createStaticBox(size, pos) {
  const s = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
  HK.HP_Shape_SetMaterial(s[1], [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const b = HK.HP_Body_Create();
  HK.HP_Body_SetShape(b[1], s[1]);
  HK.HP_Body_SetMotionType(b[1], HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(b[1], pos);
  HK.HP_Body_SetOrientation(b[1], IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, b[1], false);
}

function createCoinShape(typeIndex) {
  const r = COIN_TYPES[typeIndex].diameter * 0.5;
  const res = HK.HP_Shape_CreateSphere([0, 0, 0], r);
  checkResult(res[0], 'HP_Shape_CreateSphere coin');
  HK.HP_Shape_SetMaterial(res[1], [0.4, 0.4, 0.8, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  HK.HP_Shape_SetDensity(res[1], 1 / (4 / 3 * Math.PI * r ** 3)); // every coin weighs 1
  return res[1];
}

function addCoinBody(shapeId, typeIndex, entity, wireframeEntity, pos, rot) {
  const cb = HK.HP_Body_Create();
  const bodyId = cb[1];
  HK.HP_Body_SetShape(bodyId, shapeId);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
  const mp = HK.HP_Shape_BuildMassProperties(shapeId);
  HK.HP_Body_SetMassProperties(bodyId, mp[1]);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, rot);
  HK.HP_World_AddBody(worldId, bodyId, false);
  coins.push({ entity, wireframeEntity, bodyId, typeIndex });
}

function recycleCoin(c) {
  HK.HP_Body_SetPosition(c.bodyId, getNextPosition());
  HK.HP_Body_SetOrientation(c.bodyId, IDENTITY_QUATERNION);
  HK.HP_Body_SetLinearVelocity(c.bodyId, [0, 0, 0]);
  HK.HP_Body_SetAngularVelocity(c.bodyId, [0, 0, 0]);
}

// Scratch buffers reused by stepAndSync; initialised in main() once gl-matrix is available.
let tmpMat = null, tmpQuat = null, tmpVec = null;

function stepAndSync() {
  checkResult(HK.HP_World_Step(worldId, FIXED_TIMESTEP), 'HP_World_Step');
  const tcm = engine.getTransformManager();
  tcm.openLocalTransformTransaction();
  for (const c of coins) {
    let pos = HK.HP_Body_GetPosition(c.bodyId)[1];
    if (pos[1] < RESET_Y_THRESHOLD) {
      recycleCoin(c);
      pos = HK.HP_Body_GetPosition(c.bodyId)[1];
    }
    const r = HK.HP_Body_GetOrientation(c.bodyId)[1];
    quat.set(tmpQuat, r[0], r[1], r[2], r[3]);
    vec3.set(tmpVec, pos[0], pos[1], pos[2]);
    mat4.fromRotationTranslation(tmpMat, tmpQuat, tmpVec);
    if (c.entity) {
      const inst = tcm.getInstance(c.entity);
      tcm.setTransform(inst, tmpMat);
      inst.delete();
    }
    if (c.wireframeEntity) {
      const inst = tcm.getInstance(c.wireframeEntity);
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
  for (const c of coins) {
    if (!c.wireframeEntity) continue;
    if (visible) scene.addEntity(c.wireframeEntity); else scene.remove(c.wireframeEntity);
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

// ---- Filament app ----
Filament.init([IBL_URL, SKY_URL], () => {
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

  const ibl = engine.createIblFromKtx1(IBL_URL);
  ibl.setIntensity(50000);
  // Turned 180 deg about y so that the panorama faces the camera as in the reference (sunlit
  // bushes on the left); the skybox follows the IBL rotation.
  ibl.setRotation([-1, 0, 0, 0, 1, 0, 0, 0, -1]);
  scene.setIndirectLight(ibl);
  scene.setSkybox(engine.createSkyFromKtx1(SKY_URL));

  const sun = Filament.EntityManager.get().create();
  Filament.LightManager.Builder(LightType.SUN)
    .color([0.98, 0.92, 0.89])
    .intensity(50000.0)
    .direction([0.6, -1.0, -0.8])
    .sunAngularRadius(1.9)
    .sunHaloSize(10.0)
    .sunHaloFalloff(80.0)
    .build(engine, sun);
  scene.addEntity(sun);

  const swapChain = engine.createSwapChain();
  const renderer = engine.createRenderer();
  const camera = engine.createCamera(Filament.EntityManager.get().create());
  camera.setExposure(16.0, 1.0 / 125.0, 100.0);
  const view = engine.createView();
  view.setCamera(camera);
  view.setScene(scene);
  const colorGrading = Filament.ColorGrading.Builder().toneMapping(ToneMapping.LINEAR).build(engine);
  view.setColorGrading(colorGrading);
  renderer.setClearOptions({ clearColor: [0.13, 0.14, 0.16, 1.0], clear: true });

  // Physics world + static ground.
  HK = await HavokPhysics();
  const w = HK.HP_World_Create();
  worldId = w[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');
  createStaticBox(GROUND.size, GROUND.pos);

  // Assign a coin type + spawn point to each coin, then build & load the GLB (coins + wires + ground).
  const coinSpecs = [];
  for (const position of await loadDuckCoinPositions()) {
    coinSpecs.push({ typeIndex: Math.floor(Math.random() * COIN_TYPES.length), position });
  }
  const coinShapes = COIN_TYPES.map((_, ti) => createCoinShape(ti));

  const normalBytes = new Uint8Array(await (await fetch(NORMAL_URL)).arrayBuffer());
  const glb = buildSceneGlb(coinSpecs, normalBytes);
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
          rm.setCulling(inst, false);
          inst.delete();
        }
      }
      resolve();
    }, () => {}, '');
  });

  // Match each coin node to its Filament entity + wireframe entity, then create its Havok body.
  for (let i = 0; i < coinSpecs.length; i++) {
    const spec = coinSpecs[i];
    const entity = asset.getEntitiesByName('coin' + i)[0] || null;
    const wireframeEntity = asset.getEntitiesByName('coinWireframe' + i)[0] || null;
    addCoinBody(coinShapes[spec.typeIndex], spec.typeIndex, entity, wireframeEntity, spec.position, IDENTITY_QUATERNION);
  }
  const groundWire = asset.getEntitiesByName('staticWireframe0')[0];
  if (groundWire) staticWireframeEntities.push(groundWire);
  console.log('[Filament+Havok] coins ready:', coins.length);

  // Reference view: Babylon.js ArcRotateCamera(alpha -30 deg, beta 76 deg, radius 24) about the origin,
  // then setTarget((0, -8, 0)), which keeps the eye where it is: (20.17, 5.81, 11.64) right-handed,
  // 27.07 from the target and 30.66 deg above it.
  const camTarget = [0, -8, 0];
  let camTheta  = 60 * Math.PI / 180;   // azimuth (rad)
  let camPhi    = 30.66 * Math.PI / 180;   // elevation (rad)
  let camRadius = 27.07;

  let aspect = 1;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width = Math.floor(window.innerWidth * dpr);
    const height = canvas.height = Math.floor(window.innerHeight * dpr);
    aspect = width / height;
    view.setViewport([0, 0, width, height]);
    const fovAxis = aspect < 1 ? Fov.HORIZONTAL : Fov.VERTICAL;
    camera.setProjectionFov(45.84, aspect, 0.1, 1000.0, fovAxis);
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
