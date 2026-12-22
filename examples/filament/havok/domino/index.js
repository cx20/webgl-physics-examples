// Filament + Havok — Domino sample (PBR).
//
// A 16x16 grid of coloured dominoes (a bitmap picture) is knocked over by a row of balls,
// simulated by Havok and rendered by Filament with lit, physically-based materials.
//
// The scene is emitted as an in-code glTF (GLB) and loaded through Filament's gltfio: one domino
// mesh per picture colour (the colour is the material's baseColorFactor) referenced by 256 nodes,
// a football-textured sphere for the 16 balls, and a grass-textured ground quad. gltfio's own PBR
// materials are used, so the sample loads no precompiled .filamat (a .filamat only works with the
// Filament version that compiled it). Lights as in the Babylon.js reference: a hemispheric light
// (as spherical harmonics) and one directional light. Each node is matched to a Havok body and
// synced every frame.
//
// Collider wireframes are baked into the same GLB as LINES primitives with KHR_materials_unlit
// (orange = dominoes + balls, green = ground), so they render in the same Filament pass — no
// second canvas. Press W to toggle the wireframe entities in / out of the scene.
//
// Libraries are loaded as globals via <script> tags: Filament, HavokPhysics, gl-matrix
// (vec3 / quat / mat4).

const FOOTBALL_URL = '../../../../assets/textures/football.png';
const GRASS_URL = '../../../../assets/textures/grass.jpg';

const dataSet = [
  '無', '無', '無', '無', '無', '無', '無', '無', '無', '無', '無', '無', '無', '肌', '肌', '肌',
  '無', '無', '無', '無', '無', '無', '赤', '赤', '赤', '赤', '赤', '無', '無', '肌', '肌', '肌',
  '無', '無', '無', '無', '無', '赤', '赤', '赤', '赤', '赤', '赤', '赤', '赤', '赤', '肌', '肌',
  '無', '無', '無', '無', '無', '茶', '茶', '茶', '肌', '肌', '茶', '肌', '無', '赤', '赤', '赤',
  '無', '無', '無', '無', '茶', '肌', '茶', '肌', '肌', '肌', '茶', '肌', '肌', '赤', '赤', '赤',
  '無', '無', '無', '無', '茶', '肌', '茶', '茶', '肌', '肌', '肌', '茶', '肌', '肌', '肌', '赤',
  '無', '無', '無', '無', '茶', '茶', '肌', '肌', '肌', '肌', '茶', '茶', '茶', '茶', '赤', '無',
  '無', '無', '無', '無', '無', '無', '肌', '肌', '肌', '肌', '肌', '肌', '肌', '赤', '無', '無',
  '無', '無', '赤', '赤', '赤', '赤', '赤', '青', '赤', '赤', '赤', '青', '赤', '無', '無', '無',
  '無', '赤', '赤', '赤', '赤', '赤', '赤', '赤', '青', '赤', '赤', '赤', '青', '無', '無', '茶',
  '肌', '肌', '赤', '赤', '赤', '赤', '赤', '赤', '青', '青', '青', '青', '青', '無', '無', '茶',
  '肌', '肌', '肌', '無', '青', '青', '赤', '青', '青', '黄', '青', '青', '黄', '青', '茶', '茶',
  '無', '肌', '無', '茶', '青', '青', '青', '青', '青', '青', '青', '青', '青', '青', '茶', '茶',
  '無', '無', '茶', '茶', '茶', '青', '青', '青', '青', '青', '青', '青', '青', '青', '茶', '茶',
  '無', '茶', '茶', '茶', '青', '青', '青', '青', '青', '青', '青', '無', '無', '無', '無', '無',
  '無', '茶', '無', '無', '青', '青', '青', '青', '無', '無', '無', '無', '無', '無', '無', '無',
];

