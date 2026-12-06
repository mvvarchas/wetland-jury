import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const Z0 = 888; // model y=0 is Rhino z 888 m
const EXAG = 2.5; // vertical exaggeration of the whole twin (stated in the dock)

// ---------- content data ----------
const LEVELS = [["Normal", 896.9], ["2-yr", 898.1], ["5-yr", 899.85], ["10-yr", 900.91], ["25-yr", 902.2], ["100-yr", 904.06]];
const SHEETS = ["S01_Position", "S02_Terrain_Water", "S03_Ecology", "S04_Custodians", "S05_Movement", "S06_Constraints", "S07_Synthesis", "S08_Lessons_Puttenahalli", "S09_Land_use"];
// toggle id -> [label, groups, swatch]
const LAYERS = {
  water_body: ["Water body", ["water_body"], "#5c96b2"],
  drain: ["Drain", ["drain"], "#787878"],
  reeds: ["Reed beds + watering holes", ["reeds"], "#58804a"],
  flyover: ["Flyover", ["flyover"], "#bebebe"],
  rail_bridge: ["Rail bridge", ["rail_bridge"], "#e6e6eb"],
  underpass: ["Underpass helices", ["underpass"], "#d68446"],
  marsh_path: ["Marsh path", ["marsh_path"], "#c4a06e"],
  walkway: ["Yelahanka walkway", ["walkway"], "#aad2e6"],
  stp: ["STPs A–E", ["stp"], "#dcdcd2"],
  bus_stand: ["Bus stand + watch tower", ["bus_stand"], "#a06e46"],
};
const ALL = Object.keys(LAYERS);
const BUILT = (upto) => ALL.slice(0, ALL.indexOf(upto) + 1);
// story step -> terrain, layers on, camera focus (groups), view (azimuth°, elevation°, distance factor), pin, water
const STEPS = {
  hero:     { terrain: "existing", on: [], focus: null, view: [200, 38, 1.05] },
  problem:  { terrain: "existing", on: [], focus: null, view: [180, 70, 0.95] },
  data:     { terrain: "existing", on: [], focus: null, view: [230, 32, 0.9] },
  twin:     { terrain: "existing", on: [], focus: null, view: [160, 30, 0.75], water: true },
  strategy: { terrain: "proposed", on: ["water_body", "drain"], focus: null, view: [200, 45, 0.9] },
  i01:      { terrain: "proposed", on: ["water_body", "drain"], focus: ["water_body"], view: [210, 42, 1.1], pin: "01 Water body" },
  i02:      { terrain: "proposed", on: BUILT("flyover"), focus: ["flyover"], view: [235, 24, 2.4], pin: "02 West flyover" },
  i03:      { terrain: "proposed", on: BUILT("rail_bridge"), focus: ["rail_bridge"], view: [150, 24, 2.2], pin: "03 Rail bridge" },
  i04:      { terrain: "proposed", on: BUILT("reeds"), focus: ["reeds"], view: [190, 48, 1.15], pin: "04 Reed beds" },
  i05:      { terrain: "proposed", on: BUILT("walkway"), focus: ["marsh_path", "underpass", "walkway"], view: [205, 36, 1.0], pin: "05 Park-only path" },
  stp:      { terrain: "proposed", on: ALL, focus: ["bus_stand"], view: [240, 20, 7], pin: "Bus stand + watch tower" },
  all:      { terrain: "proposed", on: ALL, focus: null, view: [205, 34, 0.85] },
};

// ---------- static UI ----------
$("#sheetStrip").innerHTML = SHEETS.map((s) => `<figure><img loading="lazy" src="media/sheet_${s}.jpg" alt="Analysis sheet ${s.replace(/_/g, " ")}"><figcaption>${s.replace(/_/g, " ")}</figcaption></figure>`).join("");
$("#levelChips").innerHTML = LEVELS.map(([n, v]) => `<button class="chip" type="button" data-level="${v}" aria-pressed="false">${n} · ${v.toFixed(2)}</button>`).join("");
$("#toggles").innerHTML = ALL.map((k) => `<label class="tg"><input type="checkbox" data-layer="${k}"><i style="background:${LAYERS[k][2]}"></i>${LAYERS[k][0]}</label>`).join("");
$$("[data-strip]").forEach((b) => b.addEventListener("click", () => {
  const s = document.getElementById(b.dataset.strip);
  s.scrollBy({ left: b.dataset.dir * s.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
}));
$("#dockToggle").addEventListener("click", () => {
  const o = $("#dock").classList.toggle("open");
  $("#dockToggle").setAttribute("aria-expanded", o);
});

// ---------- three ----------
const canvas = $("#twin");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
const BG = new THREE.Color("#0d1714");
scene.background = BG;
scene.fog = new THREE.Fog(BG, 2600, 7000);
const camera = new THREE.PerspectiveCamera(38, 1, 2, 8000);
camera.position.set(-400, 600, 900);
scene.add(new THREE.HemisphereLight("#d6e6ec", "#3b4a30", 1.5));
const sun = new THREE.DirectionalLight("#ffe2b8", 2.4);
sun.position.set(-600, 500, 300);
scene.add(sun);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 20;
controls.maxDistance = 2600;
controls.enabled = false;

const groups = {}; // name -> THREE.Group
// On claude.ai the GLBs are artifact assets (/_blob/…); locally they are plain files.
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
let URLS = {};
const urlOf = (g) => URLS[g] || `models/${g}.glb`;
const loader = new GLTFLoader();

// water plane (sized once terrain loads)
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: "#3f88a3", roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.78, depthWrite: false })
);
water.renderOrder = 2;
water.visible = false;
const world = new THREE.Group();
world.scale.y = EXAG;
scene.add(world);
world.add(water);

