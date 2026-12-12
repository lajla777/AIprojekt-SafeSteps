const canvas = document.getElementById("glCanvas");
const gl = canvas.getContext("webgl2");

const slider = document.getElementById("pathSlider");
const sampleLabel = document.getElementById("sampleLabel");
const statusText = document.getElementById("status");

const playButton = document.getElementById("playButton");
const pauseButton = document.getElementById("pauseButton");
const resetButton = document.getElementById("resetButton");

const zLabel = document.getElementById("zScaleLabel");

const mat4 = glMatrix.mat4;
const vec3 = glMatrix.vec3;
const quat = glMatrix.quat;

let points = [];

let currentIndex = 0;
let playing = false;

let program;
let positionBuffer;

let modelProgram;
let human = null;

let projection = mat4.create();
let view = mat4.create();

let cubeVertices = [
    // Sprednja stran
    -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,
    -0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,

    // Zadnja stran
    -0.5, -0.5, -0.5,  -0.5,  0.5, -0.5,   0.5,  0.5, -0.5,
    -0.5, -0.5, -0.5,   0.5,  0.5, -0.5,   0.5, -0.5, -0.5,

    // Leva stran
    -0.5, -0.5, -0.5,  -0.5, -0.5,  0.5,  -0.5,  0.5,  0.5,
    -0.5, -0.5, -0.5,  -0.5,  0.5,  0.5,  -0.5,  0.5, -0.5,

    // Desna stran
     0.5, -0.5, -0.5,   0.5,  0.5, -0.5,   0.5,  0.5,  0.5,
     0.5, -0.5, -0.5,   0.5,  0.5,  0.5,   0.5, -0.5,  0.5,

    // Zgornja stran
    -0.5,  0.5, -0.5,  -0.5,  0.5,  0.5,   0.5,  0.5,  0.5,
    -0.5,  0.5, -0.5,   0.5,  0.5,  0.5,   0.5,  0.5, -0.5,

    // Spodnja stran
    -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5, -0.5,  0.5,
    -0.5, -0.5, -0.5,   0.5, -0.5,  0.5,  -0.5, -0.5,  0.5
];

const vertexShaderSource = `#version 300 es
in vec3 aPosition;

uniform mat4 uMVP;

void main() {
    gl_Position = uMVP * vec4(aPosition, 1.0);
}
`;

const fragmentShaderSource = `#version 300 es
precision highp float;

uniform vec4 uColor;

out vec4 outColor;

void main() {
    outColor = uColor;
}
`;

// Shader za 3D modele (z osvetlitvijo)
const modelVS = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;

uniform mat4 uMVP;
uniform mat4 uModel;

out vec3 vNormal;

void main() {
    vNormal = mat3(uModel) * aNormal;
    gl_Position = uMVP * vec4(aPosition, 1.0);
}
`;

const modelFS = `#version 300 es
precision highp float;

in vec3 vNormal;

uniform vec4 uColor;

out vec4 outColor;

