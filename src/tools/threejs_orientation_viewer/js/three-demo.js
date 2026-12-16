import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { connectMqtt } from "./comm.js";

// scena
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x13131f);

// kamera
const container = document.getElementById("glCanvas");
const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 1000);
camera.up.set(0, 0, 1);
camera.position.set(8, -8, 6);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(container.clientWidth, container.clientHeight);
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);

// svetloba za 3d modele
scene.add(new THREE.AmbientLight(0xffffff, 0.6));

const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(5, -5, 10);
scene.add(sun);

// kocka (sledi poziciji in orientaciji senzorja)
const geometry = new THREE.BoxGeometry(0.4, 0.4, 0.4);

const material = new THREE.MeshBasicMaterial({
    color: 0xa67be6
});

const cube = new THREE.Mesh(geometry, material);

scene.add(cube);

cube.add(new THREE.AxesHelper(0.5)); // osi

// grid 
let grid = null;

const gltfLoader = new GLTFLoader();

function loadModel(url) {
    return new Promise((resolve, reject) => {
        gltfLoader.load(url, gltf => resolve(gltf), undefined, reject);
    });
}

const sceneObjects = [
    { file: "models/krizisce.glb", pos: [13.75, 5.25, -0.15],   rotZ: -90,  scale: 1, title: "Križišče", text: "Prehod za pešce in cesta."  },
    { file: "models/klopInKos3.glb",    pos: [10, 0, 0],   rotZ: 0, scale: 1, title: "Klop in koš", text: "Ovira ob poti pešca."},
    //{ file: "models/kos.glb",      pos: [4, 3.5, 0], rotZ: 0,  scale: 1 } in klop ce bi razdelila posebi
];

const HUMAN_FILE = "models/oseba.glb"; //clovek ki gleda v -y ? pol v x
const HUMAN_YAW_OFFSET = 0;
let human = null;

let mixer = null;
let walkAction = null;
let prevPoint = null;
let speed = 0;
let speedSmooth = 0;

let bodyYaw = 0;
let caneBone = null;
let caneBaseQuaternion = null;
let caneBoneAnimated = false;
let sensorYaw = null;
let caneYawSmooth = 0;
const CANE_YAW_OFFSET = 0;      
const CANE_YAW_SIGN = 1;

const clock = new THREE.Clock();


// INTERAKCIJA S 3D MODELU
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const clickable = [];

let hovered = null;
let selected = null;
let followHuman = false;

if (getComputedStyle(container).position === "static") {
    container.style.position = "relative";
}

const panel = document.createElement("div");
panel.style.cssText =
    "position:absolute;top:12px;left:12px;max-width:260px;padding:10px 14px;" +
    "background:rgba(20,20,35,0.92);color:#eee;font:14px sans-serif;" +
    "border:1px solid #6c6c99;border-radius:8px;display:none;";
container.appendChild(panel);

function makeInteractive(root, title, text) {
    root.userData.info = { title, text };
    root.traverse(o => {
        if (o.isMesh) {
            o.material = Array.isArray(o.material)
                ? o.material.map(m => m.clone())
                : o.material.clone();
        }
    });
    clickable.push(root);
}

function setHighlight(root, on) {
    if (!root) return;
    root.traverse(o => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => {
            if (m.emissive) m.emissive.setHex(on ? 0x444444 : 0x000000);
        });
    });
}

function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(clickable, true);
    if (hits.length === 0) return null;

    let obj = hits[0].object;
    while (obj && !obj.userData.info) obj = obj.parent;
    return obj;
}

function select(root) {
    if (selected && selected !== hovered) setHighlight(selected, false);
    selected = root;
    if (selected) setHighlight(selected, true);
    followHuman = selected !== null && selected === human;
    updatePanel();
}

