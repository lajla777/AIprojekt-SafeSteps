import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

// kocka
const geometry = new THREE.BoxGeometry(0.4, 0.4, 0.4);

const material = new THREE.MeshBasicMaterial({
    color: 0xa67be6
});

const cube = new THREE.Mesh(geometry, material);

scene.add(cube);

// osi
cube.add(new THREE.AxesHelper(0.5));

// grid 
let grid = null;

// ToF tocke
const MAX_TOF = 20000;
const tofMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.02, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5555 }),
    MAX_TOF
);
tofMesh.count = 0;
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
}

const dummy = new THREE.Object3D();
const TOF_DIR = new THREE.Vector3(0, 0, -1);

function addTofPoint(p) {
    if (p.tof_distance_m == null || tofMesh.count >= MAX_TOF) return;

    const dir = TOF_DIR.clone().applyQuaternion(cube.quaternion);
    const pos = cube.position.clone().addScaledVector(dir, p.tof_distance_m);

    dummy.position.copy(pos);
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
    if (currentIndex < points.length) {
        const point = points[currentIndex++];
        updateCube(point);
        addTofPoint(point);
    }
    controls.update();
    renderer.render(scene, camera);
}

loadData().then(animate).catch(console.error);