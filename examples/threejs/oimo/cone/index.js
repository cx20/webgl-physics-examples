import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];

// Adds the outline of a collider `geometry` under `parent` (a mesh follows its body, so the outline
// does too). Static colliders are green, dynamic ones orange.
function addColliderWireframe(parent, geometry, isStatic) {
    const lineGeometry = geometry.type === 'SphereGeometry'
        ? sphereOutlineGeometry(geometry.parameters.radius)
        : new THREE.EdgesGeometry(geometry);
    const lines = new THREE.LineSegments(
        lineGeometry,
        new THREE.LineBasicMaterial({ color: isStatic ? 0x44ee88 : 0xff8844 })
    );
    lines.visible = showWireframe;
    parent.add(lines);
    colliderWireframes.push(lines);
    return lines;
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

// three var
let camera, scene, light, renderer, container, content;
let meshs = [];
let grounds = [];
//let paddel;
let matGround, matGroundTrans;
let matPocky = [];
let matKoala;
let matBox;
let matMono;
let buffgeoSphere;
let buffgeoBox;
let buffgeoMono;
let buffgeoCylinder;
let raycaster, projector;
let ToRad = Math.PI / 180;
let ToDeg = 180 / Math.PI;
let rotTest;
let controls;

//oimo var
let world = null;
let bodys = null;

let fps = [0,0,0,0];
let type=1;

init();
loop();

function init() {
    
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 1000);
    camera.position.set(18, 20, 30);
    
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3d4047);
    
    content = new THREE.Object3D();
    scene.add(content);
    
    // The lights of the Babylon.js + Havok reference: hemispheric 0.8 from (1, 1, 0), directional
    // 1.2 from (0.4, 1, 0.3). Like the camera, they keep the x of the left-handed reference, so they
    // light the same sides of the slab. The factor 2 is for the linear colour space.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.8 * 2);
    hemi.position.set(1, 1, 0);
    scene.add(hemi);
    
    light = new THREE.DirectionalLight(0xffffff, 1.2 * 2);
    light.position.set(20, 50, 15);
    light.castShadow = true;
    // The shadow camera covers the whole slab.
    light.shadow.camera.left = light.shadow.camera.bottom = -30;
    light.shadow.camera.right = light.shadow.camera.top = 30;
    light.shadow.camera.far = 120;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.normalBias = 0.05;
    scene.add( light );
    
    buffgeoSphere = new THREE.SphereGeometry( 1, 20, 10 );
    buffgeoBox = new THREE.BoxGeometry( 1, 1, 1 );
    buffgeoCylinder = new THREE.CylinderGeometry( 0.1, 1, 4, 20 );

    let loader = new THREE.TextureLoader();
    let texture = loader.load('../../../../assets/textures/carrot.jpg');
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it looks washed out

    matBox = new THREE.MeshLambertMaterial( {  map: basicTexture(0), name:'box' } );
    matMono = new THREE.MeshLambertMaterial({map: texture});
    // Under these lights the slab's top shows the reference's grey-blue (about 106, 112, 124).
    matGround = new THREE.MeshLambertMaterial( { color: 0x666a77 } );
    matGroundTrans = new THREE.MeshLambertMaterial( { color: 0x4a4d55, transparent:true, opacity:0.6 } );
    
    renderer = new THREE.WebGLRenderer({precision: "mediump", antialias:false });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize( window.innerWidth, window.innerHeight );
    renderer.shadowMap.enabled = true;
    renderer.autoClear = false;
    
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    controls = new OrbitControls( camera, renderer.domElement );
    controls.userPan = false;
    controls.userPanSpeed = 0.0;
    controls.maxDistance = 5000.0;

    rotTest = new THREE.Vector3();
    
    container = document.getElementById("container");
    container.appendChild( renderer.domElement );
    
    //initEvents();
    initOimoPhysics();
}

function loop() {
    requestAnimationFrame( loop );
    controls.update();
    renderer.clear();
    renderer.render( scene, camera );
}

function addStaticBox(size, position, rotation, spec) {
    let mesh;
    if(spec) mesh = new THREE.Mesh( buffgeoBox, matGroundTrans );
    else mesh = new THREE.Mesh( buffgeoBox, matGround );
    mesh.scale.set( size[0], size[1], size[2] );
    mesh.position.set( position[0], position[1], position[2] );
    mesh.rotation.set( rotation[0]*ToRad, rotation[1]*ToRad, rotation[2]*ToRad );
    if(!grounds.length) content.add( mesh );
    else scene.add( mesh );
    grounds.push(mesh);
    addColliderWireframe(mesh, buffgeoBox, true);
    mesh.receiveShadow = true;
}

function clearMesh(){
    let i=meshs.length;
    while (i--) scene.remove(meshs[ i ]);
    i = grounds.length;
    while (i--) scene.remove(grounds[ i ]);
    grounds = [];
    meshs = [];
}

//----------------------------------
//  OIMO PHYSICS
//----------------------------------

function initOimoPhysics(){
    
    //world = new OIMO.World(1/60, 2);
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });
    populate(1);
    setInterval(updateOimoPhysics, 1000/60);
    
}