function updatePanel() {
    if (!selected) {
        panel.style.display = "none";
        return;
    }

    const { title, text } = selected.userData.info;
    let html = `<b>${title}</b><br>${text}`;

    if (human && selected !== human) {
        const c = new THREE.Box3().setFromObject(selected).getCenter(new THREE.Vector3());
        const d = Math.hypot(c.x - human.position.x, c.y - human.position.y);
        html += `<br><br>Razdalja do osebe: <b>${d.toFixed(2)} m</b>`;
    }
    //if (selected === human) html += "<br><br>Kamera sledi osebi.";
    if (selected === human && followHuman) html += "<br><br>Kamera sledi osebi.";

    panel.innerHTML = html;
    panel.style.display = "block";
}

renderer.domElement.addEventListener("pointermove", (event) => {
    const root = pick(event);
    if (root !== hovered) {
        if (hovered && hovered !== selected) setHighlight(hovered, false);
        hovered = root;
        if (hovered) setHighlight(hovered, true);
    }
    renderer.domElement.style.cursor = hovered ? "pointer" : "default";
});

let downX = 0, downY = 0;
renderer.domElement.addEventListener("pointerdown", (event) => {
    downX = event.clientX;
    downY = event.clientY;
});
renderer.domElement.addEventListener("pointerup", (event) => {
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 5) return;
    select(pick(event));
});

// kamera oz. pozicija kje gledamo
const sceneCenter = new THREE.Vector3();
let sceneSpan = 10;

function setCameraMode(mode) {
    if (mode === "zgoraj") {
        followHuman = false;
        controls.target.copy(sceneCenter);
        camera.position.set(sceneCenter.x, sceneCenter.y - 0.01, sceneSpan * 1.1);
    } else if (mode === "sledi") {
        if (!human) return;
        followHuman = true;
        controls.target.copy(human.position);
        camera.position.copy(human.position).add(new THREE.Vector3(5, -5, 3.5));
    } else {//prosto
        followHuman = false;
        controls.target.copy(sceneCenter);
        camera.position.set(sceneCenter.x + sceneSpan, sceneCenter.y - sceneSpan, sceneSpan);
    }
    controls.update();
}

window.addEventListener("message", (e) => {
    if (e.data && e.data.tip === "kamera") setCameraMode(e.data.nacin);
});

async function loadScene() {
    for (const o of sceneObjects) {
        try {
            const model = (await loadModel(o.file)).scene;
            model.position.set(o.pos[0], o.pos[1], o.pos[2]);
            model.rotation.z = o.rotZ * Math.PI / 180;
            model.scale.setScalar(o.scale);
            scene.add(model);
            makeInteractive(model, o.title, o.text);
        } catch (error) {
            console.warn("Model ni naložen:", o.file, error);
        }
    }

    try {
        const gltf = await loadModel(HUMAN_FILE);
        console.log("clips:", gltf.animations?.map(a => a.name));
        const body = gltf.scene;
        body.rotation.x = Math.PI / 2;      // pokonci
        human = new THREE.Group();
        human.add(body);
        makeInteractive(human, "Oseba", "To je oseba.");
        scene.add(human);

        caneBone = body.getObjectByName("palm_pointer_r");
        console.log("caneBone:", caneBone);
        if (!caneBone) {
            console.warn("Kost palm_pointer_r ni bila najdena!");
        }

        mixer = new THREE.AnimationMixer(body);

        const walkingClip = THREE.AnimationClip.findByName(
            gltf.animations, "walking"
        );

        if (walkingClip) {
            walkAction = mixer.clipAction(walkingClip);
            walkAction.play();
            walkAction.setEffectiveWeight(0);
        } else {
            console.warn("Animacija walking ni bila najdena!");
        }

        cube.material.visible = false;

        if (points.length > 0) {
            updateHuman(points[Math.max(0, currentIndex - 1)]);
        }
    } catch (error) {
        console.warn("Model ni naložen:", HUMAN_FILE, error);
    }
}

