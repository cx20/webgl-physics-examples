import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import HavokPhysics from '@babylonjs/havok';

// ‥‥‥‥‥‥‥‥‥‥‥‥‥□□□
// ‥‥‥‥‥‥〓〓〓〓〓‥‥□□□
// ‥‥‥‥‥〓〓〓〓〓〓〓〓〓□□
// ‥‥‥‥‥■■■□□■□‥■■■
// ‥‥‥‥■□■□□□■□□■■■
// ‥‥‥‥■□■■□□□■□□□■
// ‥‥‥‥■■□□□□■■■■■‥
// ‥‥‥‥‥‥□□□□□□□■‥‥
// ‥‥■■■■■〓■■■〓■‥‥‥
// ‥■■■■■■■〓■■■〓‥‥■
// □□■■■■■■〓〓〓〓〓‥‥■
// □□□‥〓〓■〓〓□〓〓□〓■■
// ‥□‥■〓〓〓〓〓〓〓〓〓〓■■
// ‥‥■■■〓〓〓〓〓〓〓〓〓■■
// ‥■■■〓〓〓〓〓〓〓‥‥‥‥‥
// ‥■‥‥〓〓〓〓‥‥‥‥‥‥‥‥
const dataSet = [
    "無","無","無","無","無","無","無","無","無","無","無","無","無","肌","肌","肌",
    "無","無","無","無","無","無","赤","赤","赤","赤","赤","無","無","肌","肌","肌",
    "無","無","無","無","無","赤","赤","赤","赤","赤","赤","赤","赤","赤","肌","肌",
    "無","無","無","無","無","茶","茶","茶","肌","肌","茶","肌","無","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","肌","肌","肌","茶","肌","肌","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","茶","肌","肌","肌","茶","肌","肌","肌","赤",
    "無","無","無","無","茶","茶","肌","肌","肌","肌","茶","茶","茶","茶","赤","無",
    "無","無","無","無","無","無","肌","肌","肌","肌","肌","肌","肌","赤","無","無",
    "無","無","赤","赤","赤","赤","赤","青","赤","赤","赤","青","赤","無","無","無",
    "無","赤","赤","赤","赤","赤","赤","赤","青","赤","赤","赤","青","無","無","茶",
    "肌","肌","赤","赤","赤","赤","赤","赤","青","青","青","青","青","無","無","茶",
    "肌","肌","肌","無","青","青","赤","青","青","黄","青","青","黄","青","茶","茶",
    "無","肌","無","茶","青","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","無","茶","茶","茶","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","茶","茶","茶","青","青","青","青","青","青","青","無","無","無","無","無",
    "無","茶","無","無","青","青","青","青","無","無","無","無","無","無","無","無"
];

const colorHash = {
    "無": 0xDCAA6B, "白": 0xffffff, "肌": 0xffcccc, "茶": 0x800000,
    "赤": 0xff0000, "黄": 0xffff00, "緑": 0x00ff00, "水": 0x00ffff,
    "青": 0x0000ff, "紫": 0x800080
};

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const SHOW_DEBUG_COLLIDERS = true;
let showWireframe = true;

let HK, worldId;
let scene, camera, renderer, controls;

const meshes = [];
const bodyIds = [];
const debugMeshes = [];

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

// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2, 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, 1.5 apart along x and 1.8 apart
// along z, and a football (diameter 1.5) at the left end of every row. The picture's top row is the
// one furthest from the camera. Every piece has mass 1.
const GROUND_SIZE = [40, 0.4, 40];
const GROUND_Y = -2;
const GROUND_TOP = GROUND_Y + GROUND_SIZE[1] / 2;
const DOMINO_W = 0.2;
const DOMINO_H = 1.8;
const DOMINO_D = 1.5;
const BALL_RADIUS = 0.75;

function createStaticBox(shapeSize, position) {
  const sRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, shapeSize);
  checkResult(sRes[0], 'HP_Shape_CreateBox static');
  // Materials as in the Babylon.js reference: friction 1 / restitution 1 for the ground and
  // Babylon's default friction 0.2 / restitution 0.2 for a piece, combined like Babylon's
  // HavokPlugin (friction MINIMUM, restitution MAXIMUM).
  HK.HP_Shape_SetMaterial(sRes[1], [1.0, 1.0, 1.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, position);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
  return bodyId;
}

