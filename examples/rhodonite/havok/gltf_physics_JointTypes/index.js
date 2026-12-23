import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const MODEL_URL = 'https://raw.githubusercontent.com/eoineoineoin/glTF_Physics/master/samples/JointTypes/JointTypes.glb';
const FIXED_TIMESTEP = 1 / 60;
const RESET_Y_THRESHOLD = -30;
const RESET_Y_THRESHOLD_TOP = 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];

// KHR_physics_rigid_bodies axis indices map to Havok ConstraintAxis:
//   linearAxes[i]  -> i       (LINEAR_X=0, LINEAR_Y=1, LINEAR_Z=2)
//   angularAxes[i] -> 3 + i   (ANGULAR_X=3, ANGULAR_Y=4, ANGULAR_Z=5)
const LINEAR_AXIS_BASE = 0;
const ANGULAR_AXIS_BASE = 3;

let HK, worldId, engine;
let showWireframe = true;

const physicsNodes = [];   // { entity, bodyId, isDynamic, initialPosition, initialRotation }
const dynamicNodes = [];
const debugEntities = [];  // wireframe collider indicators
const nodeIndexToBodyId = new Map();  // glTF node index -> Havok bodyId (for joint connections)
const parentOf = new Map();           // child node index -> parent node index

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

// Fetch the GLB and return both the JSON (for the physics extensions) and the BIN chunk
// (so we can read mesh vertex data for convex / mesh / compound colliders).
async function fetchGlb(url) {
  const response = await fetch(url);
  const data = await response.arrayBuffer();
  const header = new Uint32Array(data, 0, 3);
  if (header[0] !== 0x46546c67) {
    throw new Error('Invalid GLB header.');
  }
  let offset = 12;
  const decoder = new TextDecoder();
  let json = null;
  let bin = null;
  while (offset < data.byteLength) {
    const view = new DataView(data, offset, 8);
    const chunkLength = view.getUint32(0, true);
    const chunkType = view.getUint32(4, true);
    if (chunkType === 0x4e4f534a) {
      json = JSON.parse(decoder.decode(data.slice(offset + 8, offset + 8 + chunkLength)).replace(/\0+$/, ''));
    } else if (chunkType === 0x004e4942) {
      bin = new Uint8Array(data.slice(offset + 8, offset + 8 + chunkLength));
    }
    offset += 8 + chunkLength;
  }
  if (!json) throw new Error('GLB JSON chunk is missing.');
  return { json, bin };
}

const GLTF_COMPONENT_TYPE = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const GLTF_COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

// Read a glTF accessor (POSITION / indices) from the BIN chunk as a flat array.
function getAccessorData(json, bin, accessorIndex) {
  const accessor = json.accessors[accessorIndex];
  const bufferView = json.bufferViews[accessor.bufferView];
  const TypedArray = GLTF_COMPONENT_TYPE[accessor.componentType];
  const components = GLTF_COMPONENTS[accessor.type];
  const count = accessor.count;
  const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const byteStride = bufferView.byteStride || 0;
  const packedStride = TypedArray.BYTES_PER_ELEMENT * components;
  if (byteStride && byteStride !== packedStride) {
    const out = new TypedArray(count * components);
    const dataView = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    for (let i = 0; i < count; i++) {
      const src = byteOffset + i * byteStride;
      for (let c = 0; c < components; c++) {
        const at = src + c * TypedArray.BYTES_PER_ELEMENT;
        const dst = i * components + c;
        if (accessor.componentType === 5126) out[dst] = dataView.getFloat32(at, true);
        else if (accessor.componentType === 5125) out[dst] = dataView.getUint32(at, true);
        else if (accessor.componentType === 5123) out[dst] = dataView.getUint16(at, true);
        else if (accessor.componentType === 5122) out[dst] = dataView.getInt16(at, true);
        else if (accessor.componentType === 5121) out[dst] = dataView.getUint8(at);
        else out[dst] = dataView.getInt8(at);
      }
    }
    return out;
  }
  return new TypedArray(bin.buffer, bin.byteOffset + byteOffset, count * components);
}

// Merge a mesh's primitives into flat positions[] and indices[] (object space).
function getMeshGeometry(json, bin, meshIndex) {
  const meshDef = json.meshes[meshIndex];
  if (!meshDef) return null;
  const positions = [];
  const indices = [];
  let vertexOffset = 0;
  for (const primitive of meshDef.primitives) {
    if (primitive.attributes.POSITION === undefined) continue;
    const pos = getAccessorData(json, bin, primitive.attributes.POSITION);
    for (let i = 0; i < pos.length; i++) positions.push(pos[i]);
    if (primitive.indices !== undefined) {
      const idx = getAccessorData(json, bin, primitive.indices);
      for (let i = 0; i < idx.length; i++) indices.push(idx[i] + vertexOffset);
    } else {
      const vCount = pos.length / 3;
      for (let i = 0; i + 2 < vCount; i += 3) indices.push(vertexOffset + i, vertexOffset + i + 1, vertexOffset + i + 2);
    }
    vertexOffset += pos.length / 3;
  }
  return { positions, indices };
}