function populate(n) {
    
    // The Bit of a collision group
    let group1 = 1 << 0;  // 00000000 00000000 00000000 00000001
    let group2 = 1 << 1;  // 00000000 00000000 00000000 00000010
    let group3 = 1 << 2;  // 00000000 00000000 00000000 00000100
    let all = 0xffffffff; // 11111111 11111111 11111111 11111111
    
    let max = 200;
    
    type = 2;
    
    // reset old
    clearMesh();
    world.clear();
    bodys = [];
    
    // Is all the physics setting for rigidbody
    let config = [
        1, // The density of the shape.
        0.4, // The coefficient of friction of the shape.
        0.2, // The coefficient of restitution of the shape.
        1, // The bits of the collision groups to which the shape belongs.
        all // The bits of the collision groups with which the shape collides.
    ];
    
    
    
    //add ground
    //let ground = new OIMO.Body({size:[400, 40, 400], pos:[0,-20,0], world:world, config:config});
    // Same scene as the other cone cells: a 40 x 4 x 40 slab with an open box container
    // (four walls) at the centre that the cones drop into.
    const statics = [
        { size: [40,  4, 40], pos: [ 0, -2,  0] },
        { size: [10, 10,  1], pos: [ 0,  5, -5], wall: true },
        { size: [10, 10,  1], pos: [ 0,  5,  5], wall: true },
        { size: [ 1, 10, 10], pos: [-5,  5,  0], wall: true },
        { size: [ 1, 10, 10], pos: [ 5,  5,  0], wall: true },
    ];
    for (const s of statics) {
        world.add({
            type: "box",
            size: s.size,
            pos: s.pos,
            rot: [0, 0, 0],
            move: false,
            density: 1,
            friction: 0.5,
            restitution: 0.1,
        });
        addStaticBox(s.size, s.pos, [0,0,0], s.wall);
    }
    
    // now add object
	let t;
    let x, y, z, w, h, d;
    let i = max;
    
    while (i--){
        t = type;
        x = -3.5 + Math.random()*7;
        // Oimo separates deeply overlapping bodies explosively, so the first drop is spread out in height.
        y = 20 + Math.random()*10 + i * 0.5;
        z = -3.5 + Math.random()*7;

        // Cylinder collider around the cone: radius 1, height 4.
        w = 1;
        h = 4;
        d = 1;
        
        config[4] = all;
        
        if(t===2){
            config[3] = group3;
            bodys[i] = world.add({
                type: "cylinder",
                size: [w, h, d],
                pos: [x, y, z],
                move: true,
                density: 1,
                friction: 0.4,
                restitution: 0.2,
            });
            meshs[i] = new THREE.Mesh( buffgeoCylinder, matMono );
        }
        meshs[i].castShadow = true;
        meshs[i].receiveShadow = true;
        
        scene.add( meshs[i] );
        addColliderWireframe(meshs[i], new THREE.CylinderGeometry(w, w, h, 8), false);
    }
    
    config[3] = 1;
    config[4] = all;
}

function updateOimoPhysics() {
    
    world.step();
    
    let p, r, m, x, y, z;
    let mtx = new THREE.Matrix4();
    let i = bodys.length;
    let mesh;
    let body;
    
    while (i--){
        body = bodys[i];
        mesh = meshs[i];
        
        if(!body.sleeping){
            
            mesh.position.copy(body.getPosition());
            mesh.quaternion.copy(body.getQuaternion());
            
            // change material
            if(mesh.material.name === 'box') mesh.material = matBox; 
            
            // reset position
            if(mesh.position.y<-10){
                x = -3.5 + Math.random()*7;
                y = 20 + Math.random()*10;
                z = -3.5 + Math.random()*7;
                body.resetPosition(x,y,z);
            }
        }
    }
}

function gravity(g){
    nG = document.getElementById("gravity").value
    world.gravity = new OIMO.Vec3(0, nG, 0);
}

let unwrapDegrees = function (r) {
    r = r % 360;
    if (r > 180) r -= 360;
    if (r < -180) r += 360;
    return r;
}

function basicTexture(n){
    let canvas = document.createElement( 'canvas' );
    canvas.width = canvas.height = 64;
    let ctx = canvas.getContext( '2d' );
    let colors = [];

    if(n===0){ // box
        colors[0] = "#AA8058";
        colors[1] = "#FFAA58";
    }
    if(n===1){ // pocky1(normal)
        colors[0] = "#FFC14D";
        colors[1] = "#684B48";
    }
    if(n===2){ // pocky2(strawberry)
        colors[0] = "#FFC14D";
        colors[1] = "#D36FC0";
    }
    if(n===3){ // pocky3(pretz)
        colors[0] = "#FFC14D";
        colors[1] = "#FFC14D";
    }
    
    if(n!==0){
        ctx.fillStyle = colors[0];
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 64, 52);
    }else{
        ctx.fillStyle = colors[0];
        ctx.fillRect(0, 0, 64, 64);
        ctx.fillStyle = colors[1];
        ctx.fillRect(0, 0, 32, 32);
        ctx.fillRect(32, 32, 32, 32);
    }

    let tx = new THREE.Texture(canvas);
    tx.needsUpdate = true;
    return tx;
}