function updateHuman(p) {
    if (!human) return;

    const x = p.x;
    const y = p.y;
    human.position.set(x, y, 0);

    if (prevPoint && prevPoint !== p) {
        const dx = x - prevPoint.x;
        const dy = y - prevPoint.y;
        const dt = p.time - prevPoint.time;

        if (dt > 0) {
            speed = Math.hypot(dx, dy) / dt;
            speedSmooth += (speed - speedSmooth) * 0.2;
        }

        const distance = Math.hypot(dx, dy);

        if (distance > 0.0001) {
            const target = Math.atan2(dy, dx) + HUMAN_YAW_OFFSET;
            let diff = target - bodyYaw;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            bodyYaw += diff * 0.2;
        }
    }
    if (p.yaw != null) {
        sensorYaw = p.yaw * Math.PI / 180;
    }

    human.rotation.set(0, 0, bodyYaw);
    prevPoint = p;
}
function updateCane(dt) {
    if (!caneBone || !caneBone.parent) return;

    let target = 0;
    if (sensorYaw !== null) {
        target = CANE_YAW_SIGN * (sensorYaw - bodyYaw) + CANE_YAW_OFFSET;
        target = Math.atan2(Math.sin(target), Math.cos(target));   // [-π, π]

        const maxAngle = THREE.MathUtils.degToRad(45);
        target = THREE.MathUtils.clamp(target, -maxAngle, maxAngle);
    }

    caneYawSmooth = THREE.MathUtils.damp(caneYawSmooth, target, 7, dt);

    if (!caneBoneAnimated && caneBaseQuaternion) {
        caneBone.quaternion.copy(caneBaseQuaternion);
    }

    caneBone.parent.updateWorldMatrix(true, false);
    caneBone.updateWorldMatrix(true, false);

    const parentQuaternion = new THREE.Quaternion();
    const boneWorldQuaternion = new THREE.Quaternion();

    caneBone.parent.getWorldQuaternion(parentQuaternion);
    caneBone.getWorldQuaternion(boneWorldQuaternion);

    const yawRotation = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, 1),
        caneYawSmooth
    );

    const targetWorldQuaternion = yawRotation.multiply(boneWorldQuaternion);

    const targetLocalQuaternion = parentQuaternion
        .invert()
        .multiply(targetWorldQuaternion);

    caneBone.quaternion.copy(targetLocalQuaternion);
}

// ToF tocke
const MAX_TOF = 20000;
const tofMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.02, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5555 }),
    MAX_TOF
);
tofMesh.count = 0;
tofMesh.frustumCulled = false;
scene.add(tofMesh);

let points = [];
let currentIndex = 0;
// grid se prilagodi sceni
function fitScene() {
    const box = new THREE.Box3();
    points.forEach(p => box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z_abs ?? p.z)));
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, 5);
    sceneCenter.set(center.x, center.y, 0);
    sceneSpan = span;

    grid = new THREE.GridHelper(Math.ceil(span * 1.5), Math.ceil(span * 1.5), 0x777799, 0x47475f);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(center.x, center.y, 0);
    scene.add(grid);

    controls.target.copy(center);
    camera.position.set(center.x + span, center.y - span, span);
    controls.update();
}

function updateCube(p) {
    cube.position.set(p.x, p.y, p.z_abs ?? p.z);
    cube.quaternion.set(p.q[0], p.q[1], p.q[2], p.q[3]);
    updateHuman(p);
}

const dummy = new THREE.Object3D();
const TOF_FALLBACK_HEIGHT = 0.95;  
const TOF_PITCH_DEG = 0;           
const TOF_MIN = 0.02;             
const TOF_MAX = 4.0;             
const SHOW_TOF_SENSOR = true;    

const tofSensorMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffaa00 })
);
tofSensorMarker.visible = false;
scene.add(tofSensorMarker);

const tofOrigin = new THREE.Vector3();
const tofDir = new THREE.Vector3();

function getTofOrigin(out) {
    if (caneBone) {
        caneBone.getWorldPosition(out);
    } else if (human) {
        out.set(human.position.x, human.position.y, TOF_FALLBACK_HEIGHT);
    } else {
        out.set(cube.position.x, cube.position.y, TOF_FALLBACK_HEIGHT);
    }
    return out;
}

