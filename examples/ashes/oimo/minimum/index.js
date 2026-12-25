let { Asset, EntityMgr, System, ComponentSystem, Camera, Texture, vec3, vec4, mat4, quat, Screen, MeshRenderer, Shader, Material, Mesh, Accessor, bufferView } = Ashes;

async function main() {
    let screen = new Screen('#c');
    screen.bgColor = [1, 1, 1, 1];

    let scene = EntityMgr.create('root');

    // Camera
    let mainCamera = EntityMgr.create('camera');
    let cam = EntityMgr.addComponent(mainCamera, new Camera(screen.width / screen.height, 45.84));

    // Set default position
    let cameraTrans = mainCamera.components.Transform;
    // Reference view: eye (0, 2, 20) looking at the origin. Ashes 0.3.0 applies the camera
    // translation twice (in lookAt and again as the inverse world matrix), so the translation is
    // half the eye position and the lookAt point is translation + view direction.
    vec3.set(cameraTrans.translate, 0, 1, 10);
    vec3.set(cam.lookAt, 0, -1, -10);

    // Add it to scene
    scene.appendChild(mainCamera);
    screen.mainCamera = cam;

    window.addEventListener('resize', () => {
        screen.setScreenSize();
        cam.aspect = screen.width / screen.height;
        Camera.updateProjectionMatrix(cam);
    });
    
    document.querySelector('body').appendChild(scene);

    let entityCube1 = scene.appendChild(EntityMgr.create('entityCube1'));
    let entityCube2 = scene.appendChild(EntityMgr.create('entityCube2'));

    // Load a material
    let vs = document.getElementById("vs").textContent;
    let fs = document.getElementById("fs").textContent;
    let macro = {};
    let shader = new Shader(vs, fs, macro);
    let textureMat = new Material(shader);
    textureMat.doubleSided = true;

    //let map = new Texture();
    //map.data = Texture.defaultData;
    //Material.setTexture(textureMat, 'texture', map);
    let frog = await Asset.loadTexture('../../../../assets/textures/frog.jpg', { minFilter: screen.gl.NEAREST_MIPMAP_NEAREST });
    Material.setTexture(textureMat, 'texture', frog);

    // Create a renderer component
    let textureMR1 = new MeshRenderer(screen, new TextureMesh(), textureMat);
    let textureMR2 = new MeshRenderer(screen, new TextureMesh(), textureMat);

    EntityMgr.addComponent(entityCube1, textureMR1);
    EntityMgr.addComponent(entityCube2, textureMR2);
    EntityMgr.addComponent(entityCube1, new OimoComponent(
        "box",
        [5, 5, 5],
        [0, 10, 0],
        [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
        true
    ));
    EntityMgr.addComponent(entityCube2, new OimoComponent(
        "box",
        [20, 0.1, 20],
        [0, -2, 0],
        [0, 0, 0],
        false
    ));

    // Collider wireframe overlay (W key): a line box under each cube entity, so it takes the
    // collider size and pose from its parent. Dynamic collider = orange, static = green.
    let wireShader = new Shader(document.getElementById("vs-wire").textContent, document.getElementById("fs-wire").textContent, {});
    addColliderWireframe(screen, entityCube1, wireShader, false);
    addColliderWireframe(screen, entityCube2, wireShader, true);
}

class OimoComponent {
    constructor(type, size, pos, rot, move) {
        this.body = OimoSystem.getWorld().add({
            type: type,
            size: size,
            pos: pos,
            rot: rot,
            move: move,
            // Materials as in the reference: the ground friction 0.1 / restitution 0.1, the cube
            // friction 0.2 / restitution 0.5 and mass 1.
            density: 1 / (size[0] * size[1] * size[2]),
            friction: move ? 0.2 : 0.1,
            restitution: move ? 0.5 : 0.1
        });
        this.size = size;
    }
}

class OimoSystem extends ComponentSystem {
    depends = [
        OimoComponent.name
    ];
    static world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });
    static getWorld() { 
    	  return this.world;
    }
    onUpdate(dt) {
        //console.log(dt);
        OimoSystem.getWorld().step();
        for(let {components} of this.group) {
          let trans = components.Transform;
          let size = components.OimoComponent.size;
          vec3.set(trans.scale, size[0], size[1], size[2]);
          let pos = components.OimoComponent.body.getPosition();
          vec3.set(trans.translate, pos.x, pos.y, pos.z);
          let rot = components.OimoComponent.body.getQuaternion();
          vec4.set(trans.quaternion, rot.x, rot.y, rot.z, rot.w);
        }
    }
}

System.registSystem(new OimoSystem());