void main() {
    float l = max(dot(normalize(vNormal), normalize(vec3(0.4, 0.3, 1.0))), 0.0);
    outColor = vec4(uColor.rgb * (0.3 + 0.7 * l), uColor.a);
}
`;

function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(shader));
        return null;
    }

    return shader;
}

function createProgram() {
    const vertexShader = createShader(
        gl.VERTEX_SHADER,
        vertexShaderSource
    );

    const fragmentShader = createShader(
        gl.FRAGMENT_SHADER,
        fragmentShaderSource
    );

    program = gl.createProgram();

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(program));
        return false;
    }

    gl.useProgram(program);

    positionBuffer = gl.createBuffer();

    return true;
}

function createModelProgram() {
    modelProgram = gl.createProgram();

    gl.attachShader(modelProgram, createShader(gl.VERTEX_SHADER, modelVS));
    gl.attachShader(modelProgram, createShader(gl.FRAGMENT_SHADER, modelFS));
    gl.linkProgram(modelProgram);

    if (!gl.getProgramParameter(modelProgram, gl.LINK_STATUS)) {
        console.error(gl.getProgramInfoLog(modelProgram));
        return false;
    }

    return true;
}

function resizeCanvas() {
    const ratio = window.devicePixelRatio || 1;

    const width = Math.floor(canvas.clientWidth * ratio);
    const height = Math.floor(canvas.clientHeight * ratio);

    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    gl.viewport(0, 0, canvas.width, canvas.height);

    mat4.perspective(
        projection,
        Math.PI / 4,
        canvas.width / canvas.height,
        0.1,
        1000
    );
}

function zOf(p) {
    return p.z || 0;
}

function setCamera() {
    if (points.length === 0) return;

    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const zs = points.map(p => zOf(p));

    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const centerZ = (Math.min(...zs) + Math.max(...zs)) / 2;

    const rangeX = Math.max(...xs) - Math.min(...xs);
    const rangeY = Math.max(...ys) - Math.min(...ys);
    const rangeZ = Math.max(...zs) - Math.min(...zs);

    const distance = Math.max(rangeX, rangeY, rangeZ, 2) * 2.5;

    mat4.lookAt(
        view,
        [centerX + distance, centerY - distance, centerZ + distance],
        [centerX, centerY, centerZ],
        [0, 0, 1]
    );
}

function drawGeometry(vertices, model, color, mode) {
    const mvp = mat4.create();
    mat4.multiply(mvp, projection, view);
    mat4.multiply(mvp, mvp, model);

    gl.useProgram(program);

    const positionLocation = gl.getAttribLocation(
        program, "aPosition"
    );

    const mvpLocation = gl.getUniformLocation(
        program, "uMVP"
    );

    const colorLocation = gl.getUniformLocation(
        program, "uColor"
    );

    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);

    gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(vertices),
        gl.DYNAMIC_DRAW
    );

    gl.enableVertexAttribArray(positionLocation);

    gl.vertexAttribPointer(
        positionLocation,
        3,
        gl.FLOAT,
        false,
        0,
        0
    );

    gl.uniformMatrix4fv(mvpLocation, false, mvp);
    gl.uniform4fv(colorLocation, color);

    gl.drawArrays(mode, 0, vertices.length / 3);
}

// ---------------------------------------------------------------
// 3D modeli (OBJ) in scena
// ---------------------------------------------------------------

async function loadOBJ(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(url + " ni najden.");
    }

    const text = await response.text();
    const pos = [];
    const nor = [];
    const data = [];

    for (const line of text.split("\n")) {
        const t = line.trim().split(/\s+/);

        if (t[0] === "v") {
            pos.push(t.slice(1, 4).map(Number));
        } else if (t[0] === "vn") {
            nor.push(t.slice(1, 4).map(Number));
        } else if (t[0] === "f") {
            const v = t.slice(1).map(s => s.split("/"));

            // Triangulacija (fan), če je ploskev večkotnik
            for (let i = 1; i < v.length - 1; i++) {
                for (const f of [v[0], v[i], v[i + 1]]) {
                    const normal = nor[f[2] - 1] || [0, 0, 1];
                    data.push(...pos[f[0] - 1], ...normal);
                }
            }
        }
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(data),
        gl.STATIC_DRAW
    );

    const pLoc = gl.getAttribLocation(modelProgram, "aPosition");
    const nLoc = gl.getAttribLocation(modelProgram, "aNormal");

    gl.enableVertexAttribArray(pLoc);
    gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 24, 0);

    gl.enableVertexAttribArray(nLoc);
    gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 24, 12);

    gl.bindVertexArray(null);

    return { vao, count: data.length / 6 };
}

function drawModel(model, matrix, color) {
    const mvp = mat4.create();
    mat4.multiply(mvp, projection, view);
    mat4.multiply(mvp, mvp, matrix);

    gl.useProgram(modelProgram);

    gl.uniformMatrix4fv(
        gl.getUniformLocation(modelProgram, "uMVP"), false, mvp
    );
    gl.uniformMatrix4fv(
        gl.getUniformLocation(modelProgram, "uModel"), false, matrix
    );
    gl.uniform4fv(
        gl.getUniformLocation(modelProgram, "uColor"), color
    );

    gl.bindVertexArray(model.vao);
    gl.drawArrays(gl.TRIANGLES, 0, model.count);
    gl.bindVertexArray(null);
}

// Položaji so v metrih. Prilagodi svoji poti.
const sceneObjects = [
    { file: "models/crossing.obj", pos: [0, 0, 0],   rotZ: 0,  color: [0.35, 0.35, 0.40, 1] },
    { file: "models/bench.obj",    pos: [4, 2, 0],   rotZ: 90, color: [0.60, 0.40, 0.25, 1] },
    { file: "models/bin.obj",      pos: [4, 3.5, 0], rotZ: 0,  color: [0.20, 0.50, 0.30, 1] }
];

async function loadScene() {
    if (!createModelProgram()) return;

    // Vsak model posebej, da manjkajoča datoteka ne ustavi ostalih
    for (const o of sceneObjects) {
        try {
            o.model = await loadOBJ(o.file);
        } catch (error) {
            console.warn("Model ni naložen:", error.message);
        }
    }

    try {
        human = await loadOBJ("models/human.obj");
    } catch (error) {
        console.warn("Model ni naložen:", error.message);
    }

    render();
}

function drawScene() {
    for (const o of sceneObjects) {
        if (!o.model) continue;

        const m = mat4.create();
        mat4.translate(m, m, o.pos);
        mat4.rotateZ(m, m, o.rotZ * Math.PI / 180);

        drawModel(o.model, m, o.color);
    }
}

// ---------------------------------------------------------------

function drawGrid() {
    const vertices = [];
    const size = getSceneSize();

    for (let i = -size; i <= size; i++) {
        // Črte v smeri X
        vertices.push(
            -size, i, 0,
             size, i, 0
        );

        // Črte v smeri Y
        vertices.push(
            i, -size, 0,
            i,  size, 0
        );
    }

    drawGeometry(
        vertices,
        mat4.create(),
        [0.28, 0.28, 0.40, 1],
        gl.LINES
    );
}

function getSceneSize() {
    if (points.length === 0) return 10;

    const xs = points.map(p => p.x);
    const ys = points.map(p => p.y);
    const zs = points.map(p => zOf(p));

    return Math.max(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...ys) - Math.min(...ys),
        Math.max(...zs) - Math.min(...zs),
        2
    ) * 1.5;
}

function drawPath() {
    if (points.length < 2) return;

    const vertices = [];

    for (const p of points) {
        vertices.push(p.x, p.y, zOf(p) + 0.03);
    }

    drawGeometry(
        vertices,
        mat4.create(),
        [0.42, 0.42, 0.60, 1],
        gl.LINE_STRIP
    );

    const trail = [];

    for (let i = 0; i <= currentIndex; i++) {
        trail.push(
            points[i].x,
            points[i].y,
            zOf(points[i]) + 0.05
        );
    }

    if (trail.length >= 6) {
        drawGeometry(
            trail,
            mat4.create(),
            [0.78, 0.52, 0.95, 1],
            gl.LINE_STRIP
        );
    }
}

function drawCube() {
    if (points.length === 0) return;

    const p = points[currentIndex];
    const z = zOf(p);

    const cubeSize = getSceneSize() * 0.04;

    // Polna orientacija iz kvaterniona
    let q;

    if (p.q && p.q.length === 4) {
        q = quat.fromValues(p.q[0], p.q[1], p.q[2], p.q[3]);
        quat.normalize(q, q);
    } else {
        q = quat.create();
        quat.rotateZ(q, q, p.yaw * Math.PI / 180);
    }

    const model = mat4.create();

    mat4.translate(model, model, [
        p.x,
        p.y,
        z + cubeSize * 0.5
    ]);

    const rot = mat4.create();
    mat4.fromQuat(rot, q);
    mat4.multiply(model, model, rot);

    // Podolgovata oblika: naprej = +X, levo = +Y, gor = +Z.
    mat4.scale(model, model, [
        cubeSize * 1.6,
        cubeSize * 0.8,
        cubeSize * 0.5
    ]);

    if (human) {
        // Človek stoji pokonci, zavrten samo po yaw
        const m = mat4.create();
        mat4.translate(m, m, [p.x, p.y, z]);
        mat4.rotateZ(m, m, p.yaw * Math.PI / 180);
        drawModel(human, m, [0.65, 0.48, 0.90, 1]);
    } else {
        drawGeometry(
            cubeVertices,
            model,
            [0.65, 0.48, 0.90, 1],
            gl.TRIANGLES
        );
    }

    // Puščica naprej (+X telesa), zavrtena s kvaternionom.
    const fwd = vec3.fromValues(1, 0, 0);
    vec3.transformQuat(fwd, fwd, q);

    const arrowLength = cubeSize * 2.5;
    const cz = z + cubeSize * 0.5;

    drawGeometry(
        [
            p.x, p.y, cz,
            p.x + fwd[0] * arrowLength,
            p.y + fwd[1] * arrowLength,
            cz + fwd[2] * arrowLength
        ],
        mat4.create(),
        [1.0, 0.78, 0.35, 1],
        gl.LINES
    );

    // Puščica gor (+Z telesa), da se vidi nagib (roll).
    const up = vec3.fromValues(0, 0, 1);
    vec3.transformQuat(up, up, q);

    drawGeometry(
        [
            p.x, p.y, cz,
            p.x + up[0] * arrowLength * 0.6,
            p.y + up[1] * arrowLength * 0.6,
            cz + up[2] * arrowLength * 0.6
        ],
        mat4.create(),
        [0.45, 0.70, 1.0, 1],
        gl.LINES
    );

    // Navpična črta do tal
    drawGeometry(
        [p.x, p.y, 0, p.x, p.y, z],
        mat4.create(),
        [0.35, 0.85, 0.65, 1],
        gl.LINES
    );

    const pitch = p.pitch !== undefined ? p.pitch.toFixed(1) : "-";
    const roll = p.roll !== undefined ? p.roll.toFixed(1) : "-";

    zLabel.textContent =
        `višina: ${(p.z || 0).toFixed(3)} m | pitch: ${pitch}° | roll: ${roll}°`;
}

function render() {
    if (!gl || !program) return;

    resizeCanvas();

    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.075, 0.075, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (points.length === 0) return;

    drawGrid();
    drawScene();
    drawPath();
    drawCube();

    sampleLabel.textContent =
        `${currentIndex + 1} / ${points.length}`;
}

function updateIndex(index) {
    currentIndex = Math.max(
        0,
        Math.min(index, points.length - 1)
    );

    slider.value = currentIndex;
    render();
}

async function loadPath() {
    try {
        const response = await fetch("./path_data.json");

        if (!response.ok) {
            throw new Error("path_data.json ni najden.");
        }

        const data = await response.json();

        points = data.points;

        if (!points || points.length === 0) {
            throw new Error("Datoteka ne vsebuje točk poti.");
        }

        slider.max = points.length - 1;
        slider.value = 0;

        setCamera();
        updateIndex(0);

        statusText.textContent =
            `Naloženih ${points.length} vzorcev poti.`;

    } catch (error) {
        console.error(error);
        statusText.textContent =
            "Napaka pri nalaganju: " + error.message;
    }
}

slider.addEventListener("input", () => {
    updateIndex(Number(slider.value));
});

playButton.addEventListener("click", () => {
    playing = true;
});

pauseButton.addEventListener("click", () => {
    playing = false;
});

resetButton.addEventListener("click", () => {
    playing = false;
    updateIndex(0);
});

function animate() {
    if (playing && points.length > 0) {
        if (currentIndex < points.length - 1) {
            updateIndex(currentIndex + 1);
        } else {
            playing = false;
        }
    }

    requestAnimationFrame(animate);
}

if (!gl) {
    statusText.textContent = "WebGL 2 ni podprt v tem brskalniku.";
} else if (createProgram()) {
    loadPath();
    loadScene();
    animate();
}

window.addEventListener("resize", render);