// --- Minimal 4x4 matrix helpers (column-major) for compound child world transforms ---
function mat4FromTRS(t, r, s) {
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[0], sy = s[1], sz = s[2];
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}
function mat4Multiply(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[0 * 4 + r] * b[c * 4 + 0] + a[1 * 4 + r] * b[c * 4 + 1] + a[2 * 4 + r] * b[c * 4 + 2] + a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
function mat4Invert(m) {
  const inv = new Array(16);
  inv[0] = m[5]*m[10]*m[15]-m[5]*m[11]*m[14]-m[9]*m[6]*m[15]+m[9]*m[7]*m[14]+m[13]*m[6]*m[11]-m[13]*m[7]*m[10];
  inv[4] = -m[4]*m[10]*m[15]+m[4]*m[11]*m[14]+m[8]*m[6]*m[15]-m[8]*m[7]*m[14]-m[12]*m[6]*m[11]+m[12]*m[7]*m[10];
  inv[8] = m[4]*m[9]*m[15]-m[4]*m[11]*m[13]-m[8]*m[5]*m[15]+m[8]*m[7]*m[13]+m[12]*m[5]*m[11]-m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14]+m[4]*m[10]*m[13]+m[8]*m[5]*m[14]-m[8]*m[6]*m[13]-m[12]*m[5]*m[10]+m[12]*m[6]*m[9];
  inv[1] = -m[1]*m[10]*m[15]+m[1]*m[11]*m[14]+m[9]*m[2]*m[15]-m[9]*m[3]*m[14]-m[13]*m[2]*m[11]+m[13]*m[3]*m[10];
  inv[5] = m[0]*m[10]*m[15]-m[0]*m[11]*m[14]-m[8]*m[2]*m[15]+m[8]*m[3]*m[14]+m[12]*m[2]*m[11]-m[12]*m[3]*m[10];
  inv[9] = -m[0]*m[9]*m[15]+m[0]*m[11]*m[13]+m[8]*m[1]*m[15]-m[8]*m[3]*m[13]-m[12]*m[1]*m[11]+m[12]*m[3]*m[9];
  inv[13] = m[0]*m[9]*m[14]-m[0]*m[10]*m[13]-m[8]*m[1]*m[14]+m[8]*m[2]*m[13]+m[12]*m[1]*m[10]-m[12]*m[2]*m[9];
  inv[2] = m[1]*m[6]*m[15]-m[1]*m[7]*m[14]-m[5]*m[2]*m[15]+m[5]*m[3]*m[14]+m[13]*m[2]*m[7]-m[13]*m[3]*m[6];
  inv[6] = -m[0]*m[6]*m[15]+m[0]*m[7]*m[14]+m[4]*m[2]*m[15]-m[4]*m[3]*m[14]-m[12]*m[2]*m[7]+m[12]*m[3]*m[6];
  inv[10] = m[0]*m[5]*m[15]-m[0]*m[7]*m[13]-m[4]*m[1]*m[15]+m[4]*m[3]*m[13]+m[12]*m[1]*m[7]-m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14]+m[0]*m[6]*m[13]+m[4]*m[1]*m[14]-m[4]*m[2]*m[13]-m[12]*m[1]*m[6]+m[12]*m[2]*m[5];
  inv[3] = -m[1]*m[6]*m[11]+m[1]*m[7]*m[10]+m[5]*m[2]*m[11]-m[5]*m[3]*m[10]-m[9]*m[2]*m[7]+m[9]*m[3]*m[6];
  inv[7] = m[0]*m[6]*m[11]-m[0]*m[7]*m[10]-m[4]*m[2]*m[11]+m[4]*m[3]*m[10]+m[8]*m[2]*m[7]-m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11]+m[0]*m[7]*m[9]+m[4]*m[1]*m[11]-m[4]*m[3]*m[9]-m[8]*m[1]*m[7]+m[8]*m[3]*m[5];
  inv[15] = m[0]*m[5]*m[10]-m[0]*m[6]*m[9]-m[4]*m[1]*m[10]+m[4]*m[2]*m[9]+m[8]*m[1]*m[6]-m[8]*m[2]*m[5];
  let det = m[0]*inv[0]+m[1]*inv[4]+m[2]*inv[8]+m[3]*inv[12];
  if (det === 0) return null;
  det = 1.0 / det;
  for (let i = 0; i < 16; i++) inv[i] *= det;
  return inv;
}
// Decompose a matrix into translation, rotation quaternion, scale.
function mat4Decompose(m) {
  const t = [m[12], m[13], m[14]];
  let sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[4], m[5], m[6]);
  const sz = Math.hypot(m[8], m[9], m[10]);
  const det = m[0]*(m[5]*m[10]-m[6]*m[9]) - m[4]*(m[1]*m[10]-m[2]*m[9]) + m[8]*(m[1]*m[6]-m[2]*m[5]);
  if (det < 0) sx = -sx;
  const r00 = m[0]/sx, r01 = m[4]/sy, r02 = m[8]/sz;
  const r10 = m[1]/sx, r11 = m[5]/sy, r12 = m[9]/sz;
  const r20 = m[2]/sx, r21 = m[6]/sy, r22 = m[10]/sz;
  const tr = r00 + r11 + r22;
  let qx, qy, qz, qw;
  if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; qw = 0.25*S; qx = (r21-r12)/S; qy = (r02-r20)/S; qz = (r10-r01)/S; }
  else if (r00 > r11 && r00 > r22) { const S = Math.sqrt(1+r00-r11-r22)*2; qw = (r21-r12)/S; qx = 0.25*S; qy = (r01+r10)/S; qz = (r02+r20)/S; }
  else if (r11 > r22) { const S = Math.sqrt(1+r11-r00-r22)*2; qw = (r02-r20)/S; qx = (r01+r10)/S; qy = 0.25*S; qz = (r12+r21)/S; }
  else { const S = Math.sqrt(1+r22-r00-r11)*2; qw = (r10-r01)/S; qx = (r02+r20)/S; qy = (r12+r21)/S; qz = 0.25*S; }
  return { t, r: [qx, qy, qz, qw], s: [sx, sy, sz] };
}
// World matrix per node (compose parent * local over the scene hierarchy).
function computeWorldMatrices(json) {
  const world = new Map();
  const localOf = (nd) => mat4FromTRS(nd.translation || [0, 0, 0], nd.rotation || [0, 0, 0, 1], nd.scale || [1, 1, 1]);
  const visit = (nodeIndex, parentMatrix) => {
    const nd = json.nodes[nodeIndex];
    const m = mat4Multiply(parentMatrix, localOf(nd));
    world.set(nodeIndex, m);
    for (const c of (nd.children || [])) visit(c, m);
  };
  const scene = json.scenes[json.scene || 0];
  for (const ni of (scene.nodes || [])) visit(ni, mat4FromTRS([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]));
  return world;
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
// Quaternion [x,y,z,w] orienting a camera at `eye` to look at `target` (camera looks down -Z, up = +Y).
function lookAtQuaternion(eye, target, up) {
  const fz = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  let fx = normalize(cross(up, fz));
  if (!isFinite(fx[0])) fx = [1, 0, 0];
  const fy = cross(fz, fx);
  const m00 = fx[0], m10 = fx[1], m20 = fx[2];
  const m01 = fy[0], m11 = fy[1], m21 = fy[2];
  const m02 = fz[0], m12 = fz[1], m22 = fz[2];
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2; w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  return [x, y, z, w];
}

function initPhysics() {
  const worldRes = HK.HP_World_Create();
  checkResult(worldRes[0], 'HP_World_Create');
  worldId = worldRes[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');
}

function createImplicitShape(shapeDef, scale) {
  const sx = Math.abs(scale[0]);
  const sy = Math.abs(scale[1]);
  const sz = Math.abs(scale[2]);

  if (shapeDef.type === 'box' && shapeDef.box) {
    const s = shapeDef.box.size || [1, 1, 1];
    const size = [Math.abs(s[0] * sx), Math.abs(s[1] * sy), Math.abs(s[2] * sz)];
    const res = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
    checkResult(res[0], 'HP_Shape_CreateBox');
    return { shapeId: res[1], size, shapeType: 'box' };
  }

  if (shapeDef.type === 'sphere' && shapeDef.sphere) {
    const baseR = shapeDef.sphere.radius !== undefined ? shapeDef.sphere.radius : 0.5;
    const r = Math.max(Math.abs(baseR * Math.max(sx, sy, sz)), 0.0001);
    const res = HK.HP_Shape_CreateSphere([0, 0, 0], r);
    checkResult(res[0], 'HP_Shape_CreateSphere');
    return { shapeId: res[1], size: [r * 2, r * 2, r * 2], shapeType: 'sphere' };
  }

  if (shapeDef.type === 'capsule' && shapeDef.capsule) {
    const cd = shapeDef.capsule;
    const rTop = cd.radiusTop !== undefined ? cd.radiusTop : 0.5;
    const rBot = cd.radiusBottom !== undefined ? cd.radiusBottom : 0.5;
    const h = cd.height !== undefined ? cd.height : 1.0;
    const r = Math.max(((rTop + rBot) * 0.5) * Math.max(sx, sz), 0.0001);
    const shaftH = Math.max(h * sy * 0.5, 0);
    const res = HK.HP_Shape_CreateCapsule([0, -shaftH, 0], [0, shaftH, 0], r);
    checkResult(res[0], 'HP_Shape_CreateCapsule');
    return { shapeId: res[1], size: [r * 2, shaftH * 2 + r * 2, r * 2], shapeType: 'capsule' };
  }

  if (shapeDef.type === 'cylinder' && shapeDef.cylinder) {
    const cd = shapeDef.cylinder;
    const rTop = cd.radiusTop !== undefined ? cd.radiusTop : 0.5;
    const rBot = cd.radiusBottom !== undefined ? cd.radiusBottom : 0.5;
    const h = cd.height !== undefined ? cd.height : 1.0;
    const r = Math.max(Math.max(rTop, rBot) * Math.max(sx, sz), 0.0001);
    const hh = Math.max(h * sy * 0.5, 0.0001);
    let shapeId;
    if (typeof HK.HP_Shape_CreateCylinder === 'function') {
      const res = HK.HP_Shape_CreateCylinder([0, -hh, 0], [0, hh, 0], r);
      checkResult(res[0], 'HP_Shape_CreateCylinder');
      shapeId = res[1];
    } else {
      const res = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [r * 2, hh * 2, r * 2]);
      checkResult(res[0], 'HP_Shape_CreateBox (cylinder fallback)');
      shapeId = res[1];
    }
    return { shapeId, size: [r * 2, hh * 2, r * 2], shapeType: 'cylinder' };
  }

  return null;
}

function createBoxShape(size) {
  const safe = [Math.max(size[0], 0.05), Math.max(size[1], 0.05), Math.max(size[2], 0.05)];
  const res = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, safe);
  checkResult(res[0], 'HP_Shape_CreateBox (aabb)');
  return { shapeId: res[1], size: safe, shapeType: 'box' };
}

