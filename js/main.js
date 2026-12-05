import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);

/* ---------- Dados da aplicação (edite aqui para trocar o equipamento) ---------- */
const MODEL = 'models/motor.glb';
const STEPS = [  // nome do nó no .glb, instrução, direção de "explosão" (m)
  ['Base', 'Posicione a base na bancada.', [0, -.10, 0]],
  ['Suporte', 'Encaixe o suporte sobre a base.', [0, .15, .20]],
  ['Motor', 'Apoie o motor no suporte.', [0, .35, 0]],
  ['Tampa', 'Fixe a tampa traseira no motor.', [-.30, .10, 0]],
  ['Flange', 'Aparafuse a flange na frente do motor.', [.15, .30, 0]],
  ['Eixo', 'Insira o eixo pela flange.', [.35, .10, 0]],
  ['Acoplamento', 'Instale o acoplamento na ponta do eixo.', [.30, .35, 0]],
];
const N = STEPS.length;

/* ---------- Cena ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('cv'), antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(55, 1, 0.01, 50);
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(1, 2, 1); scene.add(sun);
const grid = new THREE.GridHelper(1.2, 12, 0x5a6672, 0x2c353d); scene.add(grid);
const root = new THREE.Group(); scene.add(root);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, .15, 0); controls.enableDamping = true;

// Seta direcional (aponta para onde a peça deve ir)
const arrow = new THREE.Group();
const aMat = new THREE.MeshBasicMaterial({ color: 0xffc400 });
const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .06, 12), aMat); shaft.position.y = -.02;
const tip = new THREE.Mesh(new THREE.ConeGeometry(.02, .05, 16), aMat); tip.position.y = .035;
arrow.add(shaft, tip); root.add(arrow);

// Retículo do WebXR
const reticle = new THREE.Mesh(new THREE.RingGeometry(.12, .15, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc400 }));
reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);

/* ---------- Modelo .glb ---------- */
let parts = [], step = N, arrowsOn = true;
new GLTFLoader().load(MODEL, gltf => {
  root.add(gltf.scene);
  parts = STEPS.map(([name, , off]) => {
    const p = gltf.scene.getObjectByName(name);
    p.userData.fin = p.position.clone(); p.userData.exp = p.position.clone().add(new THREE.Vector3(...off));
    return p;
  });
  setStep(N);
}, undefined, () => setHint('Não foi possível carregar o modelo. Abra a página por um servidor (python servidor.py), não direto do arquivo.'));

/* ---------- Passos de montagem ---------- */
let autoTimer = null;
function setStep(n) {
  step = Math.max(0, Math.min(N, n));
  $('stepTxt').textContent = step < N
    ? `Passo ${step + 1} de ${N}: ${STEPS[step][1]}`
    : 'Montagem concluída. Todas as peças estão no lugar.';
  $('prev').disabled = step === 0; $('next').disabled = step === N;
}
function stopAuto() { clearInterval(autoTimer); autoTimer = null; $('auto').textContent = 'Reproduzir montagem'; }
$('prev').onclick = () => { stopAuto(); setStep(step - 1); };
$('next').onclick = () => { stopAuto(); setStep(step + 1); };
$('auto').onclick = () => {
  if (autoTimer) return stopAuto();
  if (step >= N) setStep(0);
  $('auto').textContent = 'Parar';
  autoTimer = setInterval(() => step < N ? setStep(step + 1) : stopAuto(), 1600);
};

$('bArrows').onclick = e => { arrowsOn = !arrowsOn; e.target.classList.toggle('on', arrowsOn); };

/* ---------- Modos: 3D, câmera (qualquer navegador) e AR (WebXR) ---------- */
let mode = '3d', stream = null, hitSource = null;
const UP = new THREE.Vector3(0, 1, 0);
function setHint(t) { $('hint').textContent = t; }
function setMode(m) {
  mode = m;
  $('modeTag').textContent = { '3d': 'Visualização 3D', cam: 'Realidade aumentada · câmera', xr: 'Realidade aumentada · superfície' }[m];
  $('b3D').classList.toggle('on', m === '3d'); $('bCam').classList.toggle('on', m === 'cam');
  const three = m === '3d';
  grid.visible = three; controls.enabled = three; scene.background = three ? new THREE.Color(0x14181c) : null;
  $('cam').hidden = m !== 'cam';
  if (m !== 'cam' && stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  root.rotation.set(0, 0, 0); root.scale.setScalar(1); root.visible = true;
  if (three) { root.position.set(0, 0, 0); camera.position.set(.7, .55, .95); controls.update(); }
  if (m === 'cam') { root.position.set(0, -.2, -.9); camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); }
}
$('b3D').onclick = () => { setHint(''); setMode('3d'); };
$('bCam').onclick = async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('cam').srcObject = stream; setMode('cam'); setHint('Arraste para girar. Use dois dedos para ampliar.');
    setTimeout(() => setHint(''), 4000);
  } catch (e) { setHint('Não foi possível abrir a câmera. Permita o acesso e use HTTPS (ou localhost).'); }
};
// gestos no modo câmera
const ptrs = new Map(); let pinch = 0;
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => ptrs.set(e.pointerId, e));
cv.addEventListener('pointerup', e => { ptrs.delete(e.pointerId); pinch = 0; });
cv.addEventListener('pointermove', e => {
  if (mode !== 'cam' || !ptrs.has(e.pointerId)) return;
  const old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, e);
  if (ptrs.size === 1) root.rotation.y += (e.clientX - old.clientX) * .01;
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinch) root.scale.multiplyScalar(THREE.MathUtils.clamp(d / pinch, .9, 1.1)); pinch = d;
  }
});

/* ---------- Loop de render ---------- */
function resize() {
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
const clock = new THREE.Clock(), ARROW_LEN = .12;
renderer.setAnimationLoop((_, frame) => {
  const dt = Math.min(clock.getDelta(), .05), k = 1 - Math.exp(-6 * dt), t = performance.now() / 1000;
  parts.forEach((p, i) => {
    p.position.lerp(i < step ? p.userData.fin : p.userData.exp, k);
    const e = p.material.emissive;
    if (i === step) { const v = .25 + .2 * Math.sin(t * 5); e.setRGB(v, v * .6, 0); }
    else e.setRGB(0, 0, 0);
  });
  arrow.visible = arrowsOn && step < N && parts.length > 0;
  if (arrow.visible) {
    const { fin, exp } = parts[step].userData, dir = fin.clone().sub(exp).normalize();
    arrow.quaternion.setFromUnitVectors(UP, dir);
    arrow.position.copy(exp).addScaledVector(dir, ARROW_LEN + .04 * Math.sin(t * 6));
  }
  if (frame && hitSource) {
    const hit = frame.getHitTestResults(hitSource)[0];
    reticle.visible = !!hit;
    if (hit) reticle.matrix.fromArray(hit.getPose(renderer.xr.getReferenceSpace()).transform.matrix);
  }
  if (controls.enabled) controls.update();
  renderer.render(scene, camera);
});
