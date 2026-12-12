
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

// scena
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x13131f);

// kamera
const container = document.getElementById("glCanvas");

const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1,1000);

camera.position.set(5, -5, 5);
camera.up.set(0, 0, 1);
camera.lookAt(0, 0, 0);


// render
const renderer = new THREE.WebGLRenderer({
    antialias: true
});

renderer.setSize(
    container.clientWidth,
    container.clientHeight
);

container.appendChild(renderer.domElement);


// kocka
const geometry = new THREE.BoxGeometry(1, 1, 1);

const material = new THREE.MeshBasicMaterial({
    color: 0xa67be6
});

const cube = new THREE.Mesh(geometry, material);

scene.add(cube);


// grid
const grid = new THREE.GridHelper(10,10,0x777799,0x47475f);

grid.rotation.x = Math.PI / 2;

scene.add(grid);

// animacija
function animate() {

    requestAnimationFrame(animate);
    renderer.render(scene, camera);
}

animate();