// Convex hull / triangle mesh collider from glTF mesh geometry (positions/indices in object
// space), scaled by the node's world scale. Returns the shape plus the scaled positions/indices
// (reused for the debug wireframe) and the local AABB.
function createMeshShape(geometry, scale, isConvex, isDynamic) {
  if (!geometry || geometry.positions.length === 0) return null;
  const sx = scale[0], sy = scale[1], sz = scale[2];
  const positions = new Float32Array(geometry.positions.length);
  for (let i = 0; i < geometry.positions.length; i += 3) {
    positions[i] = geometry.positions[i] * sx;
    positions[i + 1] = geometry.positions[i + 1] * sy;
    positions[i + 2] = geometry.positions[i + 2] * sz;
  }
  const numVertices = positions.length / 3;

  let indices = geometry.indices.slice();
  // Triangle meshes are one-sided; add reversed winding for static colliders so both faces collide.
  if (!isConvex && !isDynamic) {
    const base = indices.length;
    for (let i = 0; i + 2 < base; i += 3) indices.push(indices[i], indices[i + 2], indices[i + 1]);
  }

  let shapeId = null;
  if (typeof HK._malloc === 'function' && HK.HEAPU8) {
    const posOffset = HK._malloc(positions.length * 4);
    new Float32Array(HK.HEAPU8.buffer, posOffset, positions.length).set(positions);
    try {
      if (isConvex) {
        const r = HK.HP_Shape_CreateConvexHull(posOffset, numVertices);
        checkResult(r[0], 'HP_Shape_CreateConvexHull');
        shapeId = r[1];
      } else {
        const idx = new Uint32Array(indices);
        const triOffset = HK._malloc(idx.length * 4);
        new Int32Array(HK.HEAPU8.buffer, triOffset, idx.length).set(new Int32Array(idx.buffer));
        try {
          const r = HK.HP_Shape_CreateMesh(posOffset, numVertices, triOffset, idx.length / 3);
          checkResult(r[0], 'HP_Shape_CreateMesh');
          shapeId = r[1];
        } finally {
          HK._free(triOffset);
        }
      }
    } finally {
      HK._free(posOffset);
    }
  }
  if (!shapeId) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]); maxZ = Math.max(maxZ, positions[i + 2]);
  }
  const size = [maxX - minX, maxY - minY, maxZ - minZ];
  const volume = Math.max(size[0] * size[1] * size[2], 0.0001);

  if (isDynamic) {
    const mp = HK.HP_Shape_BuildMassProperties(shapeId);
    if (mp && mp[1]) { /* mass set on the body via createBody */ }
  }

  return { shapeId, size, shapeType: 'mesh', volume, positions, scaledIndices: geometry.indices };
}

// KHR_physics_rigid_bodies motion: override the shape-derived mass properties with the
// glTF values. Spec: mass=0 means infinite mass; an inertiaDiagonal component of 0 means
// that axis is locked. Havok handles those zeros directly. The mass-properties tuple from
// HP_Body_GetMassProperties is [centerOfMass(vec3), mass(scalar), inertiaDiagonal(vec3),
// inertiaOrientation(vec4)] in some order, so probe by slot shape rather than fixed index.
function applyMotionMassProperties(bodyId, motionDef) {
  if (!motionDef || typeof HK.HP_Body_GetMassProperties !== 'function') return;
  const hasMass = motionDef.mass !== undefined;
  const hasInertiaDiagonal = Array.isArray(motionDef.inertiaDiagonal);
  const hasInertiaOrientation = Array.isArray(motionDef.inertiaOrientation);
  const hasCenterOfMass = Array.isArray(motionDef.centerOfMass);
  if (!hasMass && !hasInertiaDiagonal && !hasInertiaOrientation && !hasCenterOfMass) return;

  const mpResult = HK.HP_Body_GetMassProperties(bodyId);
  checkResult(mpResult[0], 'HP_Body_GetMassProperties');
  const mp = mpResult[1];
  if (!Array.isArray(mp)) return;

  let changed = false;
  let vec3Count = 0;
  for (let i = 0; i < mp.length; i++) {
    const slot = mp[i];
    if (!Array.isArray(slot)) {
      if (hasMass) { mp[i] = motionDef.mass; changed = true; }
      continue;
    }
    if (slot.length === 4 && hasInertiaOrientation) {
      slot[0] = motionDef.inertiaOrientation[0]; slot[1] = motionDef.inertiaOrientation[1];
      slot[2] = motionDef.inertiaOrientation[2]; slot[3] = motionDef.inertiaOrientation[3];
      changed = true; continue;
    }
    if (slot.length === 3) {
      if (vec3Count === 0 && hasCenterOfMass) {
        slot[0] = motionDef.centerOfMass[0]; slot[1] = motionDef.centerOfMass[1]; slot[2] = motionDef.centerOfMass[2];
        changed = true;
      } else if (vec3Count === 1 && hasInertiaDiagonal) {
        slot[0] = motionDef.inertiaDiagonal[0]; slot[1] = motionDef.inertiaDiagonal[1]; slot[2] = motionDef.inertiaDiagonal[2];
        changed = true;
      }
      vec3Count++;
    }
  }
  if (changed) {
    checkResult(HK.HP_Body_SetMassProperties(bodyId, mp), 'HP_Body_SetMassProperties override');
  }
}