// survey-plate terrain: elevation tint + 1 m contour lines, drawn in the shader
function terrainMaterial(lowHex, highHex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLow = { value: new THREE.Color(lowHex) };
    sh.uniforms.uHigh = { value: new THREE.Color(highHex) };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
varying float vH;`).replace("#include <begin_vertex>", `#include <begin_vertex>
vH = position.y;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying float vH;
uniform vec3 uLow;
uniform vec3 uHigh;`).replace("#include <color_fragment>", `#include <color_fragment>
      float f = fract(vH); float w = fwidth(vH);
      float line = 1.0 - smoothstep(0.0, w * 1.5, min(f, 1.0 - f));
      float major = 1.0 - smoothstep(0.0, w * 2.0, min(fract(vH / 5.0), 1.0 - fract(vH / 5.0)) * 5.0);
      diffuseColor.rgb = mix(uLow, uHigh, smoothstep(4.0, 22.0, vH));
      diffuseColor.rgb *= 1.0 - 0.28 * line - 0.25 * major;`);
  };
  return m;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // desktop: story card sits left, dock right, so push the subject into the clear middle-right
  if (w > 900) camera.setViewOffset(w, h, -w * 0.1, 0, w, h); else camera.setViewOffset(w, h, 0, -h * 0.14, w, h); // phone: card sits top-middle, push subject down
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---------- state ----------
const state = { terrain: "existing", on: new Set(), level: 896.9, waterOn: false, step: "hero" };

function setTerrain(t) {
  state.terrain = t;
  if (groups.terrain_existing) groups.terrain_existing.visible = t === "existing";
  if (groups.terrain_proposed) groups.terrain_proposed.visible = t === "proposed";
  $$("[data-terrain]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.terrain === t));
}
function setLayers(list) {
  state.on = new Set(list);
  syncLayers();
}
function syncLayers() {
  for (const k of ALL) for (const g of LAYERS[k][1]) if (groups[g]) groups[g].visible = state.on.has(k);
  $$("[data-layer]").forEach((i) => (i.checked = state.on.has(i.dataset.layer)));
}
function tagFor(v) {
  let best = null;
  for (const [n, l] of LEVELS) if (Math.abs(l - v) < 0.06) best = n;
  return best ? `${best} level` : v < 896.9 ? "below normal level" : "between return periods";
}
function setLevel(v, fromSlider) {
  state.level = v;
  water.position.y = v - Z0;
  $("#wl").textContent = `${v.toFixed(2)} m`;
  $("#wlTag").textContent = tagFor(v);
  if (!fromSlider) $("#level").value = v;
  $$("[data-level]").forEach((b) => b.setAttribute("aria-pressed", Math.abs(+b.dataset.level - v) < 0.06));
}
function setWater(on) {
  state.waterOn = on;
  water.visible = on;
  $("#waterOn").checked = on;
}

$$("[data-terrain]").forEach((b) => b.addEventListener("click", () => setTerrain(b.dataset.terrain)));
$("#toggles").addEventListener("change", (e) => {
  const k = e.target.dataset.layer;
  if (!k) return;
  e.target.checked ? state.on.add(k) : state.on.delete(k);
  syncLayers();
});
$("#waterOn").addEventListener("change", (e) => setWater(e.target.checked));
$("#level").addEventListener("input", (e) => { state.manual = true; setWater(true); setLevel(+e.target.value, true); });
$("#levelChips").addEventListener("click", (e) => {
  const v = e.target.closest("[data-level]")?.dataset.level;
  if (v) { state.manual = true; setWater(true); animateLevel(+v); }
});
$("[data-compare]").addEventListener("click", () => {
  let n = 0;
  const id = setInterval(() => { setTerrain(n % 2 ? "proposed" : "existing"); if (++n > 5) clearInterval(id); }, 900);
});

let levelAnim = null;
function animateLevel(to) {
  const from = state.level, t0 = performance.now(), dur = reduce ? 1 : 1400;
  levelAnim = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    setLevel(from + (to - from) * ease(t));
    if (t === 1) levelAnim = null;
  };
}

// ---------- camera ----------
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let siteBox = new THREE.Box3(new THREE.Vector3(-600, 0, -560), new THREE.Vector3(600, 30, 580));
let tween = null;
const target = new THREE.Vector3();

function boxOf(names) {
  const b = new THREE.Box3();
  for (const n of names) if (groups[n]) b.expandByObject(groups[n]);
  return b.isEmpty() ? siteBox.clone() : b;
}
function viewFor(step) {
  const s = STEPS[step];
  const box = s.focus ? boxOf(s.focus) : siteBox;
  const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  const r = Math.max(40, Math.hypot(sz.x, sz.z) * 0.5);
  const [az, el, k] = s.view;
  const d = (r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * k * 0.62 * (camera.aspect < 1 ? 1.6 : 1);
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  const pos = new THREE.Vector3(c.x + d * Math.cos(e) * Math.sin(a), c.y + d * Math.sin(e), c.z + d * Math.cos(e) * Math.cos(a));
  return { pos, look: c, top: new THREE.Vector3(c.x, box.max.y, c.z) };
}
function flyTo(step, instant) {
  const v = viewFor(step);
  if (instant || reduce) { camera.position.copy(v.pos); target.copy(v.look); tween = null; return; }
  tween = { p0: camera.position.clone(), t0: target.clone(), p1: v.pos, t1: v.look, start: performance.now(), dur: 1800 };
}

// ---------- pins ----------
const pinEl = document.createElement("div");
pinEl.className = "pin";
$("#labels").appendChild(pinEl);
let pinAt = null;

// ---------- story steps ----------
function applyStep(step) {
  const s = STEPS[step];
  if (!s || step === state.step) return;
  state.step = step;
  state.manual = false;
  document.body.classList.toggle("onhero", step === "hero");
  setTerrain(s.terrain);
  setLayers(s.on);
  if (s.water) { setWater(true); } else if (step !== "all") setWater(false);
  if (!s.water && state.level !== 896.9 && step !== "all") setLevel(896.9);
  pinEl.classList.remove("on");
  pinAt = s.pin ? viewFor(step).top : null;
  if (s.pin) { pinEl.textContent = s.pin; setTimeout(() => pinEl.classList.add("on"), reduce ? 0 : 1200); }
  if (!document.body.classList.contains("explore")) flyTo(step);
}
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) applyStep(e.target.dataset.step);
}, { rootMargin: "-45% 0px -45% 0px" });
$$("[data-step]").forEach((el) => io.observe(el));

// scroll-scrubbed flood in the twin chapter
const twinStep = $("#twin-step");
addEventListener("scroll", () => {
  if (state.step !== "twin" || levelAnim || state.manual) return;
  const r = twinStep.getBoundingClientRect();
  const p = THREE.MathUtils.clamp((innerHeight * 0.5 - r.top) / (r.height - innerHeight * 0.5), 0, 1);
  setLevel(+(896.9 + p * (904.06 - 896.9)).toFixed(2));
}, { passive: true });

// ---------- explore ----------
function explore(on) {
  document.body.classList.toggle("explore", on);
  controls.enabled = on;
  if (on) { tween = null; controls.target.copy(target); }
  else { target.copy(controls.target); flyTo(state.step); }
}
$$("[data-explore]").forEach((b) => b.addEventListener("click", () => explore(true)));
$("#closeExplore").addEventListener("click", () => explore(false));
addEventListener("keydown", (e) => { if (e.key === "Escape") { explore(false); closeAR(); } });

// ---------- AR (lazy model-viewer) ----------
let mvLoaded = false;
function openAR() {
  if (!mvLoaded) {
    const s = document.createElement("script");
    s.type = "module";
    s.src = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js";
    document.head.appendChild(s);
    $("#arSlot").innerHTML = `<model-viewer src="${urlOf("wetland_ar")}" alt="Wetland corridor model at 1:1000" ar ar-modes="webxr scene-viewer quick-look" ar-placement="floor" camera-controls touch-action="pan-y" shadow-intensity="0.6" exposure="1.1" camera-orbit="200deg 55deg auto"><button slot="ar-button" class="cta arbtn" type="button">View in your space</button></model-viewer>`;
    mvLoaded = true;
  }
  $("#ar").classList.add("open");
}
function closeAR() { $("#ar").classList.remove("open"); }
$$("[data-ar]").forEach((b) => b.addEventListener("click", openAR));
$("#arClose").addEventListener("click", closeAR);
$("#ar").addEventListener("click", (e) => { if (e.target.id === "ar") closeAR(); });

// ---------- loading ----------
const ORDER = ["terrain_existing", "terrain_proposed", "water_body", "drain", "reeds", "flyover", "rail_bridge", "underpass", "marsh_path", "walkway", "stp", "bus_stand"];
async function loadAll() {
  let man = null;
  try { man = await (await fetch("models/manifest.json")).json(); } catch { /* sizes unknown: count files */ }
  if (!LOCAL) try { URLS = await (await fetch("models/urls.json")).json(); } catch { /* fall back to files */ }
  const total = man ? ORDER.reduce((s, g) => s + man.groups[g].kb * 1024, 0) : ORDER.length;
  const got = {};
  const tick = () => {
    const sum = Object.values(got).reduce((a, b) => a + b, 0);
    const pct = Math.min(100, (sum / total) * 100);
    $("#loadBar").style.width = pct + "%";
    $("#loadTxt").textContent = `Loading the twin… ${(sum / 1048576).toFixed(1)} of ${(total / 1048576).toFixed(1)} MB`;
  };
  const one = (g, url = urlOf(g)) => new Promise((res) => {
    loader.load(url, (gltf) => {
      const root = gltf.scene;
      const terrain = g.startsWith("terrain");
      const tmat = terrain && (g === "terrain_existing" ? terrainMaterial("#3c4a33", "#a39a7c") : terrainMaterial("#2f4a34", "#a7a37e"));
      root.traverse((o) => {
        if (!o.isMesh) return;
        if (tmat) o.material = tmat;
        if (g === "water_body") { o.material.color.set("#2e6a82"); o.material.opacity = 0.9; o.material.roughness = 0.2; }
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        o.material.side = THREE.DoubleSide;
      });
      root.visible = false;
      groups[g] = root;
      world.add(root);
      got[g] = man ? man.groups[g].kb * 1024 : 1;
      tick();
      res();
    }, (e) => { if (man && e.loaded) { got[g] = Math.min(e.loaded, man.groups[g].kb * 1024); tick(); } }, (err) => { if (url !== `models/${g}.glb`) { one(g, `models/${g}.glb`).then(res); return; } console.warn(g, err); got[g] = man ? man.groups[g].kb * 1024 : 1; tick(); res(); });
  });
  // terrain first so the page has ground quickly, then the rest in parallel
  await one("terrain_existing");
  siteBox = new THREE.Box3().setFromObject(groups.terrain_existing);
  const s = siteBox.getSize(new THREE.Vector3()), c = siteBox.getCenter(new THREE.Vector3());
  water.scale.set(s.x * 1.02, 1, s.z * 1.02);
  water.position.set(c.x, state.level - Z0, c.z);
  const step = state.step;
  state.step = null;
  applyStep(step);
  flyTo(step, true);
  document.body.classList.add("ready");
  await Promise.all(ORDER.slice(1).map((g) => one(g)));
  const cur = state.step;
  state.step = null;
  applyStep(cur); // re-apply now that every group exists
  document.body.classList.add("loaded");
}

// ---------- loop ----------
const tmp = new THREE.Vector3();
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (levelAnim) levelAnim(now);
  if (document.body.classList.contains("explore")) controls.update();
  else {
    if (tween) {
      const t = Math.min(1, (now - tween.start) / tween.dur), k = ease(t);
      camera.position.lerpVectors(tween.p0, tween.p1, k);
      target.lerpVectors(tween.t0, tween.t1, k);
      if (t === 1) tween = null;
    } else if (!reduce) {
      // slow drift around the subject keeps the twin alive between chapters
      tmp.copy(camera.position).sub(target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, dt * 0.025);
      camera.position.copy(target).add(tmp);
    }
    camera.lookAt(target);
  }
  if (pinAt) {
    tmp.copy(pinAt).project(camera);
    pinEl.style.left = `${(tmp.x * 0.5 + 0.5) * innerWidth}px`;
    pinEl.style.top = `${(-tmp.y * 0.5 + 0.5) * innerHeight - 26}px`;
  }
  renderer.render(scene, camera);
});

setLevel(896.9);
loadAll();
window.__twin = { camera, target, groups, get siteBox() { return siteBox; }, state }; // debug handle for QA