function addTofPoint(p) {
    const d = p.tof_distance_m;
    if (d == null || d < TOF_MIN || d > TOF_MAX || tofMesh.count >= MAX_TOF) return;

    const yaw = p.yaw != null ? p.yaw * Math.PI / 180 : bodyYaw;
    const pitch = THREE.MathUtils.degToRad(TOF_PITCH_DEG);
    tofDir.set(
        Math.cos(pitch) * Math.cos(yaw),
        Math.cos(pitch) * Math.sin(yaw),
        Math.sin(pitch)
    );

    getTofOrigin(tofOrigin);
    dummy.position.copy(tofOrigin).addScaledVector(tofDir, d);
    dummy.updateMatrix();
    tofMesh.setMatrixAt(tofMesh.count++, dummy.matrix);
    tofMesh.instanceMatrix.needsUpdate = true;
}

async function loadData() {
    const response = await fetch("./path_data.json");
    if (!response.ok) {
        throw new Error("Error: loading file");
    }
    points = (await response.json()).points;
    fitScene();
}

function animate() {
    requestAnimationFrame(animate);

    // začasno izklopljeno, ker podatki zdaj prihajajo prek MQTT
    // if (currentIndex < points.length) {
    //     const point = points[currentIndex++];
    //     updateCube(point);
    //     addTofPoint(point);
    // }

    if (followHuman && human) {
        const d = human.position.clone().sub(controls.target).multiplyScalar(0.1);
        camera.position.add(d);
        controls.target.add(d);
    }
    if (selected) updatePanel();

    if (mixer) {
        const dt = clock.getDelta();
        if (walkAction) {
            const walking = speedSmooth > 0.08;

            walkAction.setEffectiveWeight(
                THREE.MathUtils.lerp(
                    walkAction.getEffectiveWeight(),
                    walking ? 1 : 0,
                    0.12
                )
            );

            walkAction.timeScale = THREE.MathUtils.clamp(
                speedSmooth / 1.2,
                0.6,
                1.5
            );
        }
        mixer.update(dt);
        updateCane(dt);
    }
    if (SHOW_TOF_SENSOR && human) {
        tofSensorMarker.visible = true;
        tofSensorMarker.position.copy(getTofOrigin(tofOrigin));
    }

    controls.update();
    renderer.render(scene, camera);
}

loadScene();
loadData().then(animate).catch(console.error);

let zadnjePoslano = 0;

connectMqtt((p) => {
    if (p.time === 0) {
        tofMesh.count = 0;
        prevPoint = null;
        speedSmooth = 0;
        sensorYaw = null;
        caneYawSmooth = 0;
    }
    updateCube(p);
    addTofPoint(p);

    // poza osebe za stran NiceGUI (največ 5x na sekundo)
    const zdaj = performance.now();
    if (zdaj - zadnjePoslano > 200) {
        zadnjePoslano = zdaj;
        window.parent.postMessage(
            { tip: 'poza', x: p.x, y: p.y, yaw: p.yaw ?? null },
            '*'
        );
    }
});

/*
// ZAČASNO: premikanje izbranega modela s tipkami
// Uporabi za premikanje objektov v prostoru
// Odpri index.html v brskalniku in pritisni tipke w/a/s/d/q/e, da premikaš izbran objekt -> v console.log so koordinate
window.addEventListener("keydown", (e) => {
    if (!selected || selected === human) return;
    const korak = 0.25;
    if (e.key === "w") selected.position.y += korak;
    if (e.key === "s") selected.position.y -= korak;
    if (e.key === "a") selected.position.x -= korak;
    if (e.key === "d") selected.position.x += korak;
    if (e.key === "q") selected.rotation.z += Math.PI / 12;   // 15°
    if (e.key === "e") selected.rotation.z -= Math.PI / 12;
    console.log(selected.userData.info.title,
        "pos:", [selected.position.x, selected.position.y, selected.position.z],
        "rotZ:", Math.round(selected.rotation.z * 180 / Math.PI));
});
*/