// motionDef present => dynamic/kinematic body: build mass from the shape, apply the glTF motion
// overrides (mass / inertia / center of mass / gravityFactor / initial velocities). motionDef
// null => static body (no mass).
function createBody(shapeId, motionType, position, rotation, motionDef) {
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, shapeId);
  HK.HP_Body_SetMotionType(bodyId, motionType);
  if (motionDef) {
    const mRes = HK.HP_Shape_BuildMassProperties(shapeId);
    checkResult(mRes[0], 'HP_Shape_BuildMassProperties');
    HK.HP_Body_SetMassProperties(bodyId, mRes[1]);
    applyMotionMassProperties(bodyId, motionDef);

    if (motionDef.gravityFactor !== undefined && typeof HK.HP_Body_SetGravityFactor === 'function') {
      checkResult(HK.HP_Body_SetGravityFactor(bodyId, motionDef.gravityFactor), 'HP_Body_SetGravityFactor');
    }
    if (Array.isArray(motionDef.linearVelocity) && typeof HK.HP_Body_SetLinearVelocity === 'function') {
      checkResult(HK.HP_Body_SetLinearVelocity(bodyId, motionDef.linearVelocity), 'HP_Body_SetLinearVelocity');
    }
    if (Array.isArray(motionDef.angularVelocity) && typeof HK.HP_Body_SetAngularVelocity === 'function') {
      checkResult(HK.HP_Body_SetAngularVelocity(bodyId, motionDef.angularVelocity), 'HP_Body_SetAngularVelocity');
    }
  }
  HK.HP_Body_SetPosition(bodyId, position);
  HK.HP_Body_SetOrientation(bodyId, rotation);
  HK.HP_World_AddBody(worldId, bodyId, false);
  return bodyId;
}

// --- Joints / constraints (KHR_physics_rigid_bodies physicsJoints) ---
function quatInvert(q) { return [-q[0], -q[1], -q[2], q[3]]; } // unit quaternion conjugate
function quatMulVec3(q, v) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const ix = w * v[0] + y * v[2] - z * v[1];
  const iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0];
  const iw = -x * v[0] - y * v[1] - z * v[2];
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
}
function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

function getHKAxisMode(mode) {
  const m = HK.ConstraintAxisLimitMode;
  if (mode === 'FREE') return m ? (m.FREE ?? 0) : 0;
  if (mode === 'LIMITED') return m ? (m.LIMITED ?? 1) : 1;
  return m ? (m.LOCKED ?? 2) : 2;
}
function getHKMotorType(type) {
  const t = HK.ConstraintMotorType;
  if (type === 'VELOCITY') return t ? (t.VELOCITY ?? 1) : 1;
  if (type === 'POSITION') return t ? (t.POSITION ?? 2) : 2;
  return 0;
}

// Resolve a Havok ConstraintAxis enum value (LINEAR_X..ANGULAR_Z) from the runtime enum, with a
// numeric fallback. Using the real enum avoids guessing the axis ordering.
function getHKAxis(isAngular, index) {
  const A = HK.ConstraintAxis;
  if (A) {
    const v = isAngular
      ? [A.ANGULAR_X, A.ANGULAR_Y, A.ANGULAR_Z][index]
      : [A.LINEAR_X, A.LINEAR_Y, A.LINEAR_Z][index];
    if (v !== undefined && v !== null) return v;
  }
  return (isAngular ? ANGULAR_AXIS_BASE : LINEAR_AXIS_BASE) + index;
}
function allHKAxes() {
  const A = HK.ConstraintAxis;
  if (A) return [A.LINEAR_X, A.LINEAR_Y, A.LINEAR_Z, A.ANGULAR_X, A.ANGULAR_Y, A.ANGULAR_Z];
  return [0, 1, 2, 3, 4, 5];
}

// Translate a glTF joint definition (limits + drives) into Havok per-axis constraint settings.
function configureConstraintAxes(constraintId, jointDef) {
  if (!jointDef || typeof HK.HP_Constraint_SetAxisMode !== 'function') return;
  const FREE = getHKAxisMode('FREE');
  const LIMITED = getHKAxisMode('LIMITED');
  const LOCKED = getHKAxisMode('LOCKED');

  for (const axis of allHKAxes()) HK.HP_Constraint_SetAxisMode(constraintId, axis, FREE);

  for (const limit of (jointDef.limits || [])) {
    const axisIndices = limit.linearAxes
      ? limit.linearAxes.map(a => getHKAxis(false, a))
      : (limit.angularAxes || []).map(a => getHKAxis(true, a));
    const min = limit.min ?? 0;
    const max = limit.max ?? 0;
    for (const axis of axisIndices) {
      if (min === 0 && max === 0) {
        HK.HP_Constraint_SetAxisMode(constraintId, axis, LOCKED);
      } else {
        HK.HP_Constraint_SetAxisMode(constraintId, axis, LIMITED);
        if (typeof HK.HP_Constraint_SetAxisMinLimit === 'function') HK.HP_Constraint_SetAxisMinLimit(constraintId, axis, min);
        if (typeof HK.HP_Constraint_SetAxisMaxLimit === 'function') HK.HP_Constraint_SetAxisMaxLimit(constraintId, axis, max);
      }
      if (limit.stiffness !== undefined && typeof HK.HP_Constraint_SetAxisStiffness === 'function') HK.HP_Constraint_SetAxisStiffness(constraintId, axis, limit.stiffness);
      if (limit.damping !== undefined && typeof HK.HP_Constraint_SetAxisDamping === 'function') HK.HP_Constraint_SetAxisDamping(constraintId, axis, limit.damping);
    }
  }

  for (const drive of (jointDef.drives || [])) {
    const axis = getHKAxis(drive.type === 'angular', drive.axis);
    const hasSpring = drive.stiffness !== undefined && drive.stiffness > 0;
    const hasPosTarget = drive.positionTarget !== undefined && drive.positionTarget !== 0;
    const hasVelTarget = drive.velocityTarget !== undefined && drive.velocityTarget !== 0;
    if (typeof HK.HP_Constraint_SetAxisMotorType !== 'function') continue;

    let motorType;
    if (hasSpring && hasPosTarget) motorType = getHKMotorType('POSITION');
    else if (hasVelTarget || (drive.damping !== undefined && drive.damping > 0)) motorType = getHKMotorType('VELOCITY');
    else continue;

    HK.HP_Constraint_SetAxisMotorType(constraintId, axis, motorType);
    const target = motorType === getHKMotorType('POSITION') ? (drive.positionTarget ?? 0) : (drive.velocityTarget ?? 0);
    if (typeof HK.HP_Constraint_SetAxisMotorTarget === 'function') HK.HP_Constraint_SetAxisMotorTarget(constraintId, axis, target);
    if (hasSpring && typeof HK.HP_Constraint_SetAxisStiffness === 'function') HK.HP_Constraint_SetAxisStiffness(constraintId, axis, drive.stiffness);
    if (drive.damping !== undefined && typeof HK.HP_Constraint_SetAxisDamping === 'function') HK.HP_Constraint_SetAxisDamping(constraintId, axis, drive.damping);
    if (typeof HK.HP_Constraint_SetAxisMotorMaxForce === 'function') HK.HP_Constraint_SetAxisMotorMaxForce(constraintId, axis, 1000);
  }
}