const colorHash = {
  '無': [0xDC / 255, 0xAA / 255, 0x6B / 255],
  '白': [1, 1, 1],
  '肌': [1, 0xCC / 255, 0xCC / 255],
  '茶': [0x80 / 255, 0, 0],
  '赤': [1, 0, 0],
  '黄': [1, 1, 0],
  '緑': [0, 1, 0],
  '水': [0, 1, 1],
  '青': [0, 0, 1],
  '紫': [0x80 / 255, 0, 0x80 / 255],
};
const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2, 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football (diameter 1.5)
// at the left end of every row. Every piece has mass 1.
const DOMINO_W = 0.2;
const DOMINO_H = 1.8;
const DOMINO_D = 1.5;
const DOMINO_ROUGHNESS = 1.0;
const BALL_RADIUS = 0.75;
const SPHERE_SEGMENTS = 20;
const SPHERE_RINGS = 14;
const GROUND = { size: [40, 0.4, 40], pos: [0, -2, 0] };
const GROUND_TILES = 2; // 2 x 2 grass tiles, as in the reference
const GROUND_TOP = GROUND.pos[1] + GROUND.size[1] / 2;
const WIREFRAME_OUTSET = 1.005; // slight outset so lines don't z-fight with the surfaces

const COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0]; // orange = domino + ball colliders
const COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];  // green  = ground

let HK = null;
let worldId = null;

let engine = null;
let scene = null;
let asset = null;
let showWireframe = true;
const bodies = [];                   // { entity, wireframeEntity, bodyId }
const staticWireframeEntities = [];  // ground