// �����̂̍��W�f�[�^��p��
//             1.0 y 
//              ^  -1.0 
//              | / z
//              |/       x
// -1.0 -----------------> +1.0
//            / |
//      +1.0 /  |
//           -1.0
// 
//         [7]------[6]
//        / |      / |
//      [3]------[2] |
//       |  |     |  |
//       | [4]----|-[5]
//       |/       |/
//      [0]------[1]
//
class TextureMesh extends Mesh {
    constructor() {
        let meshVBO = new Float32Array([
            // Front face
            -0.5, -0.5,  0.5, // v0
             0.5, -0.5,  0.5, // v1
             0.5,  0.5,  0.5, // v2
            -0.5,  0.5,  0.5, // v3
            // Back face
            -0.5, -0.5, -0.5, // v4
             0.5, -0.5, -0.5, // v5
             0.5,  0.5, -0.5, // v6
            -0.5,  0.5, -0.5, // v7
            // Top face
             0.5,  0.5,  0.5, // v2
            -0.5,  0.5,  0.5, // v3
            -0.5,  0.5, -0.5, // v7
             0.5,  0.5, -0.5, // v6
            // Bottom face
            -0.5, -0.5,  0.5, // v0
             0.5, -0.5,  0.5, // v1
             0.5, -0.5, -0.5, // v5
            -0.5, -0.5, -0.5, // v4
            // Right face
             0.5, -0.5,  0.5, // v1
             0.5,  0.5,  0.5, // v2
             0.5,  0.5, -0.5, // v6
             0.5, -0.5, -0.5, // v5
            // Left face
            -0.5, -0.5,  0.5, // v0
            -0.5,  0.5,  0.5, // v3
            -0.5,  0.5, -0.5, // v7
            -0.5, -0.5, -0.5  // v4
        ]);
        // The picture is not flipped on upload (v = 0 is its top row). Front face: the frog upright;
        // top face: the frog on the ground lies head to the left, as in the Babylon.js reference.
        let uvVBO = new Float32Array([
            // Front face
            0, 1,
            1, 1,
            1, 0,
            0, 0,
            // Back face
            1, 0,
            0, 0,
            0, 1,
            1, 1,
            // Top face
            0, 1,
            0, 0,
            1, 0,
            1, 1,
            // Bottom face
            1, 0,
            0, 0,
            0, 1,
            1, 1,
            // Right face
            1, 0,
            0, 0,
            0, 1,
            1, 1,
            // Left face
            1, 0,
            0, 0,
            0, 1,
            1, 1
        ]);
        let meshEBO = new Uint16Array([
             0,  1,  2,    0,  2 , 3,  // Front face
             4,  5,  6,    4,  6 , 7,  // Back face
             8,  9, 10,    8, 10, 11,  // Top face
            12, 13, 14,   12, 14, 15,  // Bottom face
            16, 17, 18,   16, 18, 19,  // Right face
            20, 21, 22,   20, 22, 23   // Left face
        ]);
        let vbo = new bufferView(meshVBO.buffer, {
            byteOffset: meshVBO.byteOffset,
            byteLength: meshVBO.byteLength,
            byteStride: 0,
            target: WebGL2RenderingContext.ARRAY_BUFFER
        });
        let uvVbo = new bufferView(uvVBO.buffer, {
            byteOffset: uvVBO.byteOffset,
            byteLength: uvVBO.byteLength,
            byteStride: 0,
            target: WebGL2RenderingContext.ARRAY_BUFFER
        });
        let ebo = new bufferView(meshEBO.buffer, {
            byteOffset: meshEBO.byteOffset,
            byteLength: meshEBO.byteLength,
            byteStride: 0,
            target: WebGL2RenderingContext.ELEMENT_ARRAY_BUFFER
        });
        let position = new Accessor({
            bufferView: vbo,
            componentType: WebGL2RenderingContext.FLOAT,
            byteOffset: 0,
            type: "VEC3",
            count: 24
        }, 'POSITION');
        let uv = new Accessor({
            bufferView: uvVbo,
            componentType: WebGL2RenderingContext.FLOAT,
            byteOffset: 0,
            type: "VEC2",
            count: 24
        }, 'TEXCOORD_0');
        let indices = new Accessor({
            bufferView: ebo,
            componentType: WebGL2RenderingContext.UNSIGNED_SHORT,
            byteOffset: 0,
            type: "SCALAR",
            count: 36
        });
        super([position, uv], indices, WebGL2RenderingContext.TRIANGLES);
    }
}

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];

function addColliderWireframe(screen, parent, shader, isStatic) {
    let material = new Material(shader);
    Material.setUniform(material, 'color', isStatic ? [0.27, 0.93, 0.53] : [1.0, 0.53, 0.27]);
    let entity = parent.appendChild(EntityMgr.create('colliderWire'));
    EntityMgr.addComponent(entity, new MeshRenderer(screen, new WireMesh(), material));
    entity.components.Transform.isVisible = showWireframe;
    colliderWireframes.push(entity);
    return entity;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (const entity of colliderWireframes) {
        entity.components.Transform.isVisible = visible;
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

// The 12 edges of the unit box used by TextureMesh.
class WireMesh extends Mesh {
    constructor() {
        let meshVBO = new Float32Array([
            -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
            -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5
        ]);
        let meshEBO = new Uint16Array([
            0, 1, 1, 2, 2, 3, 3, 0,  4, 5, 5, 6, 6, 7, 7, 4,  0, 4, 1, 5, 2, 6, 3, 7
        ]);
        let vbo = new bufferView(meshVBO.buffer, {
            byteOffset: meshVBO.byteOffset,
            byteLength: meshVBO.byteLength,
            byteStride: 0,
            target: WebGL2RenderingContext.ARRAY_BUFFER
        });
        let ebo = new bufferView(meshEBO.buffer, {
            byteOffset: meshEBO.byteOffset,
            byteLength: meshEBO.byteLength,
            byteStride: 0,
            target: WebGL2RenderingContext.ELEMENT_ARRAY_BUFFER
        });
        let position = new Accessor({
            bufferView: vbo,
            componentType: WebGL2RenderingContext.FLOAT,
            byteOffset: 0,
            type: "VEC3",
            count: 8
        }, 'POSITION');
        let indices = new Accessor({
            bufferView: ebo,
            componentType: WebGL2RenderingContext.UNSIGNED_SHORT,
            byteOffset: 0,
            type: "SCALAR",
            count: 24
        });
        super([position], indices, WebGL2RenderingContext.LINES);
    }
}

main();