// Walk up the node hierarchy (including the node itself) to the nearest node that owns a body.
function resolveAncestorBody(nodeIndex) {
  let idx = nodeIndex;
  while (idx !== undefined) {
    if (nodeIndexToBodyId.has(idx)) return nodeIndexToBodyId.get(idx);
    idx = parentOf.get(idx);
  }
  return undefined;
}

// Create a constraint between two bodies, anchored at the joint node's world frame.
function setupJoint(jointWorldMat, parentBodyId, childBodyId, jointDef, enableCollision) {
  if (typeof HK.HP_Constraint_Create !== 'function') {
    console.warn('[JointTypes] HP_Constraint_Create is not available in this Havok build');
    return false;
  }
  const created = HK.HP_Constraint_Create();
  if (!created) return false;
  const rc = enumToNumber(created[0]);
  const ok = enumToNumber(HK.Result.RESULT_OK);
  if (!Number.isNaN(rc) && !Number.isNaN(ok) && rc !== ok) {
    console.warn('[JointTypes] HP_Constraint_Create returned', created[0]);
    return false;
  }
  const constraintId = created[1];

  HK.HP_Constraint_SetParentBody(constraintId, parentBodyId);
  HK.HP_Constraint_SetChildBody(constraintId, childBodyId);

  const jdec = mat4Decompose(jointWorldMat);
  const jPos = jdec.t;
  const jQuat = jdec.r;

  // Express the joint frame (pivot + main/perp axes) in each body's local space.
  const [, pPos] = HK.HP_Body_GetPosition(parentBodyId);
  const [, pOri] = HK.HP_Body_GetOrientation(parentBodyId);
  const pInv = quatInvert([pOri[0], pOri[1], pOri[2], pOri[3]]);
  HK.HP_Constraint_SetAnchorInParent(constraintId,
    quatMulVec3(pInv, vecSub(jPos, [pPos[0], pPos[1], pPos[2]])),
    quatMulVec3(pInv, quatMulVec3(jQuat, [1, 0, 0])),
    quatMulVec3(pInv, quatMulVec3(jQuat, [0, 1, 0]))
  );

  const [, cPos] = HK.HP_Body_GetPosition(childBodyId);
  const [, cOri] = HK.HP_Body_GetOrientation(childBodyId);
  const cInv = quatInvert([cOri[0], cOri[1], cOri[2], cOri[3]]);
  HK.HP_Constraint_SetAnchorInChild(constraintId,
    quatMulVec3(cInv, vecSub(jPos, [cPos[0], cPos[1], cPos[2]])),
    quatMulVec3(cInv, quatMulVec3(jQuat, [1, 0, 0])),
    quatMulVec3(cInv, quatMulVec3(jQuat, [0, 1, 0]))
  );

  configureConstraintAxes(constraintId, jointDef);

  if (typeof HK.HP_Constraint_SetCollisionsEnabled === 'function') HK.HP_Constraint_SetCollisionsEnabled(constraintId, enableCollision === true);
  if (typeof HK.HP_Constraint_SetEnabled === 'function') HK.HP_Constraint_SetEnabled(constraintId, true);
  return true;
}

// Read the world-space AABB { size, center } of an entity (including its descendants).
function getEntityAABB(entity) {
  try {
    const sg = entity.getSceneGraph();
    let aabb = sg.worldMergedAABB;
    if (!aabb && typeof sg.getWorldAABB === 'function') aabb = sg.getWorldAABB();
    if (!aabb) return null;
    const minP = typeof aabb.minPoint === 'function' ? aabb.minPoint() : aabb.minPoint;
    const maxP = typeof aabb.maxPoint === 'function' ? aabb.maxPoint() : aabb.maxPoint;
    if (!minP || !maxP) return null;
    const size = [maxP.x - minP.x, maxP.y - minP.y, maxP.z - minP.z];
    const center = [(minP.x + maxP.x) * 0.5, (minP.y + maxP.y) * 0.5, (minP.z + maxP.z) * 0.5];
    if (!isFinite(size[0]) || !isFinite(size[1]) || !isFinite(size[2])) return null;
    return { size, center };
  } catch (e) {
    return null;
  }
}

// Merge the world-space AABBs of all model entities to frame the camera on the whole scene.
function getSceneAABB(entities) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const entity of entities) {
    const aabb = getEntityAABB(entity);
    if (!aabb) continue;
    const [sx, sy, sz] = aabb.size;
    const [cx, cy, cz] = aabb.center;
    minX = Math.min(minX, cx - sx / 2); maxX = Math.max(maxX, cx + sx / 2);
    minY = Math.min(minY, cy - sy / 2); maxY = Math.max(maxY, cy + sy / 2);
    minZ = Math.min(minZ, cz - sz / 2); maxZ = Math.max(maxZ, cz + sz / 2);
  }
  if (!isFinite(minX)) return null;
  return {
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}

// Draw the collider wireframe slightly larger than the collider: the wireframe pass is
// depth-tested, and at the exact size the visual mesh would swallow the lines.
const DEBUG_SCALE = 1.03;
// A mesh collider is moved out along its normals instead, by what a 1 m box's faces move.
const DEBUG_MESH_OUTSET = (DEBUG_SCALE - 1) / 2;
const DEBUG_MESH_MIN_EDGE = 0.1;
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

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