// A dynamic piece shape with mass 1 (density = 1 / volume) and Babylon's default material.
function createPieceShape(shapeRes, volume, label) {
  checkResult(shapeRes[0], 'HP_Shape_Create ' + label);
  const shapeId = shapeRes[1];
  HK.HP_Shape_SetMaterial(shapeId, [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  HK.HP_Shape_SetDensity(shapeId, 1 / volume);
  const mRes = HK.HP_Shape_BuildMassProperties(shapeId);
  checkResult(mRes[0], 'HP_Shape_BuildMassProperties ' + label);
  return { shapeId, massProps: mRes[1] };
}

function createDynamic(shapeId, massProps, position) {
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create dynamic');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, shapeId);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
  HK.HP_Body_SetMassProperties(bodyId, massProps);
  HK.HP_Body_SetPosition(bodyId, position);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
  return bodyId;
}

function initThree() {
  const container = document.getElementById('container');
  scene = new THREE.Scene();
  // Reference view: eye (0, 10, 30) looking at the origin.
  camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.set(0, 10, 30);
  camera.lookAt(new THREE.Vector3(0, 0, 0));

  renderer = new THREE.WebGLRenderer();
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x33334b);
  container.appendChild(renderer.domElement);

  // Lights as in the reference: a hemispheric light from above (black ground colour) and a
  // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
  // left-handed frame). three.js lights are physical, so intensity PI matches Babylon's 1.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI));
  const dirLight = new THREE.DirectionalLight(0xffffff, Math.PI);
  dirLight.position.set(0, 1, 0.5);
  scene.add(dirLight);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function initPhysics() {
  const worldRes = HK.HP_World_Create();
  checkResult(worldRes[0], 'HP_World_Create');
  worldId = worldRes[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');

  // Ground
  createStaticBox(GROUND_SIZE, [0, GROUND_Y, 0]);
  const grassTex = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
  grassTex.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(2, 2); // 2 x 2 tiles on each face, as in the reference
  // Unlit: the reference ground shows the grass picture as it is.
  const groundMesh = new THREE.Mesh(
    new THREE.BoxGeometry(GROUND_SIZE[0], GROUND_SIZE[1], GROUND_SIZE[2]),
    new THREE.MeshBasicMaterial({ map: grassTex })
  );
  groundMesh.position.y = GROUND_Y;
  scene.add(groundMesh);
  if (SHOW_DEBUG_COLLIDERS) {
    const dbg = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(GROUND_SIZE[0], GROUND_SIZE[1], GROUND_SIZE[2])),
      new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    dbg.position.y = GROUND_Y;
    scene.add(dbg);
  }

  // Shared shapes
  const domino = createPieceShape(
    HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [DOMINO_W, DOMINO_H, DOMINO_D]),
    DOMINO_W * DOMINO_H * DOMINO_D, 'domino');
  const ball = createPieceShape(
    HK.HP_Shape_CreateSphere([0, 0, 0], BALL_RADIUS),
    4 / 3 * Math.PI * BALL_RADIUS ** 3, 'ball');

  const footballTex = new THREE.TextureLoader().load('../../../../assets/textures/football.png');
  footballTex.colorSpace = THREE.SRGBColorSpace;

  for (let row = 0; row < 16; row++) {
    const z1 = -12 + row * 1.8;
    for (let col = 0; col < 16; col++) {
      const color = colorHash[dataSet[row * 16 + col]];
      bodyIds.push(createDynamic(domino.shapeId, domino.massProps, [-10 + col * 1.5, GROUND_TOP + DOMINO_H / 2, z1]));

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(DOMINO_W, DOMINO_H, DOMINO_D),
        new THREE.MeshLambertMaterial({ color })
      );
      scene.add(mesh);
      meshes.push(mesh);
      if (SHOW_DEBUG_COLLIDERS) {
        const dbg = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(DOMINO_W, DOMINO_H, DOMINO_D)),
          new THREE.LineBasicMaterial({ color: 0xff8844 })
        );
        scene.add(dbg);
        debugMeshes.push(dbg);
      }
    }

    // A football at the left end of the row.
    bodyIds.push(createDynamic(ball.shapeId, ball.massProps, [-10.5, 1.0 + Math.random() * 0.1, z1]));
    // Unlit: the reference ball's material is emissive white, so it shows the picture as it is.
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 16, 16), new THREE.MeshBasicMaterial({ map: footballTex }));
    scene.add(mesh);
    meshes.push(mesh);
    if (SHOW_DEBUG_COLLIDERS) {
      const dbg = new THREE.LineSegments(
        sphereOutlineGeometry(BALL_RADIUS),
        new THREE.LineBasicMaterial({ color: 0xff8844 })
      );
      scene.add(dbg);
      debugMeshes.push(dbg);
    }
  }
}

function updatePhysics() {
  HK.HP_World_Step(worldId, FIXED_TIMESTEP);
  for (let i = 0; i < bodyIds.length; i++) {
    const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
    const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
    meshes[i].position.set(pos[0], pos[1], pos[2]);
    meshes[i].quaternion.set(ori[0], ori[1], ori[2], ori[3]);
    if (SHOW_DEBUG_COLLIDERS && debugMeshes[i]) {
      debugMeshes[i].position.set(pos[0], pos[1], pos[2]);
      debugMeshes[i].quaternion.set(ori[0], ori[1], ori[2], ori[3]);
    }
  }
}

function animate() {
  controls.update();
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
}

async function main() {
  HK = await HavokPhysics();
  initThree();
  initPhysics();
  setInterval(updatePhysics, 1000 / 60);
  animate();
}

// Outline of a sphere: three great circles, drawn slightly larger than the sphere. (A coarse
// wireframe sphere of the same radius has its chords inside a smooth ball mesh, which hides it.)
function sphereOutlineGeometry(radius, segments = 32) {
  const r = radius * 1.01;
  const points = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < segments; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
        if (axis === 0) points.push(0, c, s);
        else if (axis === 1) points.push(c, 0, s);
        else points.push(c, s, 0);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}

function setWireframeVisible(visible) {
  showWireframe = visible;
  // W can be pressed while Havok is still loading; main() applies the state once the scene exists.
  if (scene) {
    scene.traverse((object) => {
      if (object.isLineSegments) {
        object.visible = visible;
      }
    });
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

main()
  .then(() => setWireframeVisible(showWireframe))
  .catch(console.error);
