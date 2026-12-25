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
let dataSet = [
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

function getRgbColor( c )
{
    let colorHash = {
        "無":[0xDC/0xFF, 0xAA/0xFF, 0x6B/0xFF],    // 段ボール色
        "白":[0xff/0xFF, 0xff/0xFF, 0xff/0xFF],
        "肌":[0xff/0xFF, 0xcc/0xFF, 0xcc/0xFF],
        "茶":[0x80/0xFF, 0x00/0xFF, 0x00/0xFF],
        "赤":[0xff/0xFF, 0x00/0xFF, 0x00/0xFF],
        "黄":[0xff/0xFF, 0xff/0xFF, 0x00/0xFF],
        "緑":[0x00/0xFF, 0xff/0xFF, 0x00/0xFF],
        "水":[0x00/0xFF, 0xff/0xFF, 0xff/0xFF],
        "青":[0x00/0xFF, 0x00/0xFF, 0xff/0xFF],
        "紫":[0x80/0xFF, 0x00/0xFF, 0x80/0xFF]
    };
    return colorHash[c];
}

// Hilo3d variable
let camera;
let stage;
let meshGround;
let meshBoxes = [];
let ticker;

// oimo variable
let world;
let oimoGround;
let oimoBoxes = [];

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];
let colliderWireGeometry;
const colliderWireMaterials = {};

let colliderWireSphereGeometry;

// Adds the outline of a box collider under `parent`. The mesh is a unit box whose scale is the
// collider size and which follows its body, so a unit outline under it matches the collider.
// With `isSphere`, the outline is three great circles of a unit-diameter sphere instead.
// Static colliders are green, dynamic ones orange.
function addColliderWireframe(parent, isStatic, isSphere) {
    if (isSphere && !colliderWireSphereGeometry) {
        const SEG = 24;
        const v = [];
        const idx = [];
        for (let ring = 0; ring < 3; ring++) {
            for (let i = 0; i < SEG; i++) {
                const a = i / SEG * Math.PI * 2;
                const c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5;
                v.push(ring === 0 ? c : ring === 1 ? c : 0, ring === 0 ? s : ring === 1 ? 0 : c, ring === 0 ? 0 : s);
                idx.push(ring * SEG + i, ring * SEG + (i + 1) % SEG);
            }
        }
        colliderWireSphereGeometry = new Hilo3d.Geometry({
            mode: Hilo3d.constants.LINES,
            vertices: new Hilo3d.GeometryData(new Float32Array(v), 3),
            indices: new Hilo3d.GeometryData(new Uint16Array(idx), 1)
        });
    }
    if (!colliderWireGeometry) {
        colliderWireGeometry = new Hilo3d.Geometry({
            mode: Hilo3d.constants.LINES,
            vertices: new Hilo3d.GeometryData(new Float32Array([
                -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
                -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5
            ]), 3),
            indices: new Hilo3d.GeometryData(new Uint16Array([
                0, 1, 1, 2, 2, 3, 3, 0,  4, 5, 5, 6, 6, 7, 7, 4,  0, 4, 1, 5, 2, 6, 3, 7
            ]), 1)
        });
    }
    const key = isStatic ? 'static' : 'dynamic';
    if (!colliderWireMaterials[key]) {
        colliderWireMaterials[key] = new Hilo3d.BasicMaterial({
            lightType: 'NONE',
            diffuse: isStatic ? new Hilo3d.Color(0.27, 0.93, 0.53) : new Hilo3d.Color(1.0, 0.53, 0.27)
        });
    }
    const lines = new Hilo3d.Mesh({
        geometry: isSphere ? colliderWireSphereGeometry : colliderWireGeometry,
        material: colliderWireMaterials[key],
        visible: showWireframe
    });
    parent.addChild(lines);
    colliderWireframes.push(lines);
    return lines;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (const lines of colliderWireframes) {
        lines.visible = visible;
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

function initScene() {
    camera = new Hilo3d.PerspectiveCamera({
        aspect: innerWidth / innerHeight,
        far: 200,
        near: 0.1,
        fov: 45.84,
        x: 0,
        y: 10,
        z: 30
    });

    stage = new Hilo3d.Stage({
        container: document.getElementById('container'),
        camera: camera,
        clearColor: new Hilo3d.Color(0.2, 0.2, 0.3),
        width: innerWidth,
        height: innerHeight,
        // By default Hilo3d keeps the canvas at about 1024 pixels, which is blurry on a phone.
        pixelRatio: devicePixelRatio
    });

    window.addEventListener('resize', () => {
        camera.aspect = innerWidth / innerHeight;
        stage.resize(innerWidth, innerHeight, devicePixelRatio);
    });

    // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
    // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame).
    // Babylon multiplies the colour by the sum of the two and clamps afterwards, so a face turned up
    // shows the colour x 1.89 (a pale tint), the faces turned to the camera x 0.95 and the sides x 0.5.
    // With no hemispheric light here, an ambient light of 0.5 and a light of 0.5 from straight above
    // stand in for it (0.5 + 0.5 n.y for the faces that do not point down).
    new Hilo3d.DirectionalLight({
        color:new Hilo3d.Color(1, 1, 1),
        amount: 0.5,
        direction:new Hilo3d.Vector3(0, -1, 0)
    }).addTo(stage);

    let directionLight = new Hilo3d.DirectionalLight({
        color:new Hilo3d.Color(1, 1, 1),
        direction:new Hilo3d.Vector3(0, -1, -0.5)
    }).addTo(stage);
    
    let ambientLight = new Hilo3d.AmbientLight({
        color:new Hilo3d.Color(1, 1, 1),
        amount: .5
    }).addTo(stage);

    let orbitControls = new OrbitControls(stage, {
        isLockMove:true,
        isLockZ:true,
    });
}

function initWorld() {
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });
}

// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2 (2 x 2 tiles), 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football
// (diameter 1.5) above the first piece of each row. Materials as in the reference: ground friction 1 /
// restitution 1, the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
const GROUND_TOP = -2 + 0.2;

function addGround() {
    let geometryGround = new Hilo3d.BoxGeometry();
    geometryGround.setAllRectUV([[0, 2], [2, 2], [2, 0], [0, 0]]); // 2 x 2 tiles on each face

    meshGround = new Hilo3d.Mesh({
        scaleX: 40,
        scaleY: 0.4,
        scaleZ: 40,
        x: 0,
        y: -2,
        z: 0,
        geometry: geometryGround,
        // The reference ground shows the grass picture as it is, so it is not lit.
        material: new Hilo3d.BasicMaterial({
            lightType: 'NONE',
            diffuse: new Hilo3d.LazyTexture({
                src: '../../../../assets/textures/grass.jpg',
                wrapS: Hilo3d.constants.REPEAT,
                wrapT: Hilo3d.constants.REPEAT
            })
        }),
    });

    oimoGround = world.add({
        type: "box",
        size: [40, 0.4, 40],
        pos: [0, -2, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 1.0,
        restitution: 1.0
    });
    stage.addChild(meshGround);
    addColliderWireframe(meshGround, true);
}

function addBox() {
    let w = 0.2;
    let h = 1.8;
    let d = 1.5;
    let geometryBox = new Hilo3d.BoxGeometry();

    for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
            let i = col + (15 - row) * 16;
            let x1 = -10 + col * 1.5;
            let y1 = GROUND_TOP + h / 2;
            let z1 = 15 - row * 1.8;
            let c = getRgbColor(dataSet[i]);

            meshBox = new Hilo3d.Mesh({
                scaleX: w,
                scaleY: h,
                scaleZ: d,
                x: x1,
                y: y1,
                z: z1,
                geometry: geometryBox,
                material: new Hilo3d.BasicMaterial({
                    diffuse: new Hilo3d.Color(c[0], c[1], c[2]),
                    lightType: 'LAMBERT'
                })
            });
            meshBoxes.push(meshBox);
            stage.addChild(meshBox);
            addColliderWireframe(meshBox, false);

            let oimoBox = world.add({
                type: "box",
                size: [w, h, d],
                pos: [x1, y1, z1],
                rot: [0, 0, 0],
                move: true,
                density: 1 / (w * h * d),
                friction: 0.2,
                restitution: 0.2
            });
            oimoBoxes.push(oimoBox);
        }
    }
}

function addBall() {
    let r = 0.75;
    let geometryBall = new Hilo3d.SphereGeometry({ radius: 0.5 });
    // The reference footballs are emissive white: the picture as it is, not lit.
    let materialBall = new Hilo3d.BasicMaterial({
        lightType: 'NONE',
        diffuse: new Hilo3d.LazyTexture({
            src: '../../../../assets/textures/football.png'
        })
    });

    for (let row = 0; row < 16; row++) {
        let x1 = -10.5;
        let y1 = 1.0 + Math.random() * 0.1;
        let z1 = 15 - row * 1.8;

        meshBox = new Hilo3d.Mesh({
            scaleX: r * 2,
            scaleY: r * 2,
            scaleZ: r * 2,
            x: x1,
            y: y1,
            z: z1,
            geometry: geometryBall,
            material: materialBall
        });
        meshBoxes.push(meshBox);
        stage.addChild(meshBox);
        addColliderWireframe(meshBox, false, true);

        let oimoBall = world.add({
            type: "sphere",
            size: [r, r, r],
            pos: [x1, y1, z1],
            rot: [0, 0, 0],
            move: true,
            density: 1 / (4 / 3 * Math.PI * r * r * r),
            friction: 0.2,
            restitution: 0.2
        });
        oimoBoxes.push(oimoBall);
    }
}


function animate() {
    meshGround.onUpdate = function() {
        world.step();
        for ( let i = 0; i < oimoBoxes.length; i++ ) {
            let oimoBox = oimoBoxes[i];
            let meshBox = meshBoxes[i];
            let pos = oimoBox.getPosition();
            meshBox.setPosition(pos.x, pos.y, pos.z);
            let rot = oimoBox.getQuaternion();
            meshBox.quaternion.set(rot.x, rot.y, rot.z, rot.w);
        }
        
        // Reference view: eye (0, 10, 30) looking at the origin.
        camera.setPosition(0, 10, 30);
        camera.lookAt( new Hilo3d.Vector3(0, 0, 0));
    };

    ticker = new Hilo3d.Ticker(60);
    ticker.addTick(stage);
    ticker.start(true);
}

initScene();
initWorld();
addGround();
addBox();
addBall();
animate();