// A capsule along Y: two rings joined by four side lines, plus two arcs over each end cap.
// With caps = false it is a cylinder of that height.
function capsuleLinePoints(radius, height, caps = true, segments = 24) {
  const points = [];
  const hh = height / 2;
  for (const y of [-hh, hh]) {
    for (let i = 0; i < segments; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2;
        points.push(Math.cos(t) * radius, y, Math.sin(t) * radius);
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI * 2, x = Math.cos(t) * radius, z = Math.sin(t) * radius;
    points.push(x, -hh, z, x, hh, z);
  }
  if (!caps) return points;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < segments / 2; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2;
        points.push(Math.cos(t) * radius, sign * (hh + Math.sin(t) * radius), 0);
      }
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2;
        points.push(0, sign * (hh + Math.sin(t) * radius), Math.cos(t) * radius);
      }
    }
  }
  return points;
}

// The edges of a triangle mesh, each one once, moved out along the vertex normals by `outset`.
// (Scaling a mesh about its origin would not move every face outwards.)
function meshEdgeLinePoints(positions, indices, outset) {
  // Vertices at the same position are welded, so a hard edge gets one line and one normal.
  const welded = new Map();
  const ids = [];
  for (let i = 0; i < positions.length; i += 3) {
    const key = Math.round(positions[i] * 1e4) + ',' + Math.round(positions[i + 1] * 1e4) + ',' + Math.round(positions[i + 2] * 1e4);
    if (!welded.has(key)) welded.set(key, { p: [positions[i], positions[i + 1], positions[i + 2]], n: [0, 0, 0] });
    ids.push(key);
  }
  const edges = new Map();
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const tri = [ids[indices[i]], ids[indices[i + 1]], ids[indices[i + 2]]];
    const [a, b, c] = tri.map((key) => welded.get(key).p);
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const faceNormal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    for (let k = 0; k < 3; k++) {
      const n = welded.get(tri[k]).n;
      n[0] += faceNormal[0]; n[1] += faceNormal[1]; n[2] += faceNormal[2];
      const from = tri[k], to = tri[(k + 1) % 3];
      if (from !== to) edges.set(from < to ? from + '|' + to : to + '|' + from, [from, to]);
    }
  }
  const points = [];
  for (const edge of edges.values()) {
    for (const key of edge) {
      const { p, n } = welded.get(key);
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      points.push(p[0] + (n[0] / len) * outset, p[1] + (n[1] / len) * outset, p[2] + (n[2] / len) * outset);
    }
  }
  return points;
}

// The 12 edges of the bounding box of a set of positions, grown by `outset` on every side.
function boundsLinePoints(positions, outset) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  const points = boxLinePoints(max[0] - min[0] + outset * 2, max[1] - min[1] + outset * 2, max[2] - min[2] + outset * 2);
  for (let i = 0; i < points.length; i++) points[i] += (min[i % 3] + max[i % 3]) / 2;
  return points;
}

function makeDebugBox(size, mat) {
  const entity = makeLineEntity(boxLinePoints(), mat);
  entity.getTransform().localScale = Rn.Vector3.fromCopyArray([
    Math.max(size[0], 0.02) * DEBUG_SCALE,
    Math.max(size[1], 0.02) * DEBUG_SCALE,
    Math.max(size[2], 0.02) * DEBUG_SCALE
  ]);
  return entity;
}

// Convex / triangle-mesh / compound-child collider: the edges of its triangles. Where the
// triangles are too small to read as lines (mean edge under DEBUG_MESH_MIN_EDGE), the outline
// is the bounding box of the mesh instead.
function makeWireframeMesh(positions, indices, mat) {
  let points = meshEdgeLinePoints(positions, indices, DEBUG_MESH_OUTSET);
  let length = 0;
  for (let i = 0; i < points.length; i += 6) {
    length += Math.hypot(points[i + 3] - points[i], points[i + 4] - points[i + 1], points[i + 5] - points[i + 2]);
  }
  if (length / (points.length / 6) < DEBUG_MESH_MIN_EDGE) points = boundsLinePoints(positions, DEBUG_MESH_OUTSET);
  return makeLineEntity(points, mat);
}

function createDebugEntity(shapeResult, color) {
  const mat = makeDebugMaterial(color);
  const type = shapeResult.shapeType;
  let entity;
  if (type === 'mesh' && shapeResult.positions && shapeResult.scaledIndices) {
    // Convex / triangle-mesh collider: draw the actual collider geometry as wireframe.
    try {
      entity = makeWireframeMesh(shapeResult.positions, shapeResult.scaledIndices, mat);
    } catch (e) {
      console.warn('[JointTypes] mesh wireframe failed, using box:', e);
      entity = makeDebugBox(shapeResult.size, mat);
    }
  } else if (type === 'sphere') {
    const r = Math.max(shapeResult.size[0] * 0.5, 0.01) * DEBUG_SCALE;
    entity = makeLineEntity(sphereLinePoints(r), mat);
  } else if (type === 'capsule' || type === 'cylinder') {
    // size is [diameter, total height, diameter]; a capsule's rings sit where its end caps start.
    const r = Math.max(shapeResult.size[0] * 0.5, 0.01);
    const isCapsule = type === 'capsule';
    const h = Math.max(isCapsule ? shapeResult.size[1] - shapeResult.size[0] : shapeResult.size[1], 0.01);
    entity = makeLineEntity(capsuleLinePoints(r, h, isCapsule), mat);
    entity.getTransform().localScale = Rn.Vector3.fromCopyArray([DEBUG_SCALE, DEBUG_SCALE, DEBUG_SCALE]);
  } else {
    // box / mesh / compound -> box (sized to the collider's bounding extent)
    entity = makeDebugBox(shapeResult.size, mat);
  }
  debugEntities.push(entity);
  return entity;
}

