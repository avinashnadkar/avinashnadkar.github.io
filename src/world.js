// The toy world: a short film about Avinash, and a free-ride mode on his bike. Everything except the character is built from primitives.
import {
    WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Object3D, Shape, Path, ExtrudeGeometry, BoxGeometry, SphereGeometry,
    CylinderGeometry, ConeGeometry, TorusGeometry, PlaneGeometry, CircleGeometry, IcosahedronGeometry, BufferGeometry, Float32BufferAttribute,
    LineSegments, LineBasicMaterial, MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, DirectionalLight, HemisphereLight,
    AnimationMixer, Vector3, Quaternion, Color, Fog, MeshPhysicalMaterial, SpotLight, PMREMGenerator, ACESFilmicToneMapping, BackSide, DoubleSide,
    AdditiveBlending, RepeatWrapping, ShapeGeometry, ShaderMaterial, PointLight, Points, PointsMaterial, OctahedronGeometry, NormalBlending, NoColorSpace, WebGLRenderTarget, HalfFloatType, Vector2,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLYPHS } from './letters.js';

const C = { haze: 0x111a3c, ink: 0x0a0f22, white: 0xe9e6df, sun: 0xd99a2b, mint: 0x1f5c45, pink: 0x8e1822, cobalt: 0x24409c };   // night, snow, brass, fir and oxblood
const FILM = 20.5, TEAR = 2.9;                           // seconds
const CHAPTERS = [0, 3, 6.9, 10.2, 14.3, 18.1];          // when each caption appears
const ZONES = [0, 15, 30, 50, 70, 89];                    // where each chapter lives along x
const RING = { x: 45, z: 0, a: 86, b: 46 };                // the loop road around the town
const WILD = 6;                                           // the caption for open country
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const pop = v => { v = clamp(v) - 1; return 1 + 2.7 * v ** 3 + 1.7 * v ** 2; };
const track = (keys, t) => {
    if (t <= keys[0][0]) return keys[0].slice(1);
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
        const a = keys[i - 1], b = keys[i], k = smooth((t - a[0]) / (b[0] - a[0]));
        return a.slice(1).map((v, n) => v + (b[n + 1] - v) * k);
    }
    return keys.at(-1).slice(1);
};

const WALK = [[0, 0], [2.6, 0], [3.7, 12.6], [5.8, 16], [7, 30], [9.4, 30], [10.6, 42.5], [11.5, 48.75], [13.3, 49.2], [14.4, 62.6], [17.8, 86], [18.1, 86], [18.6, 89]];
// Camera relative to its subject: offset x, height, distance, look-at offset x, look-at height
const SHOTS = [[0, -7, 11, 22, 0, 1], [1.5, -0.3, 1.6, 4.9, -0.75, 1.1], [2.6, -0.3, 1.6, 4.7, -0.75, 1.1], [3.9, -2, 2.4, 10.4, 0.4, 2.2], [5.8, 0.4, 2, 9.4, -0.5, 2], [7.2, -2, 2.3, 5.6, -0.5, 0.95],
    [9.2, -1.5, 2.1, 5, -0.4, 0.95], [10.6, -2.5, 1.7, 7, 1.5, 1.1], [11.5, -1.2, 2.4, 8, 0.9, 1.3], [13, 0.2, 2.4, 8, 0.6, 1.3], [14.5, 2.4, 1.3, 5.4, 0, 1], [16.2, 3.4, 1.5, 7.5, 0.6, 1.3], [17.8, 0, 2.4, 11, 1, 2], [19.2, 0, 2.2, 9.6, 0, 2.7]];

const CODE = ['const avinash = {', '  builds: ["AI agents", "web apps"],', '  plays: "football",', '  rides: "bikes",', '};', '', 'ship(avinash);'];

// The rip between two worlds: a ragged, glowing ocean-blue line that crosses the screen and leaves the canvas see-through behind it.
const RIP = `
    uniform float tear, clock, aspect;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
    float rip(vec2 p) {
        float line = mix(-.45, aspect + .45, tear) + (p.y - .5) * .2 + (noise(vec2(p.y * 2.4, clock * .5)) - .5) * .34;
        line += (noise(vec2(p.y * 9., clock * .9 + 7.)) - .5) * .13 + (noise(vec2(p.y * 38., clock * 1.6) + p.x * 5.) - .5) * .05;
        return p.x - line;
    }
`;
const BURN = `
    if (tear > 0.) {
        float d = rip(at), world = smoothstep(-.003, .003, d), reach = abs(d);
        float core = exp(-reach * 85.), halo = exp(-reach * 10.) * (.5 + .7 * noise(at * 8. + vec2(0., -clock * 2.5)));
        vec2 g = at * 24. + vec2(sin(at.y * 6. + clock) * .6, -clock * 3.2), cell = floor(g);
        float h = hash(cell), ember = step(.8, h) * smoothstep(.2, .02, length(fract(g) - .5 - vec2(hash(cell + 3.), hash(cell + 9.)) * .5 + .25)) * exp(-reach * 5.) * (.6 + .4 * sin(clock * 14. + h * 90.));
        vec3 fire = vec3(0., .36, .95) * halo * .95 + vec3(.5, .95, 1.) * core * 1.5 + vec3(.15, .85, 1.) * ember * 1.7;   // ocean: deep blue, foam and spray
        vec3 lit = min(gl_FragColor.rgb * (1. - .55 * exp(-max(d, 0.) * 13.)) * world + fire, 1.);
        gl_FragColor = vec4(lit, max(world, min(1., max(core, halo * .45))));
    } else gl_FragColor.a = 1.;
`;

// Christmas things only come out in December and the first days of January.
const christmas = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() < 7);