// glTF baseColorFactor is linear; the picture colours are sRGB.
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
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
// Box of the given full size, 24 vertices so every face has its own flat normal. Each face lists
// its corners counter-clockwise seen from outside, so back-face culling keeps the outside.
function buildBoxGeometry(sx, sy, sz) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces = [
    { n: [0, 0, 1],  c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [0, 1, 0],  c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    { n: [1, 0, 0],  c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
  ];
  const positions = [], normals = [], indices = [];
  faces.forEach((f, fi) => {
    for (const c of f.c) { positions.push(c[0], c[1], c[2]); normals.push(f.n[0], f.n[1], f.n[2]); }
    const o = fi * 4;
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint32Array(indices),
    min: [-hx, -hy, -hz],
    max: [hx, hy, hz],
  };
}

// UV-sphere of the given radius. Normals = unit position (needed for lighting); triangles are
// counter-clockwise seen from outside.
function buildSphereGeometry(radius, segments, rings) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let y = 0; y <= rings; y++) {
    const v = y / rings, theta = v * Math.PI, st = Math.sin(theta), ct = Math.cos(theta);
    for (let x = 0; x <= segments; x++) {
      const u = x / segments, phi = u * 2 * Math.PI;
      const nx = st * Math.cos(phi), ny = ct, nz = st * Math.sin(phi);
      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
    }
  }
  for (let y = 0; y < rings; y++) {
    for (let x = 0; x < segments; x++) {
      const a = y * (segments + 1) + x, b = a + segments + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    min: [-radius, -radius, -radius],
    max: [radius, radius, radius],
  };
}

// Horizontal quad at height y, facing up (+Y), with the texture repeated 'tiles' times.
function buildQuadGeometry(halfX, halfZ, y, tiles) {
  return {
    positions: new Float32Array([-halfX, y, halfZ, halfX, y, halfZ, halfX, y, -halfZ, -halfX, y, -halfZ]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: new Float32Array([0, tiles, tiles, tiles, tiles, 0, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    min: [-halfX, y, -halfZ],
    max: [halfX, y, halfZ],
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

// Three great circles (XY / XZ / YZ planes), each 'segments' line segments.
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
    positions: positionArr,
    indices,
    min: [-radius, -radius, -radius],
    max: [radius, radius, radius],
  };
}

// ---- In-code GLB assembly ----
function alignTo4(n) { return (n + 3) & ~3; }

// Builds the full scene GLB: one domino mesh per picture colour + the ball + ground + LINES
// wireframes. Triangle meshes carry POSITION + NORMAL (+ TEXCOORD_0 where textured); LINES meshes
// carry only POSITION (the wireframes are unlit).
function buildSceneGlb(dominoSpecs, ballSpecs, footballImage, grassImage) {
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

  // ---- PBR domino meshes: the same accessors, one material (= colour) per mesh ----
  const dominoAccs = addTriMesh(buildBoxGeometry(DOMINO_W, DOMINO_H, DOMINO_D));
  const dominoMeshIndexByKey = {};
  for (const [key, rgb] of Object.entries(colorHash)) {
    materials.push({
      name: 'domino_' + key,
      pbrMetallicRoughness: {
        baseColorFactor: [srgbToLinear(rgb[0]), srgbToLinear(rgb[1]), srgbToLinear(rgb[2]), 1.0],
        metallicFactor: 0.0, roughnessFactor: DOMINO_ROUGHNESS,
      },
      // No specular reflection of the (white) indirect light, which would grey the colours.
      extensions: { KHR_materials_specular: { specularFactor: 0.0 } },
    });
    meshes.push({ primitives: [{ attributes: { POSITION: dominoAccs.POSITION, NORMAL: dominoAccs.NORMAL }, indices: dominoAccs.indices, material: materials.length - 1 }] });
    dominoMeshIndexByKey[key] = meshes.length - 1;
  }

  // ---- PBR ball mesh (football texture) ----
  const ballAccs = addTriMesh(buildSphereGeometry(BALL_RADIUS, SPHERE_SEGMENTS, SPHERE_RINGS));
  // Unlit: the reference ball's material is emissive white, so it shows the picture as it is.
  materials.push({
    name: 'ball',
    extensions: { KHR_materials_unlit: {} },
    pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.0, roughnessFactor: 1.0 },
  });
  meshes.push({ primitives: [{ attributes: { POSITION: ballAccs.POSITION, NORMAL: ballAccs.NORMAL, TEXCOORD_0: ballAccs.TEXCOORD_0 }, indices: ballAccs.indices, material: materials.length - 1 }] });
  const ballMeshIndex = meshes.length - 1;

  // ---- Ground PBR (grass quad on the top face of the ground collider) ----
  const groundAccs = addTriMesh(buildQuadGeometry(GROUND.size[0] / 2, GROUND.size[2] / 2, GROUND.pos[1] + GROUND.size[1] / 2, GROUND_TILES));
  // Unlit: the reference ground shows the grass picture as it is.
  materials.push({
    name: 'ground',
    extensions: { KHR_materials_unlit: {} },
    pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0.0, roughnessFactor: 0.9 },
  });
  meshes.push({ primitives: [{ attributes: { POSITION: groundAccs.POSITION, NORMAL: groundAccs.NORMAL, TEXCOORD_0: groundAccs.TEXCOORD_0 }, indices: groundAccs.indices, material: materials.length - 1 }] });
  const groundMeshIndex = meshes.length - 1;

  // ---- Unlit wireframe materials ----
  const dynamicWireMatIndex = materials.length;
  materials.push({ name: 'dynamicWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_DYNAMIC } });
  const staticWireMatIndex = materials.length;
  materials.push({ name: 'staticWireframe', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: COLOR_STATIC } });

  // ---- LINES wireframes: shared domino + ball outlines, one ground outline (position baked) ----
  const dominoWireAccs = addLineMesh(buildLineBox(DOMINO_W / 2 * WIREFRAME_OUTSET, DOMINO_H / 2 * WIREFRAME_OUTSET, DOMINO_D / 2 * WIREFRAME_OUTSET));
  meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: dominoWireAccs.POSITION }, indices: dominoWireAccs.indices, material: dynamicWireMatIndex }] });
  const dominoWireMeshIndex = meshes.length - 1;

  const ballWireAccs = addLineMesh(buildLineSphere(BALL_RADIUS * WIREFRAME_OUTSET));
  meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: ballWireAccs.POSITION }, indices: ballWireAccs.indices, material: dynamicWireMatIndex }] });
  const ballWireMeshIndex = meshes.length - 1;

  const ghx = GROUND.size[0] / 2 * WIREFRAME_OUTSET, ghy = GROUND.size[1] / 2 * WIREFRAME_OUTSET, ghz = GROUND.size[2] / 2 * WIREFRAME_OUTSET;
  const groundWireAccs = addLineMesh(buildLineBox(ghx, ghy, ghz, GROUND.pos[0], GROUND.pos[1], GROUND.pos[2]));
  meshes.push({ primitives: [{ mode: 1, attributes: { POSITION: groundWireAccs.POSITION }, indices: groundWireAccs.indices, material: staticWireMatIndex }] });
  const groundWireMeshIndex = meshes.length - 1;

  // ---- Nodes ----
  const nodes = [];
  dominoSpecs.forEach((d, i) => nodes.push({ name: 'domino' + i, mesh: dominoMeshIndexByKey[d.colorKey], translation: d.position }));
  ballSpecs.forEach((b, i) => nodes.push({ name: 'ball' + i, mesh: ballMeshIndex, translation: b.position }));
  nodes.push({ name: 'ground', mesh: groundMeshIndex });
  dominoSpecs.forEach((d, i) => nodes.push({ name: 'dominoWireframe' + i, mesh: dominoWireMeshIndex, translation: d.position }));
  ballSpecs.forEach((b, i) => nodes.push({ name: 'ballWireframe' + i, mesh: ballWireMeshIndex, translation: b.position }));
  nodes.push({ name: 'staticWireframe0', mesh: groundWireMeshIndex });

  // ---- Embedded images (football + grass) ----
  const imgs = [], texs = [];
  [footballImage, grassImage].forEach((im, i) => {
    const bv = addBufferView(im.bytes, undefined);
    imgs.push({ bufferView: bv, mimeType: im.mimeType });
    texs.push({ sampler: 0, source: i });
  });

  const gltf = {
    asset: { version: '2.0', generator: 'filament-havok-domino' },
    extensionsUsed: ['KHR_materials_unlit', 'KHR_materials_specular'],
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    images: imgs,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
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
  // Materials as in the Babylon.js reference: friction 1 / restitution 1 for the ground and
  // Babylon's default friction 0.2 / restitution 0.2 for a piece, combined like Babylon's
  // HavokPlugin (friction MINIMUM, restitution MAXIMUM).
  HK.HP_Shape_SetMaterial(s[1], [1.0, 1.0, 1.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const b = HK.HP_Body_Create();
  HK.HP_Body_SetShape(b[1], s[1]);
  HK.HP_Body_SetMotionType(b[1], HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(b[1], pos);
  HK.HP_Body_SetOrientation(b[1], IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, b[1], false);
}

function addDynamicBody(shapeId, entity, wireframeEntity, pos) {
  const cb = HK.HP_Body_Create();
  const bodyId = cb[1];
  HK.HP_Body_SetShape(bodyId, shapeId);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
  const mp = HK.HP_Shape_BuildMassProperties(shapeId);
  HK.HP_Body_SetMassProperties(bodyId, mp[1]);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
  bodies.push({ entity, wireframeEntity, bodyId });
}

// Scratch buffers reused by stepAndSync so the per-frame transform updates don't allocate. They
// are filled in from main() once gl-matrix is available.
let tmpMat = null, tmpQuat = null, tmpVec = null;

function stepAndSync() {
  checkResult(HK.HP_World_Step(worldId, FIXED_TIMESTEP), 'HP_World_Step');
  const tcm = engine.getTransformManager();
  tcm.openLocalTransformTransaction();
  for (const b of bodies) {
    const p = HK.HP_Body_GetPosition(b.bodyId)[1];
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
  for (const b of bodies) {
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
Filament.init([], () => {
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

  // Lights as in the reference: a hemispheric light from above (black ground colour) and a
  // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
  // left-handed frame, (0, -1, -0.5) here). The hemispheric light lights a face by
  // 0.5 + 0.5 * n.y, which two bands of spherical harmonics give exactly (Filament evaluates
  // sh[0] + sh[1] * n.y + sh[2] * n.z + sh[3] * n.x). With the exposure at 1 (see the camera), a
  // directional light of PI lux matches Babylon's intensity 1 (Lambert divides by PI).
  const ibl = Filament.IndirectLight.Builder()
    .irradianceSh(2, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, 0, 0, 0, 0, 0])
    .intensity(1.0)
    .build(engine);
  scene.setIndirectLight(ibl);

  const light = Filament.EntityManager.get().create();
  Filament.LightManager.Builder(LightType.DIRECTIONAL)
    .color([1, 1, 1])
    .intensity(Math.PI)
    .direction([0, -1, -0.5])
    .castShadows(false)
    .build(engine, light);
  scene.addEntity(light);

  const swapChain = engine.createSwapChain();
  const renderer = engine.createRenderer();
  const camera = engine.createCamera(Filament.EntityManager.get().create());
  // Exposure 1: EV100 = log2(aperture^2 / shutter * 100 / ISO) = log2(1 / 1.2) and the exposure is
  // 1 / (1.2 * 2^EV100), so light values reach the screen unscaled.
  camera.setExposure(1.0, 1.2, 100.0);
  const view = engine.createView();
  view.setCamera(camera);
  view.setScene(scene);
  // Explicit LINEAR color grading; the default path trips a "uniform buffer too small" GL error
  // at feature level 1.
  const colorGrading = Filament.ColorGrading.Builder().toneMapping(ToneMapping.LINEAR).build(engine);
  view.setColorGrading(colorGrading);
  renderer.setClearOptions({ clearColor: [0.0331, 0.0331, 0.0732, 1.0], clear: true });

  // Physics world + static ground.
  HK = await HavokPhysics();
  const w = HK.HP_World_Create();
  worldId = w[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');
  createStaticBox(GROUND.size, GROUND.pos);

  // 16 rows of 16 dominoes (a bitmap picture, its top row furthest from the camera) standing on the
  // ground, 1.5 apart along x and 1.8 apart along z.
  const dominoSpecs = [];
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 16; col++) {
      const key = dataSet[row * 16 + col];
      dominoSpecs.push({
        colorKey: colorHash[key] ? key : '無',
        position: [-10 + col * 1.5, GROUND_TOP + DOMINO_H / 2, -12 + row * 1.8],
      });
    }
  }
  // A football at the left end of every row, dropped onto the ground to push the first domino.
  const ballSpecs = [];
  for (let row = 0; row < 16; row++) {
    ballSpecs.push({ position: [-10.5, 1.0 + Math.random() * 0.1, -12 + row * 1.8] });
  }
  // Every piece has mass 1 (density = 1 / volume) and Babylon's default material.
  const pieceMaterial = [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM];
  const dominoShape = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [DOMINO_W, DOMINO_H, DOMINO_D])[1];
  HK.HP_Shape_SetMaterial(dominoShape, pieceMaterial);
  HK.HP_Shape_SetDensity(dominoShape, 1 / (DOMINO_W * DOMINO_H * DOMINO_D));
  const ballShape = HK.HP_Shape_CreateSphere([0, 0, 0], BALL_RADIUS)[1];
  HK.HP_Shape_SetMaterial(ballShape, pieceMaterial);
  HK.HP_Shape_SetDensity(ballShape, 1 / (4 / 3 * Math.PI * BALL_RADIUS ** 3));

  const footballImage = { bytes: await fetchBytes(FOOTBALL_URL), mimeType: 'image/png' };
  const grassImage = { bytes: await fetchBytes(GRASS_URL), mimeType: 'image/jpeg' };
  const glb = buildSceneGlb(dominoSpecs, ballSpecs, footballImage, grassImage);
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
          rm.setCastShadows(inst, false);
          rm.setReceiveShadows(inst, false);
          rm.setCulling(inst, false);
          inst.delete();
        }
      }
      resolve();
    }, () => {}, '');
  });

  // Match each node to its Filament entity + wireframe entity, then create its Havok body.
  for (let i = 0; i < dominoSpecs.length; i++) {
    const entity = asset.getEntitiesByName('domino' + i)[0] || null;
    const wireframeEntity = asset.getEntitiesByName('dominoWireframe' + i)[0] || null;
    addDynamicBody(dominoShape, entity, wireframeEntity, dominoSpecs[i].position);
  }
  for (let i = 0; i < ballSpecs.length; i++) {
    const entity = asset.getEntitiesByName('ball' + i)[0] || null;
    const wireframeEntity = asset.getEntitiesByName('ballWireframe' + i)[0] || null;
    addDynamicBody(ballShape, entity, wireframeEntity, ballSpecs[i].position);
  }
  // Static wireframes don't move, but we still want them in the toggle set.
  for (let i = 0; i < 1; i++) {
    const ent = asset.getEntitiesByName('staticWireframe' + i)[0];
    if (ent) staticWireframeEntities.push(ent);
  }
  console.log('[Filament+Havok] bodies ready:', bodies.length, 'static wires:', staticWireframeEntities.length);

  // Reference view: eye (0, 10, 30) looking at the origin.
  const camTarget = [0, 0, 0];
  let camTheta  = 0;   // azimuth (rad)
  let camPhi    = Math.atan2(10, 30);   // elevation (rad)
  let camRadius = Math.hypot(10, 30);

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