// Rhodonite's glTF importer also tries to bind the model's KHR_physics_rigid_bodies colliders to
// its own built-in Rapier backend, and warns that the backend is not initialised. This sample
// drives Havok itself, so those warnings are noise: raise Rhodonite's log level to Error just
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
  HK = await HavokPhysics();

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

  // Reference view: the camera authored in the model (yfov 0.4 rad), fixed.
  const cameraEntity = Rn.createCameraEntity(engine);
  const cameraComponent = cameraEntity.getCamera();
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 1000;
  cameraComponent.setFovyAndChangeFocalLength(22.92);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  const camEye = [0.45, 4.92, 15.3];
  const camTarget = [0.4, 2.78, -0.42];
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray(camEye);
  cameraEntity.localRotation = Rn.Quaternion.fromCopyArray(lookAtQuaternion(camEye, camTarget, [0, 1, 0]));

  // Light
  const lightEntity = Rn.createLightEntity(engine);
  const lightComponent = lightEntity.getLight();
  lightComponent.type = Rn.LightType.Directional;
  lightComponent.intensity = 2;
  lightEntity.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.PI / 4, -Math.PI / 4, 0]);

  // Load the glTF model (rendered as-is by Rhodonite).
  const [glb, gltfExpression] = await Promise.all([
    fetchGlb(MODEL_URL),
    importModel(engine, MODEL_URL, {
      defaultMaterialHelperArgumentArray: [{ makeOutputSrgb: false }],
    }),
  ]);
  const gltfJson = glb.json;
  const glbBin = glb.bin;

  // Model first (clears color + depth).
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

  // Map glTF nodes -> Rhodonite entities both by node index and by unique name
  // (climbing parents so group nodes are covered too).
  const nodeIndexToEntity = new Map();
  const nameToEntity = new Map();
  for (const entity of modelRenderPass.entities) {
    let cur = entity;
    while (cur) {
      const idx = cur.gltfNodeIndex;
      if (idx !== undefined && idx !== null && !nodeIndexToEntity.has(idx)) {
        nodeIndexToEntity.set(idx, cur);
      }
      const nm = cur.uniqueName;
      if (nm && !nameToEntity.has(nm)) {
        nameToEntity.set(nm, cur);
      }
      // Rhodonite appends a "_(NN)" suffix to disambiguate imported names; also index by the bare
      // name so glTF node names (Cube.001, ...) still resolve to their entity.
      if (nm) {
        const bare = nm.replace(/_\(\d+\)$/, '');
        if (bare !== nm && !nameToEntity.has(bare)) nameToEntity.set(bare, cur);
      }
      let parentSg = null;
      try {
        const sg = cur.getSceneGraph && cur.getSceneGraph();
        parentSg = sg ? sg.parent : null;
      } catch (e) { parentSg = null; }
      cur = parentSg && parentSg.entity ? parentSg.entity : null;
    }
  }

  const shapeDefs = gltfJson.extensions?.KHR_implicit_shapes?.shapes || [];
  const physicsJoints = (gltfJson.extensions?.KHR_physics_rigid_bodies?.physicsJoints) || [];
  const sceneNodeIndices = (gltfJson.scenes?.[gltfJson.scene || 0]?.nodes) || [];
  const worldMatrices = computeWorldMatrices(gltfJson);
  const processed = new Set();

  // child node index -> parent node index, for resolving joint connections by climbing ancestors.
  for (let i = 0; i < (gltfJson.nodes || []).length; i++) {
    for (const c of (gltfJson.nodes[i].children || [])) parentOf.set(c, i);
  }

  // Render one frame first so world matrices (for the compound bounding box) are ready.
  try { engine.process([expression]); } catch (e) {}


  // Build a collision shape from a collider geometry: implicit (box/sphere/capsule/cylinder)
  // or, for convex/mesh colliders, a convex hull / triangle mesh from the glTF mesh data.
  function buildShape(geomDef, scale, isDynamic) {
    if (geomDef.shape !== undefined && shapeDefs[geomDef.shape]) {
      return createImplicitShape(shapeDefs[geomDef.shape], scale);
    }
    let meshIndex = geomDef.mesh;
    if (meshIndex === undefined && geomDef.node !== undefined) meshIndex = gltfJson.nodes[geomDef.node]?.mesh;
    if (meshIndex === undefined || !glbBin) return null;
    const geo = getMeshGeometry(gltfJson, glbBin, meshIndex);
    return geo ? createMeshShape(geo, scale, !!geomDef.convexHull, isDynamic) : null;
  }

  // Collect descendant collider nodes (no motion of their own) for a compound body.
  function collectColliders(nodeIndex, out) {
    for (const c of (gltfJson.nodes[nodeIndex].children || [])) {
      const cd = gltfJson.nodes[c];
      const ce = cd?.extensions?.KHR_physics_rigid_bodies;
      if (ce?.motion) continue;
      if (ce?.collider?.geometry) { out.push(c); processed.add(c); }
      collectColliders(c, out);
    }
  }

  function makeNode(entity, bodyId, isDynamic, pos, rot) {
    const node = {
      entity, bodyId, isDynamic,
      initialPosition: [pos[0], pos[1], pos[2]],
      initialRotation: [rot[0], rot[1], rot[2], rot[3]],
    };
    physicsNodes.push(node);
    if (isDynamic) dynamicNodes.push(node);
    return node;
  }

  // Pass 1: compound bodies (a node with motion but no collider of its own; its descendant
  // collider nodes form a container shape).
  if (typeof HK.HP_Shape_CreateContainer === 'function') {
    for (const nodeIndex of sceneNodeIndices) {
      const nd = gltfJson.nodes[nodeIndex];
      const pe = nd?.extensions?.KHR_physics_rigid_bodies;
      if (!pe?.motion || pe.collider?.geometry) continue;

      const childIndices = [];
      collectColliders(nodeIndex, childIndices);
      if (childIndices.length === 0) continue;

      const containerRes = HK.HP_Shape_CreateContainer();
      checkResult(containerRes[0], 'HP_Shape_CreateContainer');
      const containerId = containerRes[1];

      const parentWorld = worldMatrices.get(nodeIndex);
      const parentDec = mat4Decompose(parentWorld);
      const parentInv = mat4Invert(parentWorld) || mat4FromTRS([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);

      const childDebug = [];
      for (const ci of childIndices) {
        const cgeom = gltfJson.nodes[ci].extensions.KHR_physics_rigid_bodies.collider.geometry;
        const childWorld = worldMatrices.get(ci);
        const childDec = mat4Decompose(childWorld);
        const cShape = buildShape(cgeom, childDec.s, false);
        if (!cShape) continue;
        const rel = mat4Decompose(mat4Multiply(parentInv, childWorld));
        HK.HP_Shape_AddChild(containerId, cShape.shapeId, [
          [rel.t[0], rel.t[1], rel.t[2]],
          [rel.r[0], rel.r[1], rel.r[2], rel.r[3]],
          [1, 1, 1],
        ]);
        // Debug: each child collider as its own wireframe, kept at its offset from the parent.
        const de = createDebugEntity(cShape, DEBUG_COLOR_DYNAMIC);
        childDebug.push({ entity: de, relMat: mat4FromTRS(rel.t, rel.r, [1, 1, 1]) });
      }

      const parentMotion = pe.motion;
      const motionType = parentMotion.isKinematic ? HK.MotionType.KINEMATIC : HK.MotionType.DYNAMIC;
      const bodyId = createBody(containerId, motionType, parentDec.t, parentDec.r, parentMotion);
      nodeIndexToBodyId.set(nodeIndex, bodyId);
      let entity = nodeIndexToEntity.get(nodeIndex) || (nd.name ? nameToEntity.get(nd.name) : null);
      const node = makeNode(entity, bodyId, true, parentDec.t, parentDec.r);
      node.initialLinearVelocity = Array.isArray(parentMotion.linearVelocity) ? parentMotion.linearVelocity.slice() : [0, 0, 0];
      node.initialAngularVelocity = Array.isArray(parentMotion.angularVelocity) ? parentMotion.angularVelocity.slice() : [0, 0, 0];
      node.childDebug = childDebug;
      processed.add(nodeIndex);
    }
  }

  // Pass 2: single-shape bodies.
  for (const nodeIndex of sceneNodeIndices) {
    if (processed.has(nodeIndex)) continue;
    const nodeDef = gltfJson.nodes[nodeIndex];
    const physicsExt = nodeDef?.extensions?.KHR_physics_rigid_bodies;
    const geometry = physicsExt?.collider?.geometry;
    if (!geometry) continue;

    const motion = physicsExt.motion || null;
    const isDynamic = !!motion;
    // Prefer name-based mapping: gltfNodeIndex is unreliable in this Rhodonite build, and the
    // JointTypes nodes have unique names (Cube, Cube.001, ...), so the name is the safer key.
    let entity = (nodeDef.name && nameToEntity.get(nodeDef.name)) || nodeIndexToEntity.get(nodeIndex);
    if (!entity) console.warn('[JointTypes] no entity for node', nodeIndex, JSON.stringify(nodeDef.name));

    const translation = nodeDef.translation || [0, 0, 0];
    const rotation = nodeDef.rotation || [0, 0, 0, 1];
    const scale = nodeDef.scale || [1, 1, 1];

    let bodyPosition = [translation[0], translation[1], translation[2]];
    let shapeResult = buildShape(geometry, scale, isDynamic);

    if (!shapeResult) {
      // Last-resort fallback if mesh data was unavailable.
      const aabb = entity ? getEntityAABB(entity) : null;
      if (aabb) {
        shapeResult = createBoxShape(aabb.size);
        if (!isDynamic) bodyPosition = aabb.center;
      } else {
        shapeResult = createBoxShape(isDynamic ? [1, 1, 1] : [40, 2, 40]);
      }
    }

    const motionType = isDynamic
      ? (motion.isKinematic ? HK.MotionType.KINEMATIC : HK.MotionType.DYNAMIC)
      : HK.MotionType.STATIC;
    const bodyId = createBody(shapeResult.shapeId, motionType, bodyPosition, rotation, motion);
    nodeIndexToBodyId.set(nodeIndex, bodyId);
    const node = makeNode(entity, bodyId, isDynamic, bodyPosition, rotation);
    if (isDynamic) {
      node.initialLinearVelocity = Array.isArray(motion.linearVelocity) ? motion.linearVelocity.slice() : [0, 0, 0];
      node.initialAngularVelocity = Array.isArray(motion.angularVelocity) ? motion.angularVelocity.slice() : [0, 0, 0];
    }

    if (isDynamic) {
      node.debugEntity = createDebugEntity(shapeResult, DEBUG_COLOR_DYNAMIC);
    } else {
      const staticDebug = createDebugEntity(shapeResult, DEBUG_COLOR_STATIC);
      staticDebug.getTransform().localPosition = Rn.Vector3.fromCopyArray(bodyPosition);
      staticDebug.getTransform().localRotation = Rn.Quaternion.fromCopyArray(rotation);
    }
  }

  // Joint pass: connect bodies with constraints. The joint node ("jointSpaceA") is a child of the
  // body that owns the joint; connectedNode ("jointSpaceB") is a child of the connected body — so
  // both are resolved by climbing to the nearest ancestor that owns a body.
  let jointsFound = 0, jointsCreated = 0;
  for (let nodeIndex = 0; nodeIndex < (gltfJson.nodes || []).length; nodeIndex++) {
    const jointExt = gltfJson.nodes[nodeIndex]?.extensions?.KHR_physics_rigid_bodies?.joint;
    if (!jointExt) continue;
    jointsFound++;
    const jointDef = physicsJoints[jointExt.joint];
    if (!jointDef) continue;

    const parentBodyId = resolveAncestorBody(nodeIndex);
    const childBodyId = resolveAncestorBody(jointExt.connectedNode);
    if (parentBodyId === undefined || childBodyId === undefined) {
      console.warn('[JointTypes] joint node', nodeIndex, 'missing parent/child body (parent=', parentBodyId, 'connectedNode=', jointExt.connectedNode, ')');
      continue;
    }
    const jointWorld = worldMatrices.get(nodeIndex);
    if (!jointWorld) continue;

    try {
      if (setupJoint(jointWorld, parentBodyId, childBodyId, jointDef, jointExt.enableCollision)) jointsCreated++;
    } catch (e) {
      console.warn('[JointTypes] setupJoint failed for node', nodeIndex, e);
    }
  }
  if (jointsCreated < jointsFound) {
    console.warn('[JointTypes] only', jointsCreated, 'of', jointsFound, 'joints created');
  }

  if (debugEntities.length > 0) {
    debugRenderPass.addEntities(debugEntities);
  }
  setWireframeVisible(showWireframe);

  // Physics step + transform sync.
  setInterval(() => {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    for (const node of dynamicNodes) {
      const [, p] = HK.HP_Body_GetPosition(node.bodyId);
      if (p[1] < RESET_Y_THRESHOLD || p[1] > RESET_Y_THRESHOLD_TOP) {
        HK.HP_Body_SetPosition(node.bodyId, node.initialPosition);
        HK.HP_Body_SetOrientation(node.bodyId, node.initialRotation);
        HK.HP_Body_SetLinearVelocity(node.bodyId, node.initialLinearVelocity || [0, 0, 0]);
        HK.HP_Body_SetAngularVelocity(node.bodyId, node.initialAngularVelocity || [0, 0, 0]);
      }
    }

    for (const node of physicsNodes) {
      if (!node.isDynamic) continue;
      const [, pos] = HK.HP_Body_GetPosition(node.bodyId);
      const [, ori] = HK.HP_Body_GetOrientation(node.bodyId);
      const v = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      const q = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);
      if (node.entity) {
        node.entity.getTransform().localPosition = v;
        node.entity.getTransform().localRotation = q;
      }
      if (node.debugEntity) {
        node.debugEntity.getTransform().localPosition = v;
        node.debugEntity.getTransform().localRotation = q;
      }
      // Compound: position each child collider wireframe at parentTransform * childOffset.
      if (node.childDebug) {
        const parentMat = mat4FromTRS([pos[0], pos[1], pos[2]], [ori[0], ori[1], ori[2], ori[3]], [1, 1, 1]);
        for (const cd of node.childDebug) {
          const dec = mat4Decompose(mat4Multiply(parentMat, cd.relMat));
          cd.entity.getTransform().localPosition = Rn.Vector3.fromCopyArray(dec.t);
          cd.entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray(dec.r);
        }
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
    try {
      entity.getSceneGraph().isVisible = visible;
    } catch (e) {}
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