export async function createWorld(canvas, onCaption, character, festive = christmas()) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await character, '');

    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.4 : 1.5));
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = ACESFilmicToneMapping;
    const small = innerWidth < 700;
    const scene = new Scene();
    scene.fog = new Fog(C.haze, 22, 62);
    const pmrem = new PMREMGenerator(renderer), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture; scene.environmentIntensity = 0.16;     // soft reflections on paint and metal
    room.dispose(); pmrem.dispose();
    const camera = new PerspectiveCamera(40, 1, 0.1, 140);
    scene.add(camera);

    // What a camera adds: light that spills around bright things.
    const lens = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 2 }));
    const spill = new UnrealBloomPass(new Vector2(1, 1), 0.36, 0.5, 1.7);
    const spread = spill.setSize.bind(spill); spill.setSize = (x, y) => spread(x / 2, y / 2);   // a blur doesn't need every pixel
    lens.addPass(new RenderPass(scene, camera)); lens.addPass(spill);
    const print = new OutputPass(), rip = print.uniforms; Object.assign(rip, { tear: { value: 0 }, clock: { value: 0 }, aspect: { value: 1 } });
    print.material.fragmentShader = print.material.fragmentShader.replace('void main() {', `${RIP}\n void main() { vec2 at = vec2(vUv.x * aspect, vUv.y);`)
        .replace('texture2D( tDiffuse, vUv )', 'texture2D( tDiffuse, tear > 0. ? vUv + exp(-abs(rip(at)) * 14.) * .02 * (vec2(noise(at * 20. + clock * 3.), noise(at * 20. - clock * 3.)) - .5) : vUv )')
        .replace(/\}\s*$/, `${BURN}}`);
    lens.addPass(print);
    const hot = (color, k) => new Color(color).multiplyScalar(k);      // brighter than white, so the lens catches it

    /* Night, with a spotlight that follows him */
    const heaven = new HemisphereLight(0x6f86e0, 0x1c2650, 0.5); scene.add(heaven);
    const sun = new DirectionalLight(0xa9c0ff, 0.6);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14, near: 1, far: 60 });
    sun.shadow.normalBias = 0.04;
    const spot = new SpotLight(0xfff0d2, 620, 26, 0.27, 0.55, 2);
    spot.castShadow = true;
    spot.shadow.mapSize.setScalar(1024); spot.shadow.normalBias = 0.03; spot.shadow.camera.near = 3;
    const rim = new SpotLight(0x9db8ff, 150, 18, 0.5, 1, 2);       // cool light from behind, to cut him out of the dark
    const lamp = new SpotLight(0xfff0c8, 0, 17, 0.42, 0.7, 1.6);   // the bike's headlight
    scene.add(sun, sun.target, spot, spot.target, rim, rim.target, lamp, lamp.target);

    const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; };
    const sky = new Mesh(new SphereGeometry(120, 24, 24), new MeshBasicMaterial({ side: BackSide, fog: false, depthWrite: false, toneMapped: false, map: paint(4, 512, g => {
        const f = g.createLinearGradient(0, 0, 0, 512);
        [[0, '#01030d'], [0.3, '#050a22'], [0.42, '#0b1436'], [0.485, '#1d2a55'], [0.5, '#111a3c'], [1, '#111a3c']].forEach(([at, c]) => f.addColorStop(at, c));
        g.fillStyle = f; g.fillRect(0, 0, 4, 512);
    }) }));
    sky.renderOrder = -1; scene.add(sky);
    const blob = paint(64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#fff'); f.addColorStop(0.25, 'rgba(255,255,255,.45)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
    const blob2 = paint(128, 128, g => { const f = g.createRadialGradient(64, 64, 0, 64, 64, 64); f.addColorStop(0, '#fff'); f.addColorStop(0.5, 'rgba(255,255,255,.85)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); });
    const dots = (list, color, size, opts = {}) => { const p = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(list, 3)), new PointsMaterial({ color, size, map: blob, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, ...opts })); p.frustumCulled = false; return p; };
    const stars = [];
    for (let i = 0; i < 520; i++) { const a = Math.random() * Math.PI * 2, up = 0.03 + Math.random() * 0.75, f = Math.sqrt(1 - up * up) * 112; stars.push(Math.cos(a) * f, up * 112, Math.sin(a) * f); }
    sky.add(dots(stars, 0xdfe6ff, 1.15, { fog: false }), dots(stars.slice(0, 120).map((v, i) => (i % 3 === 1 ? v * 0.9 + 4 : -v)), 0xffffff, 2.1, { fog: false }));
    const face0 = paint(128, 128, g => { g.fillStyle = '#f4efe0'; g.fillRect(0, 0, 128, 128); [[40, 44, 22], [66, 36, 15], [78, 62, 18], [50, 74, 12], [88, 88, 9], [30, 72, 8], [64, 98, 7]].forEach(([x, y, q]) => { const f = g.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, 'rgba(120,120,135,.6)'); f.addColorStop(1, 'rgba(120,120,135,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); }); });
    const moon = new Mesh(new CircleGeometry(2.1, 48), new MeshBasicMaterial({ map: face0, color: hot(0xffffff, 1.25), fog: false })); moon.position.set(30, 25, -98); moon.lookAt(0, 0, 0);
    sky.add(moon, dots([30, 25, -97], 0x7f93d8, 30, { fog: false, opacity: 0.35 }));
    const ridges = [];
    // Two ridges of far forest, drawn as ragged silhouettes against the sky.
    [[96, 9, 0x1a2650, 1], [84, 5.2, 0x0d1533, 7]].forEach(([dist, tall, color, k]) => {
        const p = [], N = 1500, top = i => { const a = i / N * Math.PI * 2; return tall * (0.55 + 0.3 * Math.sin(a * 5 + k) + 0.18 * Math.sin(a * 11 + k * 3) + 0.08 * Math.sin(a * 23 + k)) + (i % 2 ? 0.25 * Math.abs(Math.sin(i * 7.3)) : 0.2 + 1.1 * Math.abs(Math.sin(i * 12.9 + k) * Math.sin(i * 4.7))); };
        for (let i = 0; i < N; i++) { const q = j => { const a = j / N * Math.PI * 2; return [Math.cos(a) * dist, Math.sin(a) * dist]; }, [ax, az] = q(i), [bx, bz] = q(i + 1), h = top(i), l = top((i + 1) % N); p.push(ax, -3, az, bx, -3, bz, bx, l, bz, ax, -3, az, bx, l, bz, ax, h, az); }
        const m = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3)), new MeshBasicMaterial({ color, fog: false, side: DoubleSide })); m.frustumCulled = false; sky.add(m); ridges.push(m);
    });
    const beam = new Mesh(new CylinderGeometry(0.1, 2.3, 1, 48, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2), new ShaderMaterial({
        uniforms: { show: { value: 1 } }, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
        vertexShader: 'varying vec3 n, e; varying float d; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -p.xyz; d = position.z; gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform float show; varying vec3 n, e; varying float d; void main() { float soft = pow(abs(dot(normalize(n), normalize(e))), 3.); gl_FragColor = vec4(vec3(1., .9, .68) * soft * show * .05 * pow(1. - clamp(d, 0., 1.), 1.3), 1.); }',
    }));
    scene.add(beam);
    let show = 1;                                           // 1 on foot: a stage spotlight. 0 on the bike: just a little fill, so the street lights do the work
    const stage = (riding, dt) => {
        show += ((riding ? 0 : 1) - show) * (1 - 0.94 ** (dt * 60));
        spot.intensity = 130 + show * 330; spot.angle = 0.5 - show * 0.23; spot.penumbra = 1 - show * 0.4;
        beam.visible = show > 0.02; beam.material.uniforms.show.value = show;
    };
    const light = (x, y, z) => {
        spot.position.set(x - 2.6, y + 8.6, z + 4.6); spot.target.position.set(x, y + 0.7, z);
        rim.position.set(x + 3.2, y + 4.2, z - 5); rim.target.position.set(x, y + 1, z);
        beam.position.copy(spot.position); beam.lookAt(spot.target.position); beam.scale.set(1, 1, spot.position.distanceTo(spot.target.position) + 0.6);
    };

    const mats = new Map();
    const mat = (color, roughness = 0.65) => {
        const key = `${color}/${roughness}`;
        if (!mats.has(key)) mats.set(key, roughness < 0.45 ? new MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: 0.12 }) : new MeshStandardMaterial({ color, roughness }));
        return mats.get(key);
    };
    const add = (parent, geo, m, x = 0, y = 0, z = 0) => {
        const mesh = new Mesh(geo, typeof m === 'number' ? mat(m) : m);
        mesh.position.set(x, y, z);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    };
    const metal = (color, roughness = 0.25) => new MeshStandardMaterial({ color, roughness, metalness: 1, envMapIntensity: 3 });
    const box = (p, c, w, h, d, x, y, z) => add(p, new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18), c, x, y, z);
    const flat = (c, w, d, x, z, y) => { const m = add(scene, new PlaneGeometry(w, d).rotateX(-Math.PI / 2), c, x, y, z); m.castShadow = false; return m; };
    const bar = (p, c, r, a, b) => {
        const d = new Vector3().subVectors(b, a), m = add(p, new CylinderGeometry(r, r, d.length(), 10), c);
        m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
        return m;
    };
    const V = (x, y, z) => new Vector3(x, y, z);
    const pops = [];                                        // things that spring up: { o, at }
    const popIn = (o, at) => { pops.push({ o, at, size: o.scale.x }); return o; };
    const place = (x, z, at) => { const g = new Group(); g.position.set(x, 0, z); scene.add(g); if (at !== undefined) popIn(g, at); return g; };
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    // A speckled surface, so grass, tarmac and earth catch the light unevenly.
    const speckle = (base, spots, n, size = 256) => {
        const t = paint(size, size, g => { g.fillStyle = base; g.fillRect(0, 0, size, size); for (let i = 0; i < n; i++) { g.fillStyle = spots[i % spots.length]; g.globalAlpha = 0.15 + rand() * 0.35; const d = 1 + rand() * 3; g.fillRect(rand() * size, rand() * size, d, d); } });
        t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; return t;
    };
    const surface = (map, rx, ry) => { const t = map.clone(); t.repeat.set(rx, ry); return new MeshStandardMaterial({ map: t, roughness: 0.95 }); };
    const turf = speckle('#3f8158', ['#2f6d48', '#4f9565', '#357050', '#5fa070'], 5000), snow = speckle('#dfe6f7', ['#c9d4ee', '#f6f8ff', '#d2dbf2', '#ffffff'], 4500), tar = speckle('#2c2e36', ['#1d1f26', '#4a4d58', '#23252c'], 7000), soil = speckle('#8b7a78', ['#6d5f5c', '#95857f', '#b9bfd0'], 4000);
    const field = (size, fn) => { const t = paint(size, size, g => { const d = g.createImageData(size, size); for (let i = 0; i < size * size; i++) { const v = 255 * clamp(fn(i % size / size * Math.PI * 2, (i / size | 0) / size * Math.PI * 2)); d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0); }); t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = RepeatWrapping; return t; };
    const drift = field(256, (x, y) => 0.5 + 0.15 * Math.sin(x + 2 * Math.sin(y)) * Math.cos(y - Math.sin(x)) + 0.1 * Math.sin(2 * x + 2 * Math.sin(y)) * Math.sin(3 * y + Math.sin(x)) + 0.04 * Math.sin(5 * x + 3 * y) * Math.cos(4 * y - 3 * x) + rand() * 0.1);
    const damp = field(256, (x, y) => 0.5 + 0.28 * Math.sin(2 * x + Math.sin(3 * y)) * Math.cos(y + Math.sin(x)) + rand() * 0.22);
    const tarmac = (rx, ry) => { const m = surface(tar, rx, ry); m.roughnessMap = damp.clone(); m.roughnessMap.repeat.set(rx / 2, ry / 2); m.roughness = 0.8; m.bumpMap = m.map; m.bumpScale = 1.5; m.envMapIntensity = 2; return m; };
    const ground = flat(surface(snow, 60, 60), 360, 360, 45, 0, 0); ground.material.color.set(0x8c9bc4); ground.material.bumpMap = drift.clone(); ground.material.bumpMap.repeat.set(60, 60); ground.material.bumpScale = 7;

    /* Roads: a path through town, a street, and a loop through open country */
    flat(surface(soil, 26, 1), 52, 1.9, 15, 0, 0.012);
    flat(tarmac(18, 1.2), 69, 4.4, 95.5, 0, 0.02);
    const oval = (o, a, b) => { o.absellipse(0, 0, a, b, 0, Math.PI * 2); return o; };
    const band = (w, m, y) => { const o = oval(new Shape(), RING.a + w, RING.b + w); o.holes = [oval(new Path(), RING.a - w, RING.b - w)]; const r = add(scene, new ShapeGeometry(o, 90).rotateX(-Math.PI / 2), m, RING.x, y, RING.z); r.castShadow = false; };
    const loop = tar.clone(); loop.repeat.set(0.25, 0.25);
    band(2.2, Object.assign(tarmac(0.25, 0.25), { map: loop }), 0.016); band(0.07, mat(0x8d93a8, 0.8), 0.03);
    const offRing = (x, z) => Math.abs(Math.hypot((x - RING.x) / RING.a, (z - RING.z) / RING.b) - 1) * RING.b;

    /* Scenery that never runs out: every item lives on a tile that repeats around the rider, and fog hides the seam */
    const dummy = new Object3D(), TILE = 136;
    const near = (v, f, t = TILE) => f + ((((v - f + t / 2) % t) + t) % t) - t / 2;
    const lumpy = (geo, amount) => { const p = geo.attributes.position, v = new Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + amount * Math.sin(v.x * 9 + v.y * 7) * Math.cos(v.z * 8 - v.y * 5); p.setXYZ(i, v.x * k, v.y * k, v.z * k); } geo.computeVertexNormals(); return geo; };
    // A fir built the way foliage is in games: painted boughs on cards, set in whorls around the trunk.
    const bough = paint(512, 256, g => {
        g.lineCap = 'round';
        const needles = (x0, y0, x1, y1, len, w) => {
            const n = Math.hypot(x1 - x0, y1 - y0) / 1.7, a = Math.atan2(y1 - y0, x1 - x0);
            for (let i = 0; i < n; i++) for (const side of [-1, 1]) {
                const f = i / n, b = a + side * (0.65 + Math.random() * 0.45), l = len * (1.05 - f * 0.55) * (0.7 + Math.random() * 0.5), x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f, snowy = Math.random() < (side < 0 ? 0.2 : 0.05);
                g.strokeStyle = snowy ? `rgba(226,234,250,${0.7 + Math.random() * 0.3})` : `hsl(${138 + Math.random() * 24} ${38 + Math.random() * 20}% ${14 + Math.random() * 18}%)`; g.lineWidth = snowy ? w * 1.35 : w;
                g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke();
            }
        };
        g.strokeStyle = '#3b2a20'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 128); g.lineTo(470, 128); g.stroke();
        for (let i = 0; i < 9; i++) { const x = 20 + i * 48, l = 128 * (1 - i / 11); for (const k of [-1, 1]) needles(x, 128, x + l * 0.85, 128 + k * l * 0.72, 24, 2.4); }
        needles(0, 128, 492, 128, 27, 2.5);
    });
    bough.anisotropy = 8;
    const tips = [];
    const fir = mergeGeometries(Array.from({ length: 15 }, (_, l) => {
        const f = l / 14, long = 1.12 * (1 - f) ** 0.9 + 0.13, n = Math.round(9 - f * 4);
        return Array.from({ length: n }, (_, k) => {
            const turn = k / n * Math.PI * 2 + l * 2.4, len = long * (0.86 + rand() * 0.26), droop = -0.34 + f * 0.75 + rand() * 0.12, y = 0.5 + f * 2.5;
            tips.push([Math.cos(turn) * Math.cos(droop) * len * 0.88, y + Math.sin(droop) * len * 0.88, -Math.sin(turn) * Math.cos(droop) * len * 0.88]);
            return [-0.62, 0.62].map(roll => {
                const g = new PlaneGeometry(len, len * 0.56).translate(len / 2, 0, 0).rotateX(roll - Math.PI / 2).rotateZ(droop).rotateY(turn).translate(0, y, 0), p = g.attributes.position, nrm = [], c = [];
                for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), out = Math.hypot(x, z); nrm.push(x / (out + 0.2) * 0.8, 0.62, z / (out + 0.2) * 0.8); const v = 0.3 + 0.75 * clamp(out / (long * 0.9)); c.push(v, v, v); }
                return g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)).setAttribute('color', new Float32BufferAttribute(c, 3));
            });
        }).flat();
    }).flat());
    const needle = new MeshStandardMaterial({ map: bough, vertexColors: true, alphaTest: 0.35, side: DoubleSide, roughness: 0.9, envMapIntensity: 0.6 });
    needle.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };
    const BULBS = (festive ? [0xffa63d, 0xffa63d, 0xff3b30, 0xffa63d, 0x3f8cff, 0xffa63d, 0x39d98a] : [0xffa63d]).map(c => new Color(c));        // mostly warm white
    const string = odd => mergeGeometries(tips.filter((_, i) => i % 2 === odd).map(([x, y, z], i) => {
        const g = new OctahedronGeometry(0.026).translate(x, y, z), c = BULBS[(i * 3 + odd) % BULBS.length];
        return g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c.toArray()).flat(), 3));
    }));
    const star = new Shape(); for (let i = 0; i < 10; i++) star[i ? 'lineTo' : 'moveTo'](Math.sin(i * Math.PI / 5) * (i % 2 ? 0.08 : 0.19), Math.cos(i * Math.PI / 5) * (i % 2 ? 0.08 : 0.19));
    const trees = Array.from({ length: small ? 170 : 260 }, (_, i) => ({ x: rand() * TILE, z: rand() * TILE, s: 0.85 + rand() * 1.1, gift: i % 4 === 0, px: 0, pz: 1e6 }));
    const instanced = (geo, m, n) => { const o = new InstancedMesh(geo, m, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
    const trunks = instanced(new CylinderGeometry(0.02, 0.1, 3.1, 8).translate(0, 1.55, 0), mat(0x6f4a3a, 0.95), trees.length);
    const bulb = () => new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), twinkle = [bulb(), bulb()];
    const crowns = [[fir, needle], [string(0), twinkle[0]], [string(1), twinkle[1]], [new ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: false }).scale(0.62, 0.62, 0.62).translate(0, 3.26, -0.02), new MeshBasicMaterial({ color: hot(0xffc870, 1.9) })]].map(([g, m], i) => { const o = instanced(g, m, trees.length); o.castShadow = !i; return o; });

    /* Pumpkin lanterns */
    const gourd = new SphereGeometry(0.3, 40, 18);
    for (let i = 0, p = gourd.attributes.position; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 - 0.09 * Math.abs(Math.cos(Math.atan2(z, x) * 5)); p.setXYZ(i, x * k * 1.12, p.getY(i) * 0.84 + 0.24, z * k * 1.12); }
    gourd.computeVertexNormals();
    const carve = pts => { const o = new Shape(); pts.forEach(([x, y], i) => o[i ? 'lineTo' : 'moveTo'](x, y)); return new ShapeGeometry(o); };
    const face = mergeGeometries([carve([[-0.15, 0.27], [-0.05, 0.27], [-0.1, 0.36]]), carve([[0.05, 0.27], [0.15, 0.27], [0.1, 0.36]]), carve([[-0.18, 0.2], [-0.1, 0.17], [-0.06, 0.2], [0, 0.16], [0.06, 0.2], [0.1, 0.17], [0.18, 0.2], [0.1, 0.1], [0, 0.07], [-0.1, 0.1]])]);
    for (let i = 0, p = face.attributes.position; i < p.count; i++) { const x = p.getX(i), y = (p.getY(i) - 0.24) / 0.84; p.setZ(i, Math.sqrt(Math.max(0, 0.112 - x * x - y * y)) + 0.012); }
    const PATCH = [[-4.5, 1.7], [-3.6, 2.1], [1.7, -2.4], [2.2, -2.8], [9, 1.8], [21.5, -1.8], [22.3, -2.2], [33.9, 1.3], [38.6, -1.8], [46.6, -6.9], [53.8, -6.9], [54.5, -6.6], [61.2, -3], [71, -3.2], [80, -3.1], [84.4, -3], [85, -3.5], [93.4, -3], [94.2, -3.4], [101, 3.2], [111, -3.2]];
    const most = PATCH.length + trees.length, gourds = instanced(gourd, new MeshStandardMaterial({ color: 0xb8500f, roughness: 0.62, emissive: 0x7a2000, emissiveIntensity: 0.3 }), most), faces = instanced(face, new MeshBasicMaterial({ color: hot(0xff9a2e, 2.2) }), most), stems = instanced(new CylinderGeometry(0.025, 0.045, 0.14, 8).translate(0, 0.53, 0), mat(0x47562c), most);
    faces.castShadow = false;

    /* London street lights: along the path, the street and the loop road */
    const LAMPS = [...[-7, 8.8, 23, 37.5].map(x => [x, -1.75]), [2.9, -4], ...[65, 75, 83, 97, 107, 117, 127].map(x => [x, -2.95]), ...[102, 112, 122].map(x => [x, 2.95])];
    for (let i = 0; i < 34; i++) { const a = i / 34 * Math.PI * 2, x = RING.x + Math.cos(a) * (RING.a + 3), z = RING.z + Math.sin(a) * (RING.b + 3); if (Math.abs(z) > 5) LAMPS.push([x, z]); }
    const turned = [[0.2, 0.24, 0.16, 0.08], [0.13, 0.17, 0.3, 0.3], [0.1, 0.13, 0.12, 0.5], [0.05, 0.075, 2.1, 1.6], [0.09, 0.06, 0.1, 2.68], [0.17, 0.06, 0.12, 2.82], [0.06, 0.27, 0.2, 3.46], [0.02, 0.05, 0.14, 3.62]];
    const post = mergeGeometries([...turned.map(([t, b, h, y]) => new CylinderGeometry(t, b, h, 12).translate(0, y, 0)), new CylinderGeometry(0.018, 0.018, 0.72, 8).rotateZ(Math.PI / 2).translate(0, 2.5, 0), ...[-0.36, 0.36].map(x => new SphereGeometry(0.035, 8, 6).translate(x, 2.5, 0)), ...[0, 1, 2, 3].map(i => new CylinderGeometry(0.014, 0.014, 0.52, 6).rotateZ(-0.14).translate(0.2, 3.12, 0).rotateY(i * Math.PI / 2 + Math.PI / 4)), new SphereGeometry(0.045, 10, 8).translate(0, 3.72, 0)]);
    const posts = instanced(post, new MeshStandardMaterial({ color: 0x10151f, roughness: 0.45, metalness: 0.5 }), LAMPS.length);
    const panes = instanced(new CylinderGeometry(0.22, 0.14, 0.48, 4).rotateY(Math.PI / 4).translate(0, 3.12, 0), new MeshBasicMaterial({ color: hot(0xffb866, 3.2) }), LAMPS.length); panes.castShadow = false;
    const pools = instanced(new PlaneGeometry(8.5, 8.5).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0xff9a42, map: blob, transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false }), LAMPS.length); pools.castShadow = pools.receiveShadow = false;
    LAMPS.forEach(([x, z], i) => { dummy.position.set(x, 0, z); dummy.updateMatrix(); [posts, panes].forEach(m => m.setMatrixAt(i, dummy.matrix)); dummy.position.y = 0.05; dummy.updateMatrix(); pools.setMatrixAt(i, dummy.matrix); });
    scene.add(dots(LAMPS.flatMap(([x, z]) => [x, 3.12, z]), 0xffa550, 3, { opacity: 0.3 }));
    if (festive) scene.add(dots(PATCH.flatMap(([x, z]) => [x, 0.3, z + 0.3]), 0xff7a1a, 1, { opacity: 0.3 }));
    const glows = [0, 1, 2].map(() => { const l = new PointLight(0xffb15c, 0, 13, 1.7); scene.add(l); return l; });   // real light only where he is

    /* Snowfall */
    const flakes = Array.from({ length: small ? 420 : 800 }, () => [rand() * 44, rand() * 15, rand() * 44, 0.7 + rand() * 0.8]), falling = dots(flakes.flatMap(() => [0, 0, 0]), 0xffffff, 0.13, { blending: NormalBlending, opacity: 0.95 });
    scene.add(falling);
    const stones = Array.from({ length: 70 }, () => ({ x: rand() * TILE, z: rand() * TILE, s: 0.1 + rand() * 0.3 }));
    const rocks = instanced(lumpy(new IcosahedronGeometry(1, 2), 0.14), mat(0x6d748a, 0.95), stones.length);
    const inTown = (x, z) => x > -13 && x < 108 && z > -8.6 && z < 13;
    const set = (m, i, x, y, z, s, sy = s, turn = x) => { dummy.position.set(x, y, z); dummy.rotation.set(0, turn, 0); dummy.scale.set(s, sy, s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); };
    function scenery(fx, fz, t) {
        let all = 0, r = 0, g = 0;
        const lantern = (x, z, size, turn) => { if (!festive) return; [gourds, faces, stems].forEach(m => set(m, g, x, 0, z, size, undefined, turn)); g++; };
        PATCH.forEach(([x, z], i) => lantern(x, z, 0.5 + i % 3 * 0.16, Math.sin(i * 2) * 0.5));
        for (const k of trees) {
            const x = near(k.x, fx), z = near(k.z, fz - 18), front = smooth((9 - (z - fz)) / 6) * smooth((z - fz + 35) / 7);   // trees between him and the camera duck out of the way
            k.pz = 1e6;
            if (front < 0.02 || inTown(x, z) || offRing(x, z) < 4 || Math.abs(z) < 4 && x > 100 && x < 133) continue;
            k.px = x; k.pz = z;
            [trunks, ...crowns].forEach((m, i) => set(m, all, x, 0, z, k.s * front, undefined, i === 4 ? 0 : k.x)); all++;
            if (k.gift) lantern(x + k.s, z + k.s * 0.8, 0.62 * front, Math.sin(k.x) * 0.5);
        }
        trunks.count = all; crowns.forEach((m, i) => { m.count = i < 3 || festive ? all : 0; }); [gourds, faces, stems].forEach(m => { m.count = g; });
        for (const k of stones) { const x = near(k.x, fx), z = near(k.z, fz - 18); if (!inTown(x, z) && offRing(x, z) > 3) set(rocks, r++, x, k.s * 0.3, z, k.s, k.s * 0.7, k.x); }
        rocks.count = r;
        [trunks, rocks, gourds, faces, stems, ...crowns].forEach(m => { m.instanceMatrix.needsUpdate = true; });
        const step = 6;                                      // the ground moves by whole texture tiles, so it looks still
        ground.position.set(Math.round(fx / step) * step, 0, Math.round(fz / step) * step);
        sky.position.set(fx, 0, fz);
        twinkle.forEach((m, i) => m.color.setScalar(2.6 + 1.5 * Math.sin(t * 2.2 + i * Math.PI)));
        const p = falling.geometry.attributes.position;
        flakes.forEach(([x, y, z, v], i) => p.setXYZ(i, near(x + Math.sin(t * v + i) * 0.5, fx, 44), 15 - (y + t * v) % 15, near(z, fz, 44)));
        p.needsUpdate = true;
        const close = LAMPS.map(([x, z]) => [Math.hypot(x - fx, z - fz), x, z]).sort((a, b) => a[0] - b[0]);
        glows.forEach((l, i) => { const [d, x, z] = close[i]; l.position.set(x, 2.9, z + 0.3); l.intensity = 46 * smooth((15 - d) / 7); });
    }

    /* Grass: one mesh, repeated around him in the shader and cut short on roads and the pitch */
    const FIELD = 46, centre = { value: new Vector3() }, breeze = { value: 0 };
    const blades = [];
    for (let i = 0; i < 4; i++) { const t = i * 1.7, x = Math.cos(t * 2.3) * 0.09, z = Math.sin(t * 1.9) * 0.09, dx = Math.cos(t) * 0.022, dz = Math.sin(t) * 0.022; blades.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x * 1.9, 0.2 + i % 2 * 0.1, z * 1.9); }
    const tuft = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(blades, 3)).setAttribute('normal', new Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const lawn = new MeshStandardMaterial({ color: 0x7f90c4, roughness: 0.85, side: DoubleSide });
    lawn.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, { centre, breeze });
        sh.vertexShader = `uniform vec3 centre; uniform float breeze; varying float tip;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `
            vec2 root = instanceMatrix[3].xz, spotAt = centre.xz + mod(root - centre.xz + ${FIELD / 2}., ${FIELD}.) - ${FIELD / 2}.;
            float rnd = fract(sin(dot(root, vec2(12.99, 78.23))) * 43758.5);
            float high = (rnd > .45 ? 0. : .3 + rnd * 1.1) * (1. - smoothstep(${FIELD * 0.36}, ${FIELD * 0.49}, length(spotAt - centre.xz)));
            if (spotAt.x > 41.4 && spotAt.x < 59.6 && abs(spotAt.y) < 6.6) high = 0.;
            float ringAt = abs(length((spotAt - vec2(${RING.x}., ${RING.z}.)) / vec2(${RING.a}., ${RING.b}.)) - 1.) * ${RING.b}.;
            if (ringAt < 2.7 || (abs(spotAt.y) < 2.4 && spotAt.x > 60.8 && spotAt.x < 130.) || (abs(spotAt.y) < 1.1 && spotAt.x > -11. && spotAt.x < 41.2) || length(spotAt - vec2(30.3, 0.)) < 2.4) high = 0.;
            float cs = cos(rnd * 6.28), sn = sin(rnd * 6.28);
            tip = position.y * 3.4;
            vec3 transformed = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs) * high;
            transformed.x += sin(breeze * 1.8 + spotAt.x * .6 + spotAt.y * .4) * position.y * .28 * high;
            transformed.xz += spotAt - root;`);
        sh.fragmentShader = `varying float tip;\n${sh.fragmentShader}`.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= .5 + .7 * tip;')
            .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    };
    const grass = instanced(tuft, lawn, small ? 9000 : 22000); grass.castShadow = false;
    for (let i = 0; i < grass.count; i++) grass.setMatrixAt(i, dummy.matrix.makeTranslation(rand() * FIELD, 0, rand() * FIELD));

    /* AI engineer: a neural network that fires */
    const net = place(15.6, -4.2);
    const layers = [4, 6, 6, 3].map((n, l) => Array.from({ length: n }, (_, i) => V(-4.2 + l * 2.8, 2.9 + (i - (n - 1) / 2) * 0.92, 0)));
    const lit = [0xffb52e, 0xd8303f, 0x2fae78, 0xfff0d0].map(c => new MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 1, emissive: c, emissiveIntensity: 1.7 }));
    const neurons = layers.flatMap((layer, l) => layer.map((p, i) => popIn(add(net, new SphereGeometry(0.15, 22, 16), lit[l], p.x, p.y, p.z), 2.7 + l * 0.3 + i * 0.05)));
    const threads = new MeshStandardMaterial({ color: 0xcfd8ff, emissive: 0x8fa2ff, emissiveIntensity: 0.6 });
    [0, 3].forEach(l => bar(net, metal(0x555b70), 0.03, V(layers[l][0].x, 0, 0), V(layers[l][0].x, layers[l].at(-1).y, 0)));
    const links = layers.slice(0, -1).flatMap((layer, l) => layer.flatMap(a => layers[l + 1].map(b => [a, b])));
    links.forEach(([a, b]) => { const m = bar(net, threads, 0.007, a, b); m.castShadow = false; popIn(m, 3.2 + (a.x + 4.2) * 0.11); });
    const sparks = Array.from({ length: 34 }, (_, i) => ({ m: add(net, new SphereGeometry(0.04, 10, 8), new MeshBasicMaterial({ color: hot(i % 2 ? 0xffb54a : 0xcfe0ff, 3) })), link: links[rand() * links.length | 0], o: rand() }));

    /* His sidekick, a small AI agent */
    const bot = place(14, 0, 3.4);
    const botBody = new Group(); bot.add(botBody);
    add(botBody, new SphereGeometry(0.17, 32, 24), new MeshPhysicalMaterial({ color: 0x23262f, metalness: 0.7, roughness: 0.32, clearcoat: 1 }));
    [-1, 1].forEach(k => { bar(botBody, metal(0x555b70), 0.012, V(k * 0.14, 0.03, 0), V(k * 0.3, 0.07, 0)); add(botBody, new TorusGeometry(0.085, 0.009, 8, 28).rotateX(Math.PI / 2), metal(0x555b70), k * 0.38, 0.08, 0); add(botBody, new SphereGeometry(0.012, 8, 6), new MeshBasicMaterial({ color: hot(k > 0 ? 0x35e07a : 0xff3a30, 3) }), k * 0.465, 0.08, 0); });
    const glow = new MeshBasicMaterial({ color: hot(0x58c8ff, 2.4) });
    const eyes = [add(botBody, new TorusGeometry(0.062, 0.011, 10, 32), glow, 0, 0.01, 0.16)];
    add(botBody, new SphereGeometry(0.048, 18, 12), mat(0x05070d, 0.1), 0, 0.01, 0.145);

    /* Software developer: desk, live code and key caps */
    const desk = place(30, 0, 6.2);
    desk.rotation.y = 2.35;                                 // he faces the screen, the screen faces the camera
    const wood = paint(512, 128, g => { g.fillStyle = '#b9794a'; g.fillRect(0, 0, 512, 128); for (let i = 0; i < 70; i++) { g.strokeStyle = i % 2 ? '#8f5730' : '#d39a68'; g.globalAlpha = 0.35; g.beginPath(); const y = rand() * 128; g.moveTo(0, y); g.bezierCurveTo(170, y + rand() * 16 - 8, 340, y + rand() * 16 - 8, 512, y); g.stroke(); } });
    box(desk, new MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.5 }), 2.7, 0.08, 0.95, 0, 0.74, 0.95);
    [[-1.2, 0.6], [1.2, 0.6], [-1.2, 1.3], [1.2, 1.3]].forEach(([x, z]) => bar(desk, metal(0xd5daee), 0.04, V(x, 0, z), V(x, 0.72, z)));
    add(desk, new CylinderGeometry(0.21, 0.21, 0.06, 28), mat(0x3a2a22, 0.6), 0, 0.43, 0); bar(desk, metal(0x8a90a3), 0.03, V(0, 0.04, 0), V(0, 0.42, 0)); add(desk, new CylinderGeometry(0.2, 0.22, 0.03, 28), metal(0x8a90a3), 0, 0.03, 0);
    box(desk, C.ink, 2.5, 1.35, 0.08, 0, 1.62, 1.3); box(desk, C.white, 0.16, 0.3, 0.08, 0, 0.9, 1.34); box(desk, C.white, 0.7, 0.04, 0.3, 0, 0.8, 1.28);
    box(desk, C.white, 0.85, 0.035, 0.28, 0, 0.8, 0.68);
    add(desk, new CylinderGeometry(0.06, 0.05, 0.14, 16), C.mint, 0.95, 0.85, 0.75);
    const page = document.createElement('canvas'); page.width = 1024; page.height = 552;
    const ink = page.getContext('2d'), pageTex = new CanvasTexture(page); pageTex.colorSpace = SRGBColorSpace;
    const screen = add(desk, new PlaneGeometry(2.38, 1.24), new MeshBasicMaterial({ map: pageTex, color: hot(0xffffff, 1.3) }), 0, 1.62, 1.255);
    screen.rotation.y = Math.PI; screen.castShadow = false;
    let typed = -1;
    const type = n => {
        n = clamp(Math.floor(n), 0, 200);
        if (n === typed) return;
        typed = n;
        ink.fillStyle = '#0c1440'; ink.fillRect(0, 0, 1024, 552);
        ink.font = '600 43px Menlo, Consolas, monospace';
        let left = n;
        CODE.forEach((line, i) => {
            const text = line.slice(0, Math.max(0, left)); left -= line.length;
            let x = 44;
            for (const part of text.match(/"[^"]*"?|\w+|[^\w"]+/g) || []) {
                ink.fillStyle = part[0] === '"' ? '#ffd02e' : /^(const|ship)$/.test(part) ? '#ff9dc0' : /^\w/.test(part) ? '#8ff0c8' : '#ffffff';
                ink.fillText(part, x, 82 + i * 66); x += ink.measureText(part).width;
            }
        });
        pageTex.needsUpdate = true;
    };
    const tag = place(33.2, -4.6, 6.6);
    const neon = new MeshBasicMaterial({ color: hot(0x5b8cff, 2) });
    const stroke = (pts, w) => { for (let i = 0; i < pts.length - 1; i++) { const m = bar(tag, neon, w, pts[i], pts[i + 1]); m.geometry.dispose(); m.geometry = new CylinderGeometry(w, w, pts[i].distanceTo(pts[i + 1]), 18); add(tag, new SphereGeometry(w, 18, 14), neon, ...pts[i]); add(tag, new SphereGeometry(w, 18, 14), neon, ...pts[i + 1]); } };
    stroke([V(-1.7, 3.6, 0), V(-3, 2.3, 0), V(-1.7, 1, 0)], 0.045); stroke([V(1.7, 3.6, 0), V(3, 2.3, 0), V(1.7, 1, 0)], 0.045); stroke([V(0.5, 4, 0), V(-0.5, 0.6, 0)], 0.045);


    /* Footballer: pitch, goal and ball */
    for (let i = 0; i < 8; i++) { const m = surface(turf, 0.6, 3); m.color.set(i % 2 ? 0xcfe8cc : 0x9fc7a4); flat(m, 2.25, 13, 42.6 + i * 2.25, 0, 0.02); }
    const line = (w, d, x, z) => flat(C.white, w, d, x, z, 0.035);
    line(18, 0.1, 50.5, 6.3); line(18, 0.1, 50.5, -6.2); line(0.1, 12.5, 59.4, 0); line(0.1, 12.5, 41.6, 0); line(7.6, 0.1, 50.2, -2.9); line(0.1, 3.3, 46.4, -4.55); line(0.1, 3.3, 54, -4.55);
    const goal = place(50.2, -6.2, 9.9); goal.rotation.y = Math.PI / 2;    // at the back of the pitch, facing the camera
    [[V(0, 0, -2.4), V(0, 2.3, -2.4)], [V(0, 0, 2.4), V(0, 2.3, 2.4)], [V(0, 2.3, -2.4), V(0, 2.3, 2.4)], [V(0, 2.3, -2.4), V(1.2, 0, -2.4)], [V(0, 2.3, 2.4), V(1.2, 0, 2.4)]].forEach(([a, b], i) => bar(goal, C.white, i < 3 ? 0.07 : 0.03, a, b));
    const mesh = [];
    for (let i = 0; i <= 24; i++) mesh.push(0, 2.3, -2.4 + i * 0.2, 1.2, 0, -2.4 + i * 0.2);
    for (let i = 0; i <= 13; i++) { const k = i / 13; mesh.push(k * 1.2, 2.3 - k * 2.3, -2.4, k * 1.2, 2.3 - k * 2.3, 2.4); for (const z of [-2.4, 2.4]) mesh.push(0, 2.3 * k, z, 1.2 * (1 - k), 2.3 * k, z, 1.2 * k, 0, z, 1.2 * k, 2.3 * (1 - k), z); }
    const netting = new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(mesh, 3)), new LineBasicMaterial({ color: C.white, transparent: true, opacity: 0.9 }));
    goal.add(netting);
    const ball = new Group(); scene.add(ball);
    add(ball, new SphereGeometry(0.2, 24, 18), mat(C.white, 0.4));
    const corner = new IcosahedronGeometry(1, 0).attributes.position, done = new Set();
    for (let i = 0; i < corner.count; i++) {
        const n = new Vector3().fromBufferAttribute(corner, i), id = n.toArray().map(v => v.toFixed(2)).join();
        if (done.has(id)) continue; done.add(id);
        const patch = add(ball, new CircleGeometry(0.075, 5), C.ink);
        patch.position.copy(n).multiplyScalar(0.194); patch.lookAt(n.multiplyScalar(2)); patch.castShadow = false;
    }
    const confetti = new InstancedMesh(new BoxGeometry(0.13, 0.02, 0.09), new MeshBasicMaterial({ toneMapped: false }), 150);
    confetti.frustumCulled = false; scene.add(confetti);
    const bits = Array.from({ length: 150 }, (_, i) => { confetti.setColorAt(i, new Color([C.sun, 0xffe3a6, C.white][i % 3])); return { vx: (rand() - 0.5) * 8, vy: 4 + rand() * 6, vz: (rand() - 0.5) * 8, s: rand() * 9 }; });
    let partyAt = -99, partyX = 50.2, partyZ = 0;
    const party = now => bits.forEach((b, i) => {
        const a = now - partyAt, on = a > 0 && a < 3.2;
        dummy.position.set(partyX + b.vx * a * 0.7, 1 + b.vy * a - 2.6 * a * a, partyZ + b.vz * a * 0.7);
        dummy.rotation.set(a * b.s, a * 4, b.s); dummy.scale.setScalar(on && dummy.position.y > 0 ? 1 : 0); dummy.updateMatrix(); confetti.setMatrixAt(i, dummy.matrix);
    });

    /* Bike lover: road, ramp and motorbike */
    for (let i = 0; i < 31; i++) flat(C.white, 1.1, 0.14, 62.5 + i * 2.2, 0, 0.035);
    const RAMPS = [[69, 0], [112, 0], [38, -RING.b], [38, RING.b], [52, -20], [18, 24]].map(([x, z]) => ({ x, z })), RISE = 0.95, HALF = 1.7;
    const wedge = new Shape(); wedge.moveTo(0, 0); wedge.lineTo(3, 0); wedge.lineTo(3, RISE); wedge.closePath();
    const boards = wood.clone(); boards.wrapS = boards.wrapT = RepeatWrapping; boards.repeat.set(0.5, 1.2); const planks = new MeshStandardMaterial({ map: boards, color: 0x75706c, roughness: 0.9 });
    const slope = new ExtrudeGeometry(wedge, { depth: HALF * 2, bevelEnabled: false });
    const ramps = RAMPS.map(({ x, z }, i) => { const m = add(scene, slope, planks, x, 0.01, z - HALF); if (!i) popIn(m, 14.2); return m; });
    const groundAt = (x, z) => { const r = RAMPS.find(r => Math.abs(z - r.z) < HALF && x > r.x && x < r.x + 3); return r ? (x - r.x) / 3 * RISE : 0; };

    const bike = new Group(); scene.add(bike); bike.rotation.order = 'YXZ';   // forward is +z, like the character
    const chrome = metal(0xe6e9f5, 0.16), steel = metal(0x7f88a8, 0.35);
    const wheels = [0.78, -0.72].map(z => {
        const w = new Group(); w.position.set(0, 0.36, z); bike.add(w);
        add(w, new TorusGeometry(0.27, 0.09, 12, 30).rotateY(Math.PI / 2), mat(0x151a33, 0.8));
        add(w, new CylinderGeometry(0.07, 0.07, 0.16, 14).rotateZ(Math.PI / 2), chrome); add(w, new TorusGeometry(0.2, 0.018, 8, 30).rotateY(Math.PI / 2), chrome); add(w, new CylinderGeometry(0.12, 0.12, 0.012, 24).rotateZ(Math.PI / 2), chrome, 0.07);
        for (let i = 0; i < 9; i++) bar(w, chrome, 0.007, V(0, Math.cos(i * 0.349) * 0.2, Math.sin(i * 0.349) * 0.2), V(0, -Math.cos(i * 0.349) * 0.2, -Math.sin(i * 0.349) * 0.2));
        return w;
    });
    const tank = add(bike, new SphereGeometry(0.27, 24, 18), mat(C.pink, 0.25), 0, 0.84, 0.16); tank.scale.set(0.66, 0.66, 1.35);
    box(bike, 0x151a33, 0.26, 0.1, 0.68, 0, 0.78, -0.4).rotation.x = 0.08;
    box(bike, C.pink, 0.2, 0.1, 0.34, 0, 0.84, -0.82).rotation.x = 0.35;
    add(bike, new CylinderGeometry(0.15, 0.17, 0.36, 18), steel, 0, 0.5, 0.08); for (let i = 0; i < 5; i++) add(bike, new CylinderGeometry(0.2, 0.2, 0.016, 20), steel, 0, 0.4 + i * 0.06, 0.08);
    [-1, 1].forEach(k => { add(bike, new CylinderGeometry(0.11, 0.11, 0.05, 20).rotateZ(Math.PI / 2), chrome, k * 0.15, 0.36, -0.02); bar(bike, 0x151a33, 0.034, V(k * 0.26, 1.1, 0.36), V(k * 0.39, 1.1, 0.34)); bar(bike, chrome, 0.01, V(k * 0.28, 1.1, 0.38), V(k * 0.36, 1.34, 0.4)); add(bike, new SphereGeometry(0.06, 14, 10), chrome, k * 0.37, 1.36, 0.4).scale.set(1, 0.65, 0.3); });
    box(bike, steel, 0.26, 0.24, 0.42, 0, 0.36, -0.02);
    [-0.1, 0.1].forEach(x => { bar(bike, chrome, 0.028, V(x, 0.36, 0.78), V(x, 1.02, 0.5)); bar(bike, steel, 0.028, V(x, 0.36, -0.72), V(x, 0.62, -0.1)); });
    bar(bike, 0x151a33, 0.025, V(-0.36, 1.1, 0.36), V(0.36, 1.1, 0.36)); bar(bike, 0x151a33, 0.025, V(0, 1, 0.5), V(0, 1.1, 0.36));
    bar(bike, chrome, 0.055, V(0.2, 0.3, 0.12), V(0.22, 0.4, -0.95));
    add(bike, new SphereGeometry(0.12, 18, 14), new MeshBasicMaterial({ color: 0xfff2b8, toneMapped: false }), 0, 0.95, 0.63); add(bike, new TorusGeometry(0.12, 0.02, 10, 26), chrome, 0, 0.95, 0.66); add(bike, new SphereGeometry(0.045, 12, 8), new MeshBasicMaterial({ color: 0xff4460, toneMapped: false }), 0, 0.82, -1); box(bike, C.pink, 0.17, 0.04, 0.5, 0, 0.75, 0.82).rotation.x = 0.1;

    /* Solid words: any text, one mesh per letter so they can land one by one */
    const letterShapes = new Map();
    const glyph = ch => {
        if (!letterShapes.has(ch)) {
            const outline = (target, pts) => { pts.forEach(([x, y], n) => target[n ? 'lineTo' : 'moveTo'](x, y)); target.closePath(); return target; };
            const shapes = GLYPHS[ch][1].map(([outer, ...holes]) => { const o = outline(new Shape(), outer); o.holes = holes.map(h => outline(new Path(), h)); return o; });
            letterShapes.set(ch, new ExtrudeGeometry(shapes, { depth: 16, bevelThickness: 1.6, bevelSize: 2, bevelOffset: 0, bevelSegments: 3, curveSegments: 1 }));
        }
        return letterShapes.get(ch);
    };
    const widthOf = text => [...text].reduce((n, ch) => n + (GLYPHS[ch] || GLYPHS[' '])[0] + (ch === ' ' ? 0 : 3), 0);
    const write = (parent, text, size, x, y, skin) => [...text].flatMap(ch => {
        const [advance, shapes] = GLYPHS[ch] || GLYPHS[' '], at = x; x += (advance + (ch === ' ' ? 0 : 3)) * size;
        if (!shapes.length) return [];
        const m = add(parent, glyph(ch), skin, at, y, 0); m.scale.setScalar(size); return [m];
    });
    const glowing = (color, side, k) => [color, side].map(c => new MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 1, emissive: c, emissiveIntensity: k, envMapIntensity: 0.4 }));

    /* Finale: the name on two lines, raised on posts so nothing stands in front of it */
    const sign = new Group(); place(89, -2.6, 17.5).add(sign);
    [-2.9, 2.9].forEach(x => bar(sign, metal(0xd5daee), 0.09, V(x, -1.5, 0.2), V(x, 4.4, 0.2)));
    const gold = glowing(0xffb84a, 0x5a3a14, 0.7);
    ['Avinash', 'Nadkar'].forEach((word, row) => write(sign, word, 1.72 / 72, -widthOf(word) * 1.72 / 144, row ? 2.25 : 4.2, gold));

    /* Captions: the same solid letters, held in front of the camera so they fit every screen */
    const board = new Group(), NEAR = 3; camera.add(board);
    const loud = glowing(0xffffff, 0x4a3716, 1.1), quiet = glowing(0xffbe4a, 0x33230a, 1);
    const plate = new PlaneGeometry(1, 1), dim = new MeshBasicMaterial({ color: 0x03071f, map: blob2, transparent: true, opacity: 0.88, depthWrite: false, fog: false, toneMapped: false });
    let words = null, wordsAt = 0, shown = [];
    const wrap = (text, max) => text.split(' ').reduce((lines, word) => { const last = lines.at(-1), next = last ? `${last} ${word}` : word; if (last !== undefined && widthOf(next) <= max) lines[lines.length - 1] = next; else lines.push(word); return lines; }, []);
    function caption(text, now) {
        words = text || null; wordsAt = now; board.clear(); shown = [];
        if (!words) return;
        const high = 2 * NEAR * Math.tan(Math.PI / 9), wide = high * camera.aspect, margin = wide * (camera.aspect < 1 ? 0.07 : 0.055), room = wide - margin * 2, riding = mode === 'ride';
        const fit = (line, want, most) => { const lines = wrap(line, room / want > most ? room / want : most), widest = Math.max(...lines.map(widthOf)); return [lines, Math.min(want, room / widest)]; };
        const [big, bigSize] = fit(words[0], high * (riding ? 0.0006 : camera.aspect < 1 ? 0.00062 : 0.0009), 1300), [low, lowSize] = fit(words[1], high * (riding || camera.aspect < 1 ? 0.00029 : 0.00036), 1150);
        const tall = big.length * bigSize * 92 + low.length * lowSize * 120;
        let y = riding ? high * (0.5 - 0.035) : -high * (camera.aspect < 1 ? 0.5 - 0.15 : 0.5 - 0.13) + tall;
        big.forEach(line => { y -= bigSize * 92; shown.push(...write(board, line, bigSize, -wide / 2 + margin, y + bigSize * 14, loud)); });
        low.forEach(line => { y -= lowSize * 120; shown.push(...write(board, line, lowSize, -wide / 2 + margin, y + lowSize * 18, quiet)); });
        const widest = Math.max(...big.map(l => widthOf(l) * bigSize), ...low.map(l => widthOf(l) * lowSize)), shade = new Mesh(plate, dim);   // a soft shadow that lifts the words off the snow
        shade.scale.set(widest * 1.75 + 0.3, tall * 2.7, 1); shade.position.set(-wide / 2 + margin + widest * 0.45, y + tall * 0.5, -0.12); board.add(shade);
        shown.forEach(m => { m.castShadow = m.receiveShadow = false; m.userData = { y: m.position.y, s: m.scale.x }; });
        board.position.set(0, 0, -NEAR);
    }
    function settle(now) {
        shown.forEach((m, i) => {
            const k = smooth((now - wordsAt - i * 0.016) / 0.45), { y, s } = m.userData;
            m.scale.setScalar(Math.max(0.0001, s * k)); m.position.y = y - (1 - k) * 0.06;
        });
        board.rotation.set(-0.05, Math.sin(now * 0.6) * 0.015 + 0.05, 0);
    }
    const tell = (i, now) => caption(onCaption(i), now);

    /* Loose toys for free ride */
    const loose = [];
    const toy = (o, x, y, z, r) => { o.position.set(x, y, z); loose.push({ o, r, home: o.position.clone(), v: V(0, 0, 0), spin: V(0, 0, 0) }); };
    for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) toy(box(scene, planks, 0.74, 0.46, 0.46), 3.6 + i * 0.76 + (r % 2) * 0.36, 0.23 + r * 0.46, 5.4, 0.3);
    for (let i = 0; i < 7; i++) { const g = new Group(); scene.add(g); add(g, new CylinderGeometry(0.03, 0.17, 0.6, 24), mat(0xc8420e, 0.6)); add(g, new CylinderGeometry(0.082, 0.118, 0.15, 24), mat(0xe8e8e8, 0.5), 0, 0.06, 0); box(g, 0x1a1a1d, 0.42, 0.04, 0.42, 0, -0.28, 0); toy(g, 63 + i * 3.2, 0.3, 3.3, 0.3); }
    toy(ball, 50.2, 0.2, -1.2, 0.2);
    const ballToy = loose.at(-1);
    const solids = [[30, 0, 1.5], [31, -1, 1.2], [47.8, -6.2, 0.15], [52.6, -6.2, 0.15], [48.4, -7.3, 0.4], [49.6, -7.3, 0.4], [50.8, -7.3, 0.4], [52, -7.3, 0.4], [86.1, -2.4, 0.15], [91.9, -2.4, 0.15], [32, -4.6, 1], [34.5, -4.6, 1], [11.4, -4.2, 0.15], [19.8, -4.2, 0.15]];

    /* The character */
    const hero = new Group(), model = gltf.scene; hero.add(model); scene.add(hero);
    const bones = {};
    model.traverse(o => {
        if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o;
        if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
    });
    const mixer = new AnimationMixer(model), acts = {};
    gltf.animations.forEach(c => { const a = mixer.clipAction(c).play(); a.setEffectiveWeight(0); acts[c.name] = a; });
    const weights = Object.fromEntries(Object.keys(acts).map(k => [k, 0]));

    const a = V(), b = V(), c = V(), pole = V(), q = new Quaternion(), pq = new Quaternion();
    // Swings a bone so that its child points at a world-space target.
    const aim = (bone, child, target, w) => {
        bone.getWorldPosition(a); child.getWorldPosition(b);
        q.setFromUnitVectors(b.sub(a).normalize(), c.copy(target).sub(a).normalize());
        if (w < 1) q.slerp(new Quaternion(), 1 - w);
        bone.parent.getWorldQuaternion(pq);
        bone.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq));
        bone.updateMatrixWorld(true);
    };
    // Two-bone reach: puts a hand or foot on a target, bending the joint towards `bend`.
    const reach = (names, target, bend, w = 1) => {
        if (w < 0.01) return;
        const [u, l, e] = names.map(n => bones[n]), pu = u.getWorldPosition(V()), pl = l.getWorldPosition(V()), pe = e.getWorldPosition(V());
        const l1 = pu.distanceTo(pl), l2 = pl.distanceTo(pe), dir = V().subVectors(target, pu), d = clamp(dir.length(), 0.05, (l1 + l2) * 0.995);
        dir.normalize();
        const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
        pole.copy(bend).addScaledVector(dir, -bend.dot(dir)).normalize();
        const joint = pu.clone().addScaledVector(dir, along).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
        aim(u, l, joint, w); aim(l, e, target, w);
    };
    const limb = (side, kind) => (kind === 'arm' ? ['Arm', 'ForeArm', 'Hand'] : ['UpLeg', 'Leg', 'Foot']).map(n => side + n);
    const SIDES = [['Left', 1], ['Right', -1]];

    const s = { x: 0, z: 0, y: 0, vy: 0, face: 0, speed: 0, roll: 0, wheel: 0, riding: false };
    const turnTo = (from, to, k) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
    function pose(clip, dt, rate = 1) {
        for (const k in acts) { weights[k] += ((k === clip ? 1 : 0) - weights[k]) * (1 - 0.8 ** (dt * 60)); acts[k].setEffectiveWeight(weights[k]); }
        acts[clip].timeScale = rate;
        mixer.update(dt);
    }
    // Sits him so that his hips land on a point in the parent's space, whatever the clip says.
    function seat(x, y, z) {
        model.position.set(0, 0, 0); hero.updateMatrixWorld(true);
        const h = hero.worldToLocal(bones.Hips.getWorldPosition(V()));
        model.position.set(x - h.x, y - h.y, z - h.z); hero.updateMatrixWorld(true);
    }
    function ridePose(dt) {
        if (hero.parent !== bike) { bike.add(hero); hero.position.set(0, 0, 0); hero.rotation.set(0, 0, 0); }
        pose('Sit', dt);
        bike.updateMatrixWorld(true);
        seat(0, 0.94, -0.34);
        bones.Spine.getWorldPosition(a);
        aim(bones.Spine, bones.Spine2, bike.localToWorld(V(0, 1.5, -0.06)), 0.85);
        const up = V(0, 1, 0), side = V();
        for (const [name, k] of SIDES) {
            side.set(k, 0, 0).applyQuaternion(bike.quaternion);
            reach(limb(name, 'arm'), bike.localToWorld(V(k * 0.33, 1.15, 0.3)), side.clone().addScaledVector(up, -0.4));
            reach(limb(name, 'leg'), bike.localToWorld(V(k * 0.23, 0.4, -0.12)), V(k * 0.5, 0.5, 1).applyQuaternion(bike.quaternion));
        }
    }
    function standPose() { if (hero.parent !== scene) scene.add(hero); model.position.set(0, 0, 0); }

    function bikeStep(dt) {
        const g = groundAt(s.x, s.z);
        s.vy -= 11 * dt; s.y += s.vy * dt;
        if (s.y <= g) { s.vy = g > 0 ? Math.min(4.6, Math.max(0, Math.sin(s.face)) * s.speed * RISE / 3) : 0; s.y = g; }
        s.wheel += s.speed * dt / 0.36;
        wheels.forEach(w => { w.rotation.x = s.wheel; });
        bike.position.set(s.x, s.y, s.z);
        bike.rotation.y = s.face;
        bike.rotation.x += (-Math.atan2(s.vy, Math.max(3, s.speed)) - bike.rotation.x) * (1 - 0.85 ** (dt * 60));
        bike.rotation.z = s.roll;
    }

    /* The film */
    let marks = 0;
    const focus = V(0, 0, 0), botAt = V(14, 2, 0);
    function film(t, dt) {
        const [x] = track(WALK, t), moving = (track(WALK, t + 0.02)[0] - x) / 0.02;
        const riding = t > 14.45 && t < 18.1;
        s.x = x; s.speed = moving;
        if (t < 14.45) { bike.position.set(63, 0, 0); bike.rotation.set(0, Math.PI / 2, 0); s.y = s.vy = 0; s.face = Math.PI / 2; s.z = 0; }
        if (riding) { s.face = Math.PI / 2; s.z = 0; bikeStep(dt); ridePose(dt); }
        else {
            standPose();
            const face = t < 2.5 ? 0 : t < 7 ? Math.PI / 2 : t < 9.4 ? 2.35 : t < 11.05 ? Math.PI / 2 : t < 12 ? 2.75 : t < 13.3 ? 0.5 : t < 18 ? Math.PI / 2 : 0;
            hero.rotation.y = t > 18.1 && t < 18.2 ? Math.PI / 2 : turnTo(hero.rotation.y, face, 1 - 0.84 ** (dt * 60));
            const aside = camera.aspect > 1.2 ? 2.9 * smooth((t - 18.1) / 0.8) : 0;   // clear of the caption on wide screens
            hero.position.set(x + aside, 0, t > 18.1 ? smooth((t - 18.1) / 0.5) * 1.5 : 0.65 * smooth((t - 10.9) / 0.5) * smooth((14 - t) / 0.6));
            const clip = t < 2.5 ? 'Idle' : t < 3.7 ? 'Run' : t < 5.8 ? 'Walk' : t < 7 ? 'Run' : t < 9.4 ? 'Sit' : t < 11.6 ? 'Run' : t < 13.3 ? 'Jump' : t < 14.45 ? 'Run' : t < 18.5 ? 'Run' : 'Dance';
            if (clip === 'Jump' && weights.Jump < 0.02) acts.Jump.time = 0.35;
            pose(clip, dt, clip === 'Run' ? 1.5 : 1);
            hero.updateMatrixWorld(true);
            if (t < 2.5) {                                  // a wave hello
                const w = smooth((t - 0.7) / 0.4) * smooth((2.5 - t) / 0.3);
                reach(limb('Right', 'arm'), hero.localToWorld(V(-0.46 + Math.sin(t * 11) * 0.1, 1.6, 0.22)), V(-0.6, -1, 0), w);
            } else if (clip === 'Sit') {                    // typing
                seat(0, 0.56, 0);
                for (const [name, k] of SIDES) reach(limb(name, 'arm'), hero.localToWorld(V(k * 0.17 + Math.sin(t * 17 + k) * 0.03, 0.87 + Math.abs(Math.sin(t * 13 + k * 1.3)) * 0.04, 0.62)), V(k, -0.7, -0.2));
            } else if (t > 11.15 && t < 11.95) {            // the kick
                const k = (t - 11.15) / 0.8, swing = k < 0.4 ? -0.75 * smooth(k / 0.4) : -0.75 + 1.75 * smooth((k - 0.4) / 0.25);
                reach(limb('Right', 'leg'), hero.localToWorld(V(-0.1, 0.16 + Math.max(0, swing) * 0.5, swing)), V(0, 0.2, 1), smooth(k / 0.2) * smooth((1 - k) / 0.25));
            }
        }
        type((t - 7.1) * 48);

        const K = 11.5, f = (t - K) / 0.75;                // ball: dribbled, struck, caught by the net
        if (t < 10.4) ball.position.set(43.4, 0.2, 0.1);
        else if (f < 0) { ball.position.set(Math.max(43.4, x + 0.62 + Math.abs(Math.sin(t * 8)) * 0.22), 0.2, 0.1); ball.rotation.z = -ball.position.x * 5; }
        else if (f < 1) { ball.position.set(49.37 + f * 1.6, 0.2 + f * 1.2 + Math.sin(f * Math.PI) * 0.9, 0.1 - f * 7); ball.rotation.x = -f * 22; }
        else { const d = t - K - 0.75; ball.position.set(50.97, Math.max(0.2, 1.4 - 5 * d * d), -6.9 + Math.min(0.2, d)); if (marks < 1) { marks = 1; partyAt = t; partyX = 50.2; partyZ = -4; } }
        netting.scale.x = 1 + Math.max(0, 1 - Math.abs(f - 1.12) * 4) * 0.5;
        if (t > 18.7 && marks < 2) { marks = 2; partyAt = t; partyX = 89; partyZ = 0; }

        stage(riding, dt);
        light(hero.parent === scene ? hero.position.x : x, riding ? s.y : 0, hero.parent === scene ? hero.position.z : 0); lamp.intensity = riding ? 60 : 0; beamOn();
        const [cx, cy, cz, aheadX, ly] = track(SHOTS, t), far = clamp(1.05 / camera.aspect, 1, 1.9);
        const lx = aheadX * Math.min(1, camera.aspect / 1.3);   // narrow screens keep him near the centre
        const fx = x, fy = riding ? s.y * 0.5 : 0;
        focus.set(fx, 0, 0);
        const whole = Math.max(9.6, 5.6 * sign.scale.x / (0.364 * camera.aspect) - 2.6);   // far enough back to fit the name
        camera.position.set(fx + cx, cy + fy, cz * far + (whole - cz * far) * smooth((t - 17.8) / 1.4));
        camera.lookAt(fx + lx, ly + fy - (far - 1) * 0.5, 0);
        botGo(t, dt, hero.parent === bike ? V(x - 1, s.y + 2, -0.6) : V(x + (t > 18 ? (camera.aspect > 1.2 ? 4.2 : 1.5) : t > 7 && t < 9.4 ? -0.9 : t > 10.9 && t < 14 ? -1.7 : 0.95), t > 7 && t < 9.4 ? 1.5 : t > 18 ? 1.15 : 1.75, t > 18 ? 1.3 : -0.25));
    }
    const beamOn = () => { bike.updateMatrixWorld(true); lamp.position.copy(bike.localToWorld(V(0, 0.95, 0.75))); lamp.target.position.copy(bike.localToWorld(V(0, 0, 7))); };
    function botGo(t, dt, to) {
        botAt.lerp(to, 1 - 0.9 ** (dt * 60));
        if (botAt.distanceTo(to) > 8) botAt.copy(to);
        bot.position.set(botAt.x, botAt.y + Math.sin(t * 3) * 0.07, botAt.z);
        botBody.rotation.set(Math.sin(t * 2) * 0.08, Math.sin(t * 0.9) * 0.3, clamp((botAt.x - to.x) * 0.15, -0.4, 0.4));
        eyes.forEach(e => { e.scale.y = t % 2.7 < 0.1 ? 0.15 : 1; });
    }

    /* Free ride */
    const input = { keys: new Set(), drag: null, hop: false };
    const KEYS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
    const listeners = [
        [window, 'keydown', e => { if (KEYS[e.code]) { input.keys.add(e.code); e.preventDefault(); } if (e.code === 'Space' && e.target === document.body | e.target === canvas) { input.hop = true; e.preventDefault(); } }],
        [window, 'keyup', e => input.keys.delete(e.code)],
        [window, 'blur', () => input.keys.clear()],
        [canvas, 'pointerdown', e => { canvas.setPointerCapture(e.pointerId); input.drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, at: performance.now() }; }],
        [canvas, 'pointermove', e => { if (input.drag) { input.drag.dx = e.clientX - input.drag.x; input.drag.dy = e.clientY - input.drag.y; } }],
        [canvas, 'lostpointercapture', () => { const d = input.drag; if (d && Math.hypot(d.dx, d.dy) < 10 && performance.now() - d.at < 250) input.hop = true; input.drag = null; }],
    ];
    let goalAt = 0;
    function ride(t, dt) {
        let ix = 0, iz = 0;
        input.keys.forEach(k => { ix += KEYS[k][0]; iz += KEYS[k][1]; });
        if (input.drag) { ix = clamp(input.drag.dx / 60, -1, 1); iz = clamp(input.drag.dy / 60, -1, 1); }
        const push = Math.min(1, Math.hypot(ix, iz)), was = s.face;
        if (push > 0.12) s.face = turnTo(s.face, Math.atan2(ix, iz), 1 - 0.93 ** (dt * 60));
        s.speed += (push * 11 - s.speed) * (1 - (push ? 0.975 : 0.95) ** (dt * 60));
        const turn = Math.atan2(Math.sin(s.face - was), Math.cos(s.face - was)) / Math.max(dt, 0.001);
        s.roll += (clamp(-turn * s.speed * 0.02, -0.5, 0.5) - s.roll) * (1 - 0.88 ** (dt * 60));
        const fromX = s.x, fromZ = s.z;
        s.x += Math.sin(s.face) * s.speed * dt; s.z += Math.cos(s.face) * s.speed * dt;       // no edges: ride as far as you like
        if (groundAt(s.x, s.z) - s.y > 0.4) { s.x = fromX; s.z = fromZ; s.speed *= 0.5; }       // the tall end of a ramp
        const trunksNear = [...LAMPS.filter(([x, z]) => Math.abs(x - s.x) < 2 && Math.abs(z - s.z) < 2).map(([x, z]) => [x, z, 0.14]), ...trees.filter(k => Math.abs(k.px - s.x) < 2 && Math.abs(k.pz - s.z) < 2).map(k => [k.px, k.pz, 0.16 * k.s])];
        for (const [x, z, r] of [...solids, ...trunksNear]) {
            const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz), m = r + 0.55;
            if (d < m && d > 0) { s.x = x + dx / d * m; s.z = z + dz / d * m; s.speed *= 0.93; }
        }
        if (input.hop && s.y <= groundAt(s.x, s.z) + 0.02) s.vy = 4.6;
        input.hop = false;
        bikeStep(dt); ridePose(dt);

        for (const p of loose) {
            const pos = p.o.position, dx = pos.x - s.x, dz = pos.z - s.z, d = Math.hypot(dx, dz) || 1;
            if (d < p.r + 0.75 && pos.y - s.y < 1.8 && s.speed > 0.4) {
                const hit = s.speed * (p === ballToy ? 1.5 : 1) ;
                p.v.set(dx / d * hit * 0.6 + Math.sin(s.face) * hit * 0.6, 1.5 + hit * 0.28, dz / d * hit * 0.6 + Math.cos(s.face) * hit * 0.6);
                p.spin.set(p.v.z, 0, -p.v.x).multiplyScalar(p === ballToy ? 3 : 0.8); p.awake = true;
            }
            if (!p.awake) continue;
            p.v.y -= 13 * dt; pos.addScaledVector(p.v, dt);
            p.o.rotation.x += p.spin.x * dt; p.o.rotation.z += p.spin.z * dt;
            if (pos.y < p.r) { pos.y = p.r; p.v.y = Math.abs(p.v.y) > 1.2 ? -p.v.y * 0.45 : 0; const drag = (p === ballToy ? 0.985 : 0.9) ** (dt * 60); p.v.x *= drag; p.v.z *= drag; p.spin.multiplyScalar(drag); }
            if (p === ballToy && !goalAt && Math.hypot(pos.x - s.x, pos.z - s.z) > 30) { pos.copy(p.home); p.v.set(0, 0, 0); p.awake = false; }   // a lost ball goes back to the spot
            if (p === ballToy) {
                if (!goalAt && pos.z < -6.3 && pos.z > -7.6 && Math.abs(pos.x - 50.2) < 2.3 && pos.y < 2.3) { goalAt = t; partyAt = t; partyX = 50.2; partyZ = -4; p.v.multiplyScalar(0.1); tell('goal', t); }
                if (goalAt && t - goalAt > 2.4) { goalAt = 0; pos.copy(p.home); p.v.set(0, 0, 0); p.awake = false; zone = -1; }
            }
        }
        netting.scale.x += (1 + (goalAt && t - goalAt < 0.3 ? 0.4 : 0) - netting.scale.x) * 0.3;
        focus.lerp(V(s.x + Math.sin(s.face) * s.speed * 0.12, 0, s.z), 1 - 0.92 ** (dt * 60));
        const far = clamp(1.05 / camera.aspect, 1, 1.6);
        camera.position.set(focus.x - 1.5 * far, 5.6 * far, focus.z + 10.5 * far);
        camera.lookAt(focus.x, 1.2, focus.z - 0.6);
        stage(true, dt); light(s.x, s.y, s.z); lamp.intensity = 60; beamOn();
        botGo(t, dt, V(s.x - Math.sin(s.face) * 1.3, s.y + 2.1, s.z - Math.cos(s.face) * 1.3));
        const out = s.x < -16 || s.x > 104 || Math.abs(s.z) > 15;
        const here = out ? WILD : ZONES.findIndex((x, i) => Math.abs(s.x - x) < (i === 3 ? 9 : 7));
        if (here !== zone && here >= 0 && !goalAt) tell(zone = here, t);
    }

    function ambient(t, filmT, dt) {
        for (const p of pops) p.o.scale.setScalar(Math.max(0.0001, p.size * pop((filmT - p.at) / 0.6)));
        neurons.forEach((n, i) => n.scale.multiplyScalar(1 + Math.max(0, Math.sin(t * 5 - n.position.x * 1.2 + i)) * 0.16));
        for (const k of sparks) { const f = (t * 0.9 + k.o) % 1; if (f < k.last) k.link = links[Math.random() * links.length | 0]; k.last = f; k.m.position.lerpVectors(k.link[0], k.link[1], f); k.m.visible = filmT > 4; }

        scenery(focus.x, focus.z, t);
        centre.value.set(focus.x, 0, focus.z - 5); breeze.value = t;
        settle(t);
        party(t);
        confetti.instanceMatrix.needsUpdate = true;
        sun.position.set(focus.x - 11, 13, focus.z + 9); sun.target.position.copy(focus);
    }

    /* Photographs for the page: the same street at night and at sunrise, in the film's own framing */
    function still(dt) {
        const tall = camera.aspect < 1, dawn = mode === 'dawn', fx = tall ? 81.2 : 78.4, at = fx + (tall ? 0.1 : 2.9), z = 0.9;
        // He belongs to the film. The page shows his bike, waiting.
        hero.visible = sign.visible = false; [...ramps, ...loose.map(p => p.o)].forEach(o => { o.visible = false; });
        bike.position.set(at, 0, z); bike.rotation.set(0, -Math.PI / 2 + 0.5, -0.12);
        stage(dawn, dawn ? 9 : dt); light(at, 0, z); lamp.intensity = 0;
        focus.set(fx, 0, 0);
        camera.position.set(fx, tall ? 2.6 : 2.2, tall ? 15.5 : 9.6); camera.lookAt(fx, tall ? 3.8 : 2.7, 0);
        botGo(1, dt, V(at - 1.1, 1.95, z - 0.3));
        ambient(clock, 99, dt);
        if (!dawn) return;
        beam.visible = false; spot.intensity = 90; rim.intensity = 60;
        glows.forEach(l => { l.intensity *= 0.3; }); falling.visible = false;
        sun.position.set(at + 7, 5.5, -15); sun.target.position.set(at, 0, 0);
    }
    function sunrise() {
        sky.material.map = paint(4, 512, g => { const f = g.createLinearGradient(0, 0, 0, 512); [[0, '#0b1436'], [0.3, '#16204f'], [0.38, '#3a3672'], [0.44, '#93587f'], [0.475, '#e98a6c'], [0.5, '#ffc98a'], [1, '#c79aa0']].forEach(([at, c]) => f.addColorStop(at, c)); g.fillStyle = f; g.fillRect(0, 0, 4, 512); });
        sky.children.forEach(c => { if (c.isPoints) c.visible = false; });
        moon.material = new MeshBasicMaterial({ color: hot(0xffd9a0, 2.6), fog: false }); moon.position.set(10, 7.5, -99); moon.scale.setScalar(1.7); moon.lookAt(0, 0, 0);
        sky.add(dots([10, 7.5, -98], 0xffa860, 90, { fog: false, opacity: 0.55 }));
        ridges.forEach((m, i) => m.material.color.set(i ? 0x2d2850 : 0x7a5478));
        scene.fog.color.set(0xb88a9a); scene.fog.near = 26; scene.fog.far = 80;
        heaven.color.set(0xffc7a8); heaven.groundColor.set(0x5a5f9c); heaven.intensity = 1.25;
        sun.color.set(0xffa868); sun.intensity = 3.2; scene.environmentIntensity = 0.3;
    }

    let torn = null, pace = 0.016, mode = '', zone = -1, chapter = -1, w = 0, h = 0, id = 0, prev = 0, clock = 0, finish = () => {};
    const tick = now => {
        if (canvas.clientWidth !== w || canvas.clientHeight !== h) {
            w = canvas.clientWidth; h = canvas.clientHeight;
            renderer.setSize(w, h, false); lens.setPixelRatio(renderer.getPixelRatio()); lens.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
            sign.scale.setScalar(clamp(camera.aspect * 1.4, 0.66, 0.84)); sign.position.y = 2.25 * (1 - sign.scale.x);
            if (words) caption(words, clock - 9);
        }
        const dt = Math.min(0.05, (now - prev) / 1000 || 0.016); prev = now; clock += dt;
        pace += (dt - pace) * 0.03;                          // a slow device gets fewer pixels, not fewer frames
        if (clock > 1.5 && pace > 0.037 && renderer.getPixelRatio() > 0.75) { renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); pace = 0.016; w = 0; }
        if (mode === 'film') {
            film(Math.min(clock, FILM + 2), dt);
            const next = CHAPTERS.findLastIndex(c => clock >= c);
            if (next !== chapter) tell(chapter = next, clock);
            ambient(clock, clock, dt);
            if (clock >= FILM) finish();
        } else if (mode === 'ride') { ride(clock, dt); ambient(clock, 99, dt); }
        else still(dt);
        if (torn) {
            torn.at += dt; rip.tear.value = Math.max(0.0001, torn.at / TEAR); rip.clock.value = torn.at; rip.aspect.value = camera.aspect;
            if (torn.at >= TEAR) { torn.done(); return; }
        }
        lens.render(dt);
        id = requestAnimationFrame(tick);
    };
    const start = next => { cancelAnimationFrame(id); mode = next; clock = 0; chapter = -1; marks = 0; caption(null, 0); prev = performance.now(); partyAt = -99; id = requestAnimationFrame(tick); };

    return {
        film: () => new Promise(r => { finish = r; start('film'); }),
        home() { Object.assign(s, { x: 64, z: 0, y: 0, vy: 0, face: -Math.PI / 2, speed: 0, roll: 0 }); focus.set(64, 0, 0); zone = -1; },
        ride() {
            type(999); zone = -1; netting.scale.x = 1;
            Object.assign(s, { x: s.riding ? s.x : 64, z: 0, y: 0, vy: 0, face: -Math.PI / 2, speed: 0, roll: 0 });
            focus.set(s.x, 0, 0);
            loose.forEach(p => { p.o.position.copy(p.home); p.o.rotation.set(0, 0, 0); p.v.set(0, 0, 0); p.awake = false; });
            listeners.forEach(([el, ev, fn]) => el.addEventListener(ev, fn));
            canvas.style.touchAction = 'none';
            start('ride');
        },
        still(kind) { if (kind === 'dawn') sunrise(); start(kind); },
        // Rips this world away from left to right. Whatever is behind the canvas shows through.
        tear() { listeners.forEach(([el, ev, fn]) => el.removeEventListener(ev, fn)); input.keys.clear(); input.drag = null; return new Promise(done => { torn = { at: 0, done }; }); },
        stop() {
            cancelAnimationFrame(id); finish();
            listeners.forEach(([el, ev, fn]) => el.removeEventListener(ev, fn));
            scene.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); [o.material].flat().forEach(m => { m?.map?.dispose(); m?.dispose(); }); });
            letterShapes.forEach(g => g.dispose()); scene.environment.dispose();
            spill.dispose(); lens.dispose();
            renderer.dispose(); renderer.forceContextLoss();
        },
    };
}
