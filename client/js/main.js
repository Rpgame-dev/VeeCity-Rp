// الملف الرئيسي: بيربط المدينة والشخصيات والعربيات والسلاح والسيرفر والواجهة
import * as THREE from 'three';
import { World, QUALITY } from './world.js';
import { City } from './city.js';
import { Character, clothThumb } from './character.js';
import { Controls } from './controls.js';
import { Net } from './net.js';
import { buildVehicle, VehicleSim, poseVehicle, SEATS } from './vehicles.js';
import { buildFurniture, FURN_SIZE } from './furniture.js';
import * as sfx from './sfx.js';
import { Graphics, loadAssets, ASSETS } from './graphics.js';

const S = window.SHARED;
const L = S.LAYOUT;
const $ = (id) => document.getElementById(id);
const LS = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } },
};
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (!isTouch) document.body.classList.add('desktop');
const fmt = (n) => '$' + Math.floor(n).toLocaleString('en');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

const state = {
  mode: 'loading', account: null, token: LS.get('dunya_token'), quality: LS.get('dunya_quality') || (isTouch ? 'medium' : 'high'),
  inWorld: false, myId: 0, players: new Map(), serverOffset: 0, worldStart: Date.now(),
  chatChannel: 'local', chatFilter: 'all', emote: null, emoteT: 0, pendingCrystals: new Map(),
  kicked: false, reconnecting: false, zone: '',
  me: { money: 0, hp: 100, hunger: 100, thirst: 100, food: {}, weapons: [], clothes: [], vehicles: [], furnInv: {}, furniture: [], houseIndex: null, jailUntil: 0, wantedUntil: 0, isAdmin: false, god: false, downUntil: 0 },
  flags: {}, vehicles: new Map(), houses: new Map(), shops: new Map(), alerts: new Map(),
  rob: null, brokenHouse: null, gps: null, action: null, placing: null, furn: new Map(), furnReq: new Map(),
};
const now = () => Date.now() + state.serverOffset;

// ================= الريندرر =================
const Q = QUALITY[state.quality] || QUALITY.high;
const canvas = $('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.antialias, powerPreference: 'high-performance' });
} catch (e) { $('loadingText').textContent = 'جهازك مش بيدعم WebGL 😢'; throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = Q.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, Q.far);
const controls = new Controls(canvas, $('joystick'), $('knob'));
const sens = Number(LS.get('dunya_sens'));
if (sens) controls.lookSensitivity = sens / 1000;
const net = new Net();
let world = null, city = null, gfx = null;

// ================= استوديو الشخصية =================
const studio = new THREE.Scene();
{
  const bg = document.createElement('canvas'); bg.width = 16; bg.height = 256;
  const g = bg.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#1b2a5a'); gr.addColorStop(0.6, '#0e1430'); gr.addColorStop(1, '#070a18');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(bg); t.colorSpace = THREE.SRGBColorSpace;
  studio.background = t;
  studio.add(new THREE.HemisphereLight(0xcfe3ff, 0x2a2040, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(2.5, 4, 3); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -2; key.shadow.camera.right = 2; key.shadow.camera.top = 3; key.shadow.camera.bottom = -1; key.shadow.camera.updateProjectionMatrix();
  studio.add(key);
  const rim = new THREE.DirectionalLight(0x8b5cf6, 2.2); rim.position.set(-3, 2.5, -3); studio.add(rim);
  const rim2 = new THREE.DirectionalLight(0x36d1ff, 1.6); rim2.position.set(3, 1.5, -2.5); studio.add(rim2);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.14, 64), new THREE.MeshStandardMaterial({ color: '#1e2546', roughness: 0.35, metalness: 0.6 }));
  plat.position.y = -0.07; plat.receiveShadow = true; studio.add(plat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.025, 12, 96), new THREE.MeshBasicMaterial({ color: '#36d1ff' }));
  ring.rotation.x = Math.PI / 2; studio.add(ring);
}
const studioCam = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 50);
let preview = null, previewYaw = 0.4, previewDrag = null;
const draft = Object.assign({}, S.DEFAULT_CHARACTER);
function layoutStudio() {
  const W = window.innerWidth, H = window.innerHeight;
  studioCam.aspect = W / H;
  if (W >= H) { studioCam.position.set(0, 1.05, 4.6); studioCam.setViewOffset(W, H, W * 0.22, 0, W, H); }
  else { studioCam.position.set(0, 1.0, 8.2); studioCam.setViewOffset(W, H, 0, H * 0.27, W, H); }
  studioCam.lookAt(0, 0.92, 0);
  studioCam.updateProjectionMatrix();
}

// ================= الشاشات =================
function showScreen(id) {
  for (const s of ['loading', 'auth', 'creator']) $(s).classList.toggle('show', s === id);
  $('hud').classList.toggle('hidden', id !== 'hud');
  state.mode = id === 'hud' ? 'world' : id;
  controls.enabled = id === 'hud';
}
function setLoading(t, err) {
  $('loadingText').textContent = t;
  $('retryBtn').classList.toggle('hidden', !err);
  document.querySelector('#loading .spinner').classList.toggle('hidden', !!err);
}
function setMsg(e, text, ok) { e.textContent = text || ''; e.className = 'msg ' + (ok ? 'ok' : 'err'); }
function toast(text, cls) {
  const d = el('div', 'toast ' + (cls || ''), text);
  $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3100);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
function overlay(text, spinner, btn) {
  $('overlay').classList.toggle('show', !!text);
  if (!text) return;
  $('overlayText').textContent = text;
  $('overlaySpinner').classList.toggle('hidden', !spinner);
  $('overlayBtn').classList.toggle('hidden', !btn);
}

// ================= التشغيل =================
async function boot() {
  setLoading('بيبني المدينة...');
  await new Promise(r => setTimeout(r, 50));
  world = new World(renderer, state.quality);
  city = new City(world);
  gfx = new Graphics(renderer, world.scene, camera, world, Q);
  layoutStudio();
  // موديلات حقيقية (لو موجودة في assets) بتتحمل في الخلفية
  loadAssets().then(() => {
    if (ASSETS.hdri) gfx.setHdri(ASSETS.hdri);
    if (Object.keys(ASSETS.cars).length) { refreshVehicleMeshes(); toast('🚗 الموديلات الحقيقية اتحملت', 'xp'); }
    if (Object.keys(ASSETS.characters).length) {
      if (me) me.char.setAppearance(me.char.app);
      for (const p of state.players.values()) p.char.setAppearance(p.char.app);
      if (preview) preview.setAppearance(preview.app);
    }
  }).catch(e => console.warn('assets', e));
  requestAnimationFrame(loop);
  await connectAndAuth();
}
async function connectAndAuth() {
  setLoading('بيتصل بالسيرفر...');
  try { await net.connect(); } catch (e) {
    setLoading('مش قادر يتصل بالسيرفر. اتأكد من النت وحاول تاني.', true);
    showScreen('loading'); return;
  }
  if (state.token) {
    try {
      const r = await net.request({ t: 'resume', token: state.token }, ['auth_ok']);
      if (r.t === 'auth_ok') return onAuth(r);
      if (r.code === 'banned') { setLoading(r.msg, true); return; }
    } catch (e) { /* */ }
    state.token = null; LS.del('dunya_token');
  }
  showScreen('auth');
}
$('retryBtn').onclick = () => connectAndAuth();
function onAuth(r) {
  state.token = r.token; LS.set('dunya_token', r.token);
  state.account = r.account;
  state.me.clothes = r.account.clothes || [];
  if (!r.account.character) openCreator('first'); else joinWorld();
}

// ================= فورمات الدخول =================
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === b.dataset.tab));
  setMsg($('authMsg'), '');
});
document.querySelectorAll('input.code').forEach(i => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); }));
async function submitAuth(form, msg, okTypes) {
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  setMsg($('authMsg'), 'لحظة...', true);
  try {
    if (!net.connected) await net.connect();
    const r = await net.request(msg, okTypes);
    if (r.t === 'error') { setMsg($('authMsg'), r.msg); return null; }
    return r;
  } catch (e) { setMsg($('authMsg'), 'مشكلة في الاتصال، جرب تاني'); return null; }
  finally { btn.disabled = false; }
}
$('loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target;
  const r = await submitAuth(f, { t: 'login', username: f.username.value.trim(), password: f.password.value }, ['auth_ok']);
  if (r) { f.password.value = ''; setMsg($('authMsg'), ''); onAuth(r); }
};
$('registerForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target;
  if (f.password.value !== f.password2.value) return setMsg($('authMsg'), 'الباسوردين مش زي بعض');
  if (!/^\d{6}$/.test(f.recovery.value)) return setMsg($('authMsg'), 'كود الاسترجاع لازم يكون 6 أرقام');
  const r = await submitAuth(f, { t: 'register', username: f.username.value.trim(), password: f.password.value, recovery: f.recovery.value }, ['auth_ok']);
  if (r) { f.reset(); setMsg($('authMsg'), ''); toast('تم إنشاء الحساب! متنساش كود الاسترجاع 🔐', 'xp'); onAuth(r); }
};
$('forgotForm').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target;
  if (f.password.value !== f.password2.value) return setMsg($('authMsg'), 'الباسوردين مش زي بعض');
  const username = f.username.value.trim();
  const r = await submitAuth(f, { t: 'reset', username, recovery: f.recovery.value, newPassword: f.password.value }, ['reset_ok']);
  if (r) {
    f.reset();
    document.querySelector('.tabs button[data-tab=loginForm]').click();
    $('loginForm').username.value = username;
    setMsg($('authMsg'), 'تم تغيير الباسورد ✅ سجل دخول بالباسورد الجديد', true);
  }
};

// صور القطع والإطلالات (متقطعة من صور التصميم): assets/ui
const PHOTO_ITEMS = ['hoodie', 'leather', 'varsity', 'denim', 'camo', 'jeans', 'skinny', 'pants', 'cargo', 'sneakers', 'cap', 'sunglasses'];
const itemPhoto = (id) => PHOTO_ITEMS.includes(id) ? 'assets/ui/item_' + id + '.jpg' : null;
const lookPhoto = (id) => ({ green_hoodie: 'look_green_hoodie', biker: 'look_biker', red_hoodie: 'look_red_hoodie', varsity_cargo: 'look_varsity_cargo', denim_look: 'item_denim', camo_look: 'item_camo' })[id];

// ================= إنشاء الشخصية + محل اللبس =================
let creatorMode = 'first', creatorShop = null;
const owns = (id) => S.isFreeCloth(id) || state.me.clothes.includes(id) || (state.mode === 'creator' && creatorMode === 'first' && S.STARTER_ITEMS.includes(id));
function buildCreatorUI() {
  const box = $('creatorOptions');
  while (box.children.length > 1) box.lastChild.remove();
  const sec = (title, cls) => { const d = el('div', cls || ''); d.appendChild(el('div', 'opt-title', title)); box.appendChild(d); return d; };
  const chips = (parent, key, list) => {
    const c = el('div', 'chips'); c.dataset.key = key;
    for (const o of list) {
      const b = el('button', 'chip'); b.type = 'button'; b.dataset.val = o.id;
      const ph = S.CLOTHES[o.id] && itemPhoto(o.id);
      if (ph) { const im = document.createElement('img'); im.src = ph; im.alt = ''; im.className = 'chip-img'; b.classList.add('has-img'); b.appendChild(im); }
      b.appendChild(document.createTextNode(o.label));
      if (o.price) { const pr = el('span', 'price', '$' + o.price); b.appendChild(pr); }
      b.onclick = () => { draft[key] = o.id; syncCreator(); };
      c.appendChild(b);
    }
    parent.appendChild(c);
  };
  const swatches = (parent, key, palette) => {
    const c = el('div', 'swatches'); c.dataset.key = key;
    for (const col of S.PALETTES[palette]) {
      const b = el('button', 'swatch'); b.type = 'button'; b.style.background = col; b.dataset.val = col;
      b.onclick = () => { draft[key] = col; syncCreator(); };
      c.appendChild(b);
    }
    parent.appendChild(c);
  };
  if (creatorMode !== 'shop') {
    // إطلالات جاهزة (ببلاش أول مرة)
    const ls = sec(creatorMode === 'first' ? 'إطلالات جاهزة 🎁 (ببلاش)' : 'إطلالات جاهزة');
    const lc = el('div', 'looks-grid');
    for (const l of S.LOOKS) {
      const b = el('button', 'look-card'); b.type = 'button'; b.dataset.look = l.id;
      const ph = lookPhoto(l.id);
      if (ph) { const im = document.createElement('img'); im.src = 'assets/ui/' + ph + '.jpg'; im.alt = l.label; im.loading = 'lazy'; b.appendChild(im); }
      b.appendChild(el('span', '', l.label));
      b.onclick = () => { const { id, label, ...rest } = l; Object.assign(draft, rest); syncCreator(); };
      lc.appendChild(b);
    }
    ls.appendChild(lc);
    chips(sec('النوع'), 'body', S.OPTIONS.body);
    chips(sec('الدور في الرول بلاي'), 'role', S.OPTIONS.role);
    swatches(sec('لون البشرة'), 'skin', 'skin');
    const h = sec('الشعر'); chips(h, 'hair', S.OPTIONS.hair); swatches(h, 'hairColor', 'hair');
  }
  for (const slot of S.SLOTS) {
    const s = sec(slot.label);
    chips(s, slot.id, S.clothesFor(slot.id).map(id => ({ id, label: S.CLOTHES[id].label, price: owns(id) ? 0 : S.CLOTHES[id].price })));
    if (slot.color) swatches(s, slot.color, 'cloth');
  }
}
$('charName').addEventListener('input', () => { draft.name = $('charName').value; });
function lockedItems() { return S.SLOTS.map(s => draft[s.id]).filter(id => !owns(id)); }
function syncCreator() {
  document.querySelectorAll('#creatorOptions [data-key]').forEach(c => {
    const key = c.dataset.key;
    c.querySelectorAll('[data-val]').forEach(b => {
      b.classList.toggle('active', String(draft[key]).toLowerCase() === b.dataset.val.toLowerCase());
      if (S.CLOTHES[b.dataset.val]) b.classList.toggle('locked', !owns(b.dataset.val));
    });
  });
  document.querySelectorAll('#creatorOptions [data-look]').forEach(b => {
    const l = S.LOOKS.find(x => x.id === b.dataset.look);
    b.classList.toggle('active', !!l && ['body', 'top', 'bottom', 'topColor'].every(k => String(draft[k]).toLowerCase() === String(l[k]).toLowerCase()));
  });
  if (preview) preview.setAppearance(draft);
  const locked = lockedItems();
  $('buyBar').classList.toggle('hidden', !locked.length);
  if (locked.length) {
    const id = locked[0], c = S.CLOTHES[id];
    $('buyText').textContent = `🔒 ${c.label} — ${fmt(c.price)}`;
    $('buyBtn').classList.toggle('hidden', creatorMode !== 'shop');
    if (creatorMode !== 'shop') $('buyText').textContent += ' (من محل اللبس 👕)';
  }
  $('creatorMoney').textContent = fmt(state.me.money);
}
$('buyBtn').onclick = () => {
  const locked = lockedItems();
  if (!locked.length || !creatorShop) return;
  net.send({ t: 'buy', shop: creatorShop, item: locked[0] });
};
function openCreator(mode, shopId) {
  creatorMode = mode; creatorShop = shopId || null;
  const cur = state.account && state.account.character;
  Object.assign(draft, S.DEFAULT_CHARACTER, cur || {});
  if (!cur) { randomizeDraft(true); const l = S.LOOKS[Math.floor(Math.random() * S.LOOKS.length)]; const { id, label, ...rest } = l; Object.assign(draft, rest); }
  buildCreatorUI();
  $('charName').value = draft.name || '';
  $('nameLabel').classList.toggle('hidden', mode === 'shop');
  $('randomChar').classList.toggle('hidden', mode === 'shop');
  $('creatorMoney').classList.toggle('hidden', mode === 'first');
  $('creatorTitle').textContent = mode === 'shop' ? '👕 محل اللبس' : mode === 'first' ? 'اعمل شخصيتك' : 'تعديل الشخصية';
  $('saveChar').textContent = mode === 'first' ? 'يلا ندخل المدينة 🏙️' : 'البس وارجع ✅';
  $('cancelChar').classList.toggle('hidden', mode === 'first');
  setMsg($('charMsg'), '');
  if (!preview) { preview = new Character(draft, { label: false }); studio.add(preview.root); }
  syncCreator();
  showScreen('creator');
  layoutStudio();
}
function randomizeDraft(keepName) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (const k of ['body', 'hair', 'role']) draft[k] = pick(S.OPTIONS[k]).id;
  if (draft.role === 'police' || draft.role === 'doctor') draft.role = 'citizen';
  for (const slot of S.SLOTS) draft[slot.id] = pick(S.clothesFor(slot.id).filter(owns));
  draft.skin = pick(S.PALETTES.skin); draft.hairColor = pick(S.PALETTES.hair);
  for (const k of ['topColor', 'bottomColor', 'shoesColor', 'hatColor', 'extraColor']) draft[k] = pick(S.PALETTES.cloth);
  if (draft.body === 'male' && (draft.top === 'dress' || draft.bottom === 'skirt')) { draft.top = 'tshirt'; draft.bottom = 'jeans'; }
  if (!keepName) draft.name = $('charName').value;
}
$('randomChar').onclick = () => { randomizeDraft(); syncCreator(); };
$('cancelChar').onclick = () => { if (state.inWorld) showScreen('hud'); };
$('saveChar').onclick = async () => {
  draft.name = $('charName').value.trim();
  if (draft.name.length < 2) return setMsg($('charMsg'), 'اكتب اسم للشخصية (حرفين على الأقل)');
  if (lockedItems().length) return setMsg($('charMsg'), 'فيه لبس لسه مش مشتريه 🔒 اشتريه الأول أو اختار حاجة تانية');
  $('saveChar').disabled = true;
  try {
    const r = await net.request({ t: 'saveCharacter', character: draft }, ['character_ok']);
    if (r.t === 'error') return setMsg($('charMsg'), r.msg);
    state.account = r.account;
    if (state.inWorld && me) { me.char.setAppearance(r.account.character); updateHud(); showScreen('hud'); }
    else joinWorld();
  } catch (e) { setMsg($('charMsg'), 'مشكلة في الاتصال، جرب تاني'); }
  finally { $('saveChar').disabled = false; }
};
canvas.addEventListener('pointerdown', (e) => { if (state.mode === 'creator') previewDrag = e.clientX; });
window.addEventListener('pointermove', (e) => { if (previewDrag !== null && state.mode === 'creator') { previewYaw += (e.clientX - previewDrag) * 0.01; previewDrag = e.clientX; } });
window.addEventListener('pointerup', () => { previewDrag = null; });

// ================= دخول العالم =================
let me = null;
function joinWorld() { setLoading('بيدخل المدينة...'); showScreen('loading'); net.send({ t: 'join' }); }

net.on('welcome', (m) => {
  state.serverOffset = m.serverNow - Date.now();
  state.worldStart = m.worldStart;
  state.myId = m.you.id;
  state.inWorld = true;
  for (const p of state.players.values()) removePlayerObj(p);
  state.players.clear();
  world.clearCrystals();
  for (const v of state.vehicles.values()) world.scene.remove(v.mesh);
  state.vehicles.clear();
  if (me) { if (me.driving) me.driving = null; me.char.dispose(); }
  Object.assign(state.me, m.me);
  state.rob = null; state.brokenHouse = null; state.action = null; cancelPlacing();
  if (state.wardrobe) { state.wardrobe = null; if (me && me.char.setLabelVisible) me.char.setLabelVisible(true); document.body.classList.remove('wardrobe-open'); $('wardrobe').classList.add('hidden'); controls.enabled = true; }

  const char = new Character(m.you.character, { isSelf: true });
  char.setLevel(m.you.level);
  world.scene.add(char.root);
  me = { char, pos: new THREE.Vector3(m.you.x, m.you.y, m.you.z), vy: 0, ry: m.you.ry, grounded: true, anim: 'idle', sentKey: '', driving: null, lastFire: 0 };
  char.root.position.copy(me.pos);
  camTarget.copy(me.pos).y += 1.5;
  controls.yaw = me.ry + Math.PI;
  applyMyFlags(m.you);

  for (const p of m.players) addPlayer(p);
  for (const c of m.crystals) world.addCrystal(c);
  for (const v of m.vehicles) spawnVehicle(v);
  state.houses.clear();
  for (const h of m.houses) { state.houses.set(h.index, { owner: h.owner, open: h.open }); city.setDoor(h.index, h.open); }
  for (const sh of m.shops) { state.shops.set(sh.id, { robbing: sh.robbing }); city.setShopState(sh.id, sh.robbing, false); }
  state.alerts.clear();
  for (const a of m.alerts) state.alerts.set(a.id, a);
  renderAlerts();
  $('chatLog').innerHTML = '';
  for (const c of m.history) addChat(c, true);
  $('onlineCount').textContent = m.online;
  $('btnAdmin').classList.toggle('hidden', !state.me.isAdmin);
  updateHud(); updateWeaponBtn();
  showScreen('hud');
  overlay(null);
  state.reconnecting = false; state.zone = '';
  keepAwake();
  if (state.me.houseIndex !== null && state.me.houseIndex !== undefined && !LS.get('dunya_house_hint')) {
    LS.set('dunya_house_hint', '1');
    setTimeout(() => toast(`🏠 عندك بيت رقم ${state.me.houseIndex + 1}! افتح 🎒 > بيتي عشان تروحله`, 'xp'), 2500);
  }
});

let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.inWorld) keepAwake(); if (document.hidden) controls.keys.clear(); });

// ---------- اللاعيبة التانيين ----------
function addPlayer(p) {
  if (p.id === state.myId || state.players.has(p.id)) return;
  const char = new Character(p.character);
  char.setLevel(p.level);
  char.root.position.set(p.x, p.y, p.z);
  char.root.rotation.y = p.ry;
  world.scene.add(char.root);
  const o = { id: p.id, char, pos: new THREE.Vector3(p.x, p.y, p.z), target: new THREE.Vector3(p.x, p.y, p.z), ry: p.ry, curRy: p.ry, anim: p.anim, level: p.level, character: p.character, speed: 0, flags: {}, vehMesh: null };
  state.players.set(p.id, o);
  applyFlags(o, p);
}
function removePlayerObj(p) {
  if (p.vehMesh) world.scene.remove(p.vehMesh);
  p.char.dispose();
}
function applyFlags(p, f) {
  p.flags = { admin: !!f.admin, weapon: f.weapon || null, veh: f.veh || null, down: !!f.down, wanted: !!f.wanted, jailed: !!f.jailed, invis: !!f.invis };
  p.char.setFlags(p.flags);
  p.char.setWeapon(p.flags.weapon);
  p.char.setFaded(p.flags.invis);
  const vk = p.flags.veh ? p.flags.veh.key : null;
  if ((p.vehMesh && p.vehMesh.userData.key) !== vk) {
    if (p.vehMesh) { world.scene.remove(p.vehMesh); p.vehMesh = null; }
    if (p.flags.veh) { p.vehMesh = buildVehicle(p.flags.veh.model, p.flags.veh.color); p.vehMesh.userData.key = vk; world.scene.add(p.vehMesh); }
  }
}
function applyMyFlags(f) {
  const was = state.flags;
  state.flags = { admin: !!f.admin, weapon: f.weapon || null, veh: f.veh || null, down: !!f.down, wanted: !!f.wanted, jailed: !!f.jailed, invis: !!f.invis };
  me.char.setFlags(state.flags);
  me.char.setWeapon(state.flags.weapon);
  me.char.setFaded(state.flags.invis);
  if (was.wanted !== state.flags.wanted || was.jailed !== state.flags.jailed) updateBadges();
  if (!state.flags.veh && me.driving) leaveVehicleLocal();
  updateWeaponBtn();
}

net.on('player_join', (m) => { addPlayer(m.p); $('onlineCount').textContent = m.online; });
net.on('player_leave', (m) => {
  const p = state.players.get(m.id);
  if (p) { removePlayerObj(p); state.players.delete(m.id); }
  $('onlineCount').textContent = m.online;
});
net.on('player_update', (m) => { const p = state.players.get(m.id); if (p) { p.character = m.character; p.char.setAppearance(m.character); } });
net.on('pflags', (m) => {
  if (m.id === state.myId) return applyMyFlags(m);
  const p = state.players.get(m.id);
  if (p) applyFlags(p, m);
});
net.on('state', (m) => {
  for (const [id, x, y, z, ry, anim] of m.p) {
    if (id === state.myId) continue;
    const p = state.players.get(id);
    if (!p) continue;
    p.target.set(x, y, z); p.ry = ry; p.anim = anim;
  }
});
net.on('emote', (m) => { const p = state.players.get(m.id); if (p) p.anim = m.name; });
net.on('correct', (m) => { if (me) { me.pos.set(m.x, m.y, m.z); me.vy = 0; if (me.driving) { me.driving.sim.x = m.x; me.driving.sim.z = m.z; me.driving.sim.speed = 0; } } });
net.on('teleport', (m) => {
  if (!me) return;
  if (me.driving) leaveVehicleLocal(true);
  me.pos.set(m.x, m.y, m.z); me.vy = 0; me.ry = m.ry || me.ry;
  camTarget.copy(me.pos).y += 1.5;
});
net.on('crystal_spawn', (m) => world.addCrystal(m.c));
net.on('crystal_taken', (m) => { world.removeCrystal(m.id); state.pendingCrystals.delete(m.id); });
net.on('xp', (m) => {
  if (!state.account) return;
  Object.assign(state.account, { xp: m.xp, level: m.level, xpInLevel: m.xpInLevel, xpNeeded: m.xpNeeded });
  const reasons = { crystal: '💎', explore: '🧭', chat: '💬', time: '⏱️' };
  toast(`+${m.gained} XP ${reasons[m.reason] || ''}`, 'xp');
  updateHud();
});
net.on('player_level', (m) => {
  if (m.id === state.myId) {
    if (me) me.char.setLevel(m.level);
    const e = $('levelUp'); e.innerHTML = '';
    e.append(el('div', 'big', `ليفل ${m.level}!`), el('div', '', '🎉 مبروك! طلعت ليفل جديد'));
    e.classList.remove('hidden'); e.style.animation = 'none'; void e.offsetWidth; e.style.animation = '';
    setTimeout(() => e.classList.add('hidden'), 3000);
    sfx.levelUp();
  } else { const p = state.players.get(m.id); if (p) { p.level = m.level; p.char.setLevel(m.level); } }
});

// ---------- الفلوس والإحصائيات ----------
net.on('money', (m) => {
  const before = state.me.money;
  state.me.money = m.money;
  if (m.delta) { toast(`${m.delta > 0 ? '+' : ''}${fmt(m.delta).replace('$-', '-$')} ${m.reason || ''}`, m.delta > 0 ? 'xp' : ''); if (m.delta > 0) sfx.cash(); }
  if (before !== m.money) updateHud();
  refreshModalMoney();
  if (state.wardrobe) $('wdMoney').textContent = fmt(state.me.money);
});
net.on('stats', (m) => { Object.assign(state.me, { money: m.money, hp: m.hp, hunger: m.hunger, thirst: m.thirst }); updateHud(); });
net.on('inv', (m) => {
  Object.assign(state.me, { food: m.food, weapons: m.weapons, clothes: m.clothes, vehicles: m.vehicles, furnInv: m.furnInv, furniture: m.furniture, money: m.money });
  updateHud(); updateWeaponBtn(); refreshOpenModal();
});
net.on('toast', (m) => { toast(m.msg, m.kind === 'err' ? 'err' : m.kind === 'ok' ? 'xp' : ''); if (m.kind === 'err') sfx.error(); });
net.on('ate', () => { sfx.eat(); state.emote = 'eat'; state.emoteT = 2.5; });
net.on('cloth_ok', (m) => { state.me.clothes = m.clothes; sfx.cash(); if (state.wardrobe) { wdMsg('✅ اشتريتها! دوس "تغيير" عشان تلبسها', true); renderWardrobe(); } if (state.mode === 'creator') { buildCreatorUI(); syncCreator(); setMsg($('charMsg'), '✅ اشتريتها! دوس "البس وارجع" عشان تلبسها', true); } });
net.on('admin_state', (m) => { state.me.god = m.god; updateBadges(); });
net.on('character_ok', (m) => { if (m.silent && state.account) { state.account = m.account; updateHud(); } });

// ---------- الإصابة والموت ----------
net.on('down', (m) => { state.me.downUntil = m.until; state.action = null; hideProgress(); sfx.hurt(); updateBadges(); if (me.driving) leaveVehicleLocal(true); });
net.on('died', () => { state.me.downUntil = 0; toast('💀 مت وصحيت في المستشفى', 'err'); updateBadges(); });
net.on('revived', (m) => { state.me.downUntil = 0; toast(`🚑 ${m.by} أنعشك!`, 'xp'); updateBadges(); });
net.on('jailed', (m) => { state.me.jailUntil = m.until; state.rob = null; toast(`⛓️ اتقبض عليك واتسجنت`, 'err'); updateBadges(); });
net.on('hit', () => { const c = $('crosshair'); c.classList.add('hit'); setTimeout(() => c.classList.remove('hit'), 150); });
net.on('hurt', () => { sfx.hurt(); flashDamage(); });
net.on('fire', (m) => {
  const p = state.players.get(m.id);
  if (!p) return;
  const from = p.char.muzzlePosition(new THREE.Vector3());
  tracer(from, new THREE.Vector3(m.x, m.y, m.z));
  p.char.recoil = 1;
  const d = me ? me.pos.distanceTo(p.pos) : 50;
  sfx.shot(Math.max(0.03, 0.35 - d / 300), m.w === 'rifle');
});

// ---------- العربيات ----------
function spawnVehicle(v) {
  let o = state.vehicles.get(v.key);
  if (!o) { o = { v, mesh: buildVehicle(v.model, v.color) }; world.scene.add(o.mesh); state.vehicles.set(v.key, o); }
  o.v = v;
  o.mesh.position.set(v.x, v.y, v.z); o.mesh.rotation.y = v.ry;
  o.mesh.visible = !v.driven || (me && me.driving && me.driving.key === v.key);
}
net.on('veh_spawn', (m) => spawnVehicle(m.v));
net.on('veh_park', (m) => { if (me && me.driving && me.driving.key === m.v.key) return; spawnVehicle(m.v); });
net.on('veh_despawn', (m) => { const o = state.vehicles.get(m.key); if (o) { world.scene.remove(o.mesh); state.vehicles.delete(m.key); } if (me && me.driving && me.driving.key === m.key) leaveVehicleLocal(true); });
net.on('veh_driven', (m) => { const o = state.vehicles.get(m.key); if (o) { o.v.driven = m.driven; if (!(me && me.driving && me.driving.key === m.key)) o.mesh.visible = !m.driven; } });
net.on('veh_entered', (m) => {
  const o = state.vehicles.get(m.key);
  if (!o) return;
  const sim = new VehicleSim(m.model, m.x, m.y, m.z, m.ry);
  sim.fuel = m.fuel;
  o.mesh.visible = true;
  me.driving = { key: m.key, model: m.model, type: S.VEHICLES[m.model].type, sim, mesh: o.mesh };
  controls.yaw = m.ry + Math.PI;
  $('vehHud').classList.remove('hidden');
  cancelPlacing(); updateWeaponBtn();
});
net.on('veh_fuel', (m) => {
  if (me && me.driving && me.driving.key === m.key) me.driving.sim.fuel = m.fuel;
  const v = state.me.vehicles.find(x => x.key === m.key); if (v) v.fuel = m.fuel;
  if (m.fuel <= 0) toast('⛽ البنزين خلص! روح لأقرب بنزينة', 'err');
});
net.on('veh_bought', (m) => { toast(`🎉 مبروك ${m.label}! العربية مستنياك قدام المعرض`, 'xp'); sfx.cash(); closeModal(); const o = state.vehicles.get(m.key); if (o) setGps(o.mesh.position.x, o.mesh.position.z, '🚗 عربيتك الجديدة'); });
// لما الموديلات الحقيقية تتحمل نبدل كل العربيات اللي في الشارع
function refreshVehicleMeshes() {
  for (const o of state.vehicles.values()) {
    const old = o.mesh, nm = buildVehicle(o.v.model, o.v.color);
    nm.position.copy(old.position); nm.rotation.y = old.rotation.y; nm.visible = old.visible;
    world.scene.remove(old); world.scene.add(nm); o.mesh = nm;
    if (me && me.driving && me.driving.key === o.v.key) me.driving.mesh = nm;
  }
  for (const p of state.players.values()) {
    if (!p.vehMesh || !p.flags.veh) continue;
    world.scene.remove(p.vehMesh);
    p.vehMesh = buildVehicle(p.flags.veh.model, p.flags.veh.color); p.vehMesh.userData.key = p.flags.veh.key;
    world.scene.add(p.vehMesh);
  }
}
function leaveVehicleLocal(silent) {
  if (!me || !me.driving) return;
  const d = me.driving;
  me.driving = null;
  me.char.root.visible = true;
  $('vehHud').classList.add('hidden');
  updateWeaponBtn();
  if (!silent) {
    const side = d.type === 'moto' ? 1.1 : 1.9;
    const x = d.sim.x - Math.cos(d.sim.ry) * side, z = d.sim.z + Math.sin(d.sim.ry) * side;
    const p = { x, z }; world.colliders.resolve(p, 0.32);
    me.pos.set(p.x, world.groundHeight(p.x, p.z), p.z);
  }
}

// ---------- المحلات والسرقة ----------
net.on('shop_state', (m) => {
  state.shops.set(m.id, { robbing: m.robbing });
  city.setShopState(m.id, m.robbing, m.safeOpen);
  if (!m.robbing && state.rob && state.rob.shop === m.id) { city.hideNote(m.id); }
});
net.on('rob_info', (m) => {
  const def = L.shops.find(s => s.id === m.shop);
  const notePos = city.showNote(m.shop, m.note);
  const sp = S.toWorld(def, S.SHOP_T.safe.x, S.SHOP_T.safe.z + 0.9);
  state.rob = { shop: m.shop, endsAt: m.endsAt, code: null, notePos, safePos: sp, label: def.label };
  sfx.siren();
  toast('🔫 السرقة بدأت! الكود مكتوب في ورقة مستخبية في الأوضة اللي ورا 📄', 'err');
  updateBadges();
});
net.on('rob_code', (m) => {
  if (!state.rob) return;
  state.rob.code = m.code;
  city.hideNote(m.shop);
  showNotePaper(m.code);
  updateBadges();
});
net.on('rob_end', (m) => {
  if (state.rob) city.hideNote(state.rob.shop);
  state.rob = null;
  closeModal();
  toast(m.msg, m.ok ? 'xp' : 'err');
  if (m.ok) sfx.unlock(); else sfx.error();
  updateBadges();
});
net.on('alert', (m) => {
  state.alerts.set(m.alert.id, m.alert);
  sfx.siren();
  setGps(m.alert.x, m.alert.z, m.alert.label);
  renderAlerts();
  showAnnounce(`👮 ${m.alert.label}`);
});
net.on('alert_end', (m) => {
  const a = state.alerts.get(m.id);
  state.alerts.delete(m.id);
  if (a && state.gps && state.gps.x === a.x && state.gps.z === a.z) clearGps();
  renderAlerts();
});
net.on('announce', (m) => showAnnounce('📢 ' + m.text));

// ---------- البيوت ----------
net.on('door', (m) => {
  const h = state.houses.get(m.house) || { owner: '', open: false };
  h.open = m.open; state.houses.set(m.house, h);
  city.setDoor(m.house, m.open);
});
net.on('house_owner', (m) => { const h = state.houses.get(m.index) || { open: false }; h.owner = m.owner; state.houses.set(m.index, h); });
net.on('house_assigned', (m) => { state.me.houseIndex = m.index; });
net.on('house_info', (m) => {
  const h = state.houses.get(m.house) || { open: false };
  h.owner = m.owner; h.open = m.open; state.houses.set(m.house, h);
  city.setDoor(m.house, m.open);
  renderFurniture(m.house, m.furniture);
  if (m.house === state.me.houseIndex) { state.me.furniture = m.furniture; refreshOpenModal(); }
});
net.on('act_ok', (m) => {
  const labels = { revive: '🚑 بتنعش المصاب...', arrest: '👮 بتقبض عليه...', breakin: '🔨 بتكسر الباب...', housesafe: '💰 بتفتح الخزنة...' };
  state.action = Object.assign(state.pendingAction || {}, { kind: m.kind, start: performance.now(), ms: m.ms, label: labels[m.kind] || '...', x: me.pos.x, z: me.pos.z });
  state.pendingAction = null;
  if (m.kind === 'breakin') { state.brokenHouse = state.action.target; }
  showProgress(state.action.label, 0);
});

// ---------- الشات ----------
function addChat(m, silent) {
  const log = $('chatLog');
  const d = el('div', 'cm ' + (m.kind || 'say') + (m.id === state.myId ? ' me' : ''));
  d.dataset.ch = m.channel;
  if (m.kind === 'system' || m.kind === 'news') {
    d.textContent = (m.kind === 'news' ? '📰 ' : '★ ') + m.text;
    d.classList.add('system');
  } else {
    const ch = el('span', 'ch ' + m.channel, m.channel === 'global' ? 'عام' : 'قريب');
    const lv = el('span', 'lvl', ` Lv${m.level} `);
    const nm = el('span', 'nm', (m.admin ? '👑 ' : '') + m.name);
    if (m.admin) nm.style.color = '#ff4d4d';
    d.append(ch, nm, lv, document.createTextNode(m.kind === 'action' ? ` * ${m.text} *` : `: ${m.text}`));
    if (!silent) { const who = m.id === state.myId ? me : state.players.get(m.id); if (who) who.char.say(m.text, m.kind); }
  }
  if (state.chatFilter !== 'all' && m.channel !== state.chatFilter && !d.classList.contains('system')) d.style.display = 'none';
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  log.appendChild(d);
  while (log.children.length > 80) log.firstChild.remove();
  if (atBottom || m.id === state.myId) log.scrollTop = log.scrollHeight;
}
net.on('chat', (m) => addChat(m));
document.querySelectorAll('#chatTabs button').forEach(b => b.onclick = () => {
  state.chatFilter = b.dataset.ch;
  document.querySelectorAll('#chatTabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('#chatLog .cm').forEach(d => { d.style.display = (state.chatFilter === 'all' || d.dataset.ch === state.chatFilter || d.classList.contains('system')) ? '' : 'none'; });
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
});
function openChat() { $('chatInputBar').classList.remove('hidden'); $('chatInput').focus(); }
function closeChat() { $('chatInputBar').classList.add('hidden'); $('chatInput').blur(); }
function sendChat() { const text = $('chatInput').value.trim(); if (text) net.send({ t: 'chat', text, channel: state.chatChannel }); $('chatInput').value = ''; closeChat(); }
$('btnChat').onclick = openChat; $('chatClose').onclick = closeChat; $('chatSend').onclick = sendChat;
$('chatChannel').onclick = () => { state.chatChannel = state.chatChannel === 'local' ? 'global' : 'local'; $('chatChannel').textContent = state.chatChannel === 'local' ? '📍 قريب' : '🌍 عام'; $('chatInput').focus(); };
$('chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendChat(); } if (e.key === 'Escape') closeChat(); e.stopPropagation(); });

net.on('error', (m) => { if (state.wardrobe) { wdMsg(m.msg); sfx.error(); return; } if (state.mode === 'world' || state.mode === 'creator') { if (state.mode === 'creator') setMsg($('charMsg'), m.msg); else toast(m.msg, 'err'); sfx.error(); if (m.code === 'act') { state.pendingAction = null; } } });
net.on('kicked', (m) => { state.kicked = true; overlay(m.msg || 'اتطردت من السيرفر', false, true); });
net.on('logged_out', () => {});
net.on('_close', () => {
  if (state.kicked) return;
  if (state.inWorld) {
    overlay('انقطع الاتصال... بنحاول نرجع', true, false);
    if (!state.reconnecting) { state.reconnecting = true; setTimeout(reconnect, 1500); }
  } else if (state.mode === 'auth' || state.mode === 'creator') setTimeout(() => net.connect().catch(() => {}), 2000);
});
$('overlayBtn').onclick = () => location.reload();
async function reconnect() {
  try {
    await net.connect();
    const r = await net.request({ t: 'resume', token: state.token }, ['auth_ok']);
    if (r.t !== 'auth_ok') { overlay('الجلسة انتهت، سجل دخول تاني', false, true); LS.del('dunya_token'); return; }
    state.account = r.account;
    net.send({ t: 'join' });
  } catch (e) { setTimeout(reconnect, 3000); }
}

// ================= أزرار الواجهة =================
const EMOTE_TIME = { wave: 2.6, clap: 3, cheer: 2.6, think: 4 };
function doEmote(id) {
  if (!me || state.me.downUntil || me.driving) return;
  state.emote = id; state.emoteT = EMOTE_TIME[id] || 0;
  net.send({ t: 'emote', name: id });
  $('emoteWheel').classList.add('hidden');
}
for (const em of S.EMOTES) { const b = el('button', 'chip', em.label); b.type = 'button'; b.onclick = () => doEmote(em.id); $('emoteWheel').appendChild(b); }
$('btnEmote').onclick = () => $('emoteWheel').classList.toggle('hidden');
// زرار النط: لما تمسك سلاح بيبقى زرار ضرب النار، ولما تسوق بيبقى فرامل
$('btnJump').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (state.flags.weapon && !(me && me.driving)) { firing = true; fire(); return; }
  controls.jumpPressed = true; controls.brakeHeld = true;
});
const releaseJump = () => { controls.brakeHeld = false; firing = false; };
$('btnJump').addEventListener('pointerup', releaseJump);
$('btnJump').addEventListener('pointerleave', releaseJump);
$('btnRun').onclick = () => { controls.runToggle = !controls.runToggle; $('btnRun').classList.toggle('on', controls.runToggle); };
$('btnInv').onclick = () => openInventory('bag');
$('btnWeapon').onclick = () => cycleWeapon();
$('minimap').onclick = () => openMap();
$('gpsClose').onclick = () => clearGps();
window.addEventListener('keydown', (e) => {
  if (state.mode !== 'world' || e.target.tagName === 'INPUT') return;
  if (state.wardrobe) { if (e.code === 'Escape') closeWardrobe(false); return; }
  if (e.key === 'Enter') { e.preventDefault(); openChat(); return; }
  if (e.code === 'KeyE') { const b = document.querySelector('#ctxActions .ctx-btn'); if (b) b.click(); }
  if (e.code === 'KeyF') { firing = true; fire(); }
  if (e.code === 'KeyQ') cycleWeapon();
  if (e.code === 'KeyI') openInventory('bag');
  if (e.code === 'KeyM') openMap();
  if (e.code === 'Escape') closeModal();
  const n = Number(e.key);
  if (n >= 1 && n <= S.EMOTES.length) doEmote(S.EMOTES[n - 1].id);
});
window.addEventListener('keyup', (e) => { if (e.code === 'KeyF') firing = false; });
// كليك بالماوس من غير سحب = ضرب نار
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) downAt = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => { if (downAt && e.pointerType === 'mouse' && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6 && state.flags.weapon) fire(); downAt = null; });

function cycleWeapon() {
  if (!me || me.driving || state.me.downUntil) return;
  const list = [null, ...state.me.weapons];
  if (list.length === 1) return toast('معاكش سلاح. اشتري من محل الأسلحة 🔫', 'err');
  const i = list.indexOf(state.flags.weapon);
  net.send({ t: 'equip', weapon: list[(i + 1) % list.length] });
}
function updateWeaponBtn() {
  const w = state.flags.weapon;
  $('btnWeapon').textContent = w ? S.WEAPONS[w].icon : '✊';
  $('btnWeapon').classList.toggle('on', !!w);
  const armed = !!w && !(me && me.driving);
  $('btnJump').textContent = armed ? '💥' : me && me.driving ? '🛑' : '⤊';
  $('btnJump').classList.toggle('firemode', armed);
  $('crosshair').classList.toggle('hidden', !armed);
}

// ================= القايمة =================
document.querySelectorAll('.close-modal').forEach(b => b.onclick = () => { b.closest('.modal').classList.add('hidden'); if (b.closest('#gModal')) closeModal(); });
document.querySelectorAll('.modal').forEach(m => m.addEventListener('pointerdown', (e) => { if (e.target === m) { m.classList.add('hidden'); if (m.id === 'gModal') closeModal(); } }));
$('btnMenu').onclick = () => $('menuModal').classList.remove('hidden');
{
  const qb = $('qualityBtns');
  for (const k of ['high', 'medium', 'low']) {
    const b = el('button', 'chip' + (k === state.quality ? ' active' : ''), QUALITY[k].label); b.type = 'button';
    b.onclick = () => { if (k === state.quality) return; LS.set('dunya_quality', k); location.reload(); };
    qb.appendChild(b);
  }
  $('sensRange').value = controls.lookSensitivity * 1000;
  $('sensRange').oninput = () => { controls.lookSensitivity = Number($('sensRange').value) / 1000; LS.set('dunya_sens', $('sensRange').value); };
  let soundOn = LS.get('dunya_sound') !== '0';
  sfx.setSound(soundOn);
  $('btnSound').textContent = soundOn ? '🔊 الصوت: شغال' : '🔇 الصوت: مقفول';
  $('btnSound').onclick = () => { soundOn = !soundOn; sfx.setSound(soundOn); LS.set('dunya_sound', soundOn ? '1' : '0'); $('btnSound').textContent = soundOn ? '🔊 الصوت: شغال' : '🔇 الصوت: مقفول'; };
}
$('btnEditChar').onclick = () => { $('menuModal').classList.add('hidden'); openCreator('edit'); };
$('btnWardrobe').onclick = () => { $('menuModal').classList.add('hidden'); openWardrobe(null); };
$('btnFullscreen').onclick = () => {
  const e = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (e.requestFullscreen) e.requestFullscreen().then(() => { try { screen.orientation.lock('landscape'); } catch (err) { /* */ } }).catch(() => {});
};
$('btnLogout').onclick = () => { state.kicked = true; net.send({ t: 'logout' }); LS.del('dunya_token'); setTimeout(() => location.reload(), 300); };
$('btnPlayers').onclick = () => {
  const list = $('playersList'); list.innerHTML = '';
  const rows = [{ name: state.account.character.name + ' (انت)', level: state.account.level, role: state.account.character.role, d: 0, admin: state.me.isAdmin }];
  for (const p of state.players.values()) rows.push({ name: p.character.name, level: p.level, role: p.character.role, d: me ? Math.round(p.pos.distanceTo(me.pos)) : 0, admin: p.flags.admin });
  for (const r of rows) {
    const row = el('div', 'pl-row');
    const nm = el('span', 'nm', (r.admin ? '👑 ' : '') + r.name); if (r.admin) nm.style.color = '#ff4d4d';
    row.append(el('span', 'lv', 'Lv ' + r.level), nm, el('span', 'muted', (S.OPTIONS.role.find(x => x.id === r.role) || {}).label || ''), el('span', 'd', r.d ? r.d + 'm' : ''));
    list.appendChild(row);
  }
  $('playersModal').classList.remove('hidden');
};
$('btnAdmin').onclick = () => openAdmin();

function updateHud() {
  const a = state.account;
  if (!a || !a.character) return;
  $('hudName').textContent = (state.me.isAdmin ? '👑 ' : '') + a.character.name;
  $('hudName').style.color = state.me.isAdmin ? '#ff4d4d' : '';
  $('hudLevel').textContent = 'Lv ' + a.level;
  $('hudRole').textContent = '🎭 ' + ((S.OPTIONS.role.find(r => r.id === a.character.role) || {}).label || '');
  $('hudMoney').textContent = fmt(state.me.money);
  $('xpFill').style.width = Math.min(100, a.xpInLevel / a.xpNeeded * 100) + '%';
  $('xpText').textContent = `${a.xpInLevel} / ${a.xpNeeded} XP`;
  $('hpFill').style.width = state.me.hp + '%';
  $('foodFill').style.width = state.me.hunger + '%';
  $('waterFill').style.width = state.me.thirst + '%';
}
function updateBadges() {
  const b = $('badges'); b.innerHTML = '';
  const t = now();
  if (state.me.jailUntil > t) b.appendChild(el('div', 'badge blue', `⛓️ في السجن: ${mmss(state.me.jailUntil - t)}`));
  if (state.flags.wanted) b.appendChild(el('div', 'badge red', '🚨 مطلوب للشرطة'));
  if (state.rob) b.appendChild(el('div', 'badge gold', `🔫 ${state.rob.label}: ${mmss(state.rob.endsAt - t)} — ${state.rob.code ? `الكود ${state.rob.code} • روح للخزنة 🔐` : 'دوّر على الورقة في الأوضة اللي ورا 📄'}`));
  if (state.flags.invis) b.appendChild(el('div', 'badge', '👻 انت مخفي'));
  if (state.me.hunger < 15) b.appendChild(el('div', 'badge red', '🍔 انت جعان!'));
  if (state.me.thirst < 15) b.appendChild(el('div', 'badge red', '💧 انت عطشان!'));
  const down = state.me.downUntil > t;
  $('downOverlay').classList.toggle('hidden', !down);
  if (down) $('downText').textContent = `مستني مسعف 🚑 — ${mmss(state.me.downUntil - t)}`;
}
function flashDamage() {
  const o = $('downOverlay');
  if (!o.classList.contains('hidden')) return;
  o.classList.remove('hidden'); o.style.opacity = 0.5; o.querySelector('.big').style.visibility = 'hidden';
  setTimeout(() => { o.style.opacity = ''; o.querySelector('.big').style.visibility = ''; if (!(state.me.downUntil > now())) o.classList.add('hidden'); }, 180);
}
let announceT = null;
function showAnnounce(text) {
  const a = $('announce'); a.textContent = text; a.classList.remove('hidden');
  clearTimeout(announceT); announceT = setTimeout(() => a.classList.add('hidden'), 4500);
}
function renderAlerts() {
  const box = $('alerts'); box.innerHTML = '';
  for (const a of state.alerts.values()) {
    const d = el('div', 'alert-item', `${a.label} • ${me ? Math.round(Math.hypot(a.x - me.pos.x, a.z - me.pos.z)) : 0}م`);
    d.onclick = () => setGps(a.x, a.z, a.label);
    box.appendChild(d);
  }
}

// ================= GPS =================
let beacon = null;
function setGps(x, z, label) {
  state.gps = { x, z, label };
  $('gps').classList.remove('hidden');
  if (!beacon) {
    beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 120, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#36ff9a', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    world.scene.add(beacon);
  }
  beacon.visible = true;
  beacon.position.set(x, S.groundAt(x, z) + 60, z);
}
function clearGps() { state.gps = null; $('gps').classList.add('hidden'); if (beacon) beacon.visible = false; }
function updateGps() {
  if (!state.gps || !me) return;
  const dx = state.gps.x - me.pos.x, dz = state.gps.z - me.pos.z, d = Math.hypot(dx, dz);
  if (d < 6) { toast('📍 وصلت!', 'xp'); clearGps(); return; }
  const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw), rx = -fz, rz = fx;
  const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
  $('gpsArrow').style.transform = `rotate(${ang}rad)`;
  $('gpsText').textContent = `${state.gps.label} • ${Math.round(d)}م`;
}

// ================= المودال العام =================
let modalRefresh = null;
function openModal(title, render, tabs, activeTab) {
  $('gTitle').textContent = title;
  $('gModal').classList.remove('hidden');
  const tabsEl = $('gTabs'); tabsEl.innerHTML = '';
  let current = activeTab || (tabs && tabs[0] && tabs[0].id);
  const draw = () => { $('gBody').innerHTML = ''; render($('gBody'), current); refreshModalMoney(); };
  if (tabs) for (const t of tabs) {
    const b = el('button', 'chip' + (t.id === current ? ' active' : ''), t.label); b.type = 'button';
    b.onclick = () => { current = t.id; tabsEl.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b)); draw(); };
    tabsEl.appendChild(b);
  }
  modalRefresh = draw;
  draw();
}
function closeModal() { $('gModal').classList.add('hidden'); modalRefresh = null; }
function refreshOpenModal() { if (modalRefresh && !$('gModal').classList.contains('hidden')) modalRefresh(); }
function refreshModalMoney() { $('gMoney').textContent = fmt(state.me.money); }
function itemCard(icon, name, price, sub, btnText, onClick, opts = {}) {
  const c = el('div', 'item' + (opts.owned ? ' owned' : ''));
  c.append(el('div', 'ic', icon), el('div', 'nm', name));
  if (price !== null && price !== undefined) c.appendChild(el('div', 'pr', fmt(price)));
  if (sub) c.appendChild(el('div', 'sub', sub));
  if (opts.extra) c.appendChild(opts.extra);
  if (btnText) { const b = el('button', 'btn ' + (opts.btnCls || 'primary'), btnText); b.type = 'button'; b.disabled = !!opts.disabled; b.onclick = onClick; c.appendChild(b); }
  return c;
}
function foodSub(f) { return [f.hunger ? `🍔+${f.hunger}` : '', f.thirst ? `💧+${f.thirst}` : '', f.hp ? `❤️+${f.hp}` : ''].filter(Boolean).join(' '); }

function openShop(id) {
  const def = L.shops.find(s => s.id === id);
  if (!def) return;
  const type = def.type;
  if (type === 'clothing') return openWardrobe(id);
  openModal(`${def.icon} ${def.label}`, (body) => {
    const grid = el('div', 'items');
    if (type === 'weapons') {
      for (const [wid, w] of Object.entries(S.WEAPONS)) {
        const own = state.me.weapons.includes(wid);
        grid.appendChild(itemCard(w.icon, w.label, w.price, `ضرر ${w.dmg} • مدى ${w.range}م`, own ? 'معاك ✅' : 'اشتري', () => net.send({ t: 'buy', shop: id, item: wid }), { owned: own, disabled: own }));
      }
      body.appendChild(el('div', 'hint', '⚠️ لو ضربت نار على حد هتبقى مطلوب للشرطة. والسلاح بيتسحب منك لو اتقبض عليك.'));
    } else if (type === 'cardealer' || type === 'motodealer') {
      const want = type === 'cardealer' ? 'car' : 'moto';
      for (const [vid, v] of Object.entries(S.VEHICLES)) {
        if (v.type !== want) continue;
        let color = S.PALETTES.car[0];
        const sw = el('div', 'swatches');
        S.PALETTES.car.forEach((c, i) => { const b = el('button', 'swatch sm' + (i === 0 ? ' active' : '')); b.type = 'button'; b.style.background = c; b.onclick = () => { color = c; sw.querySelectorAll('.swatch').forEach(x => x.classList.toggle('active', x === b)); }; sw.appendChild(b); });
        grid.appendChild(itemCard(want === 'car' ? '🚗' : '🏍️', v.label, v.price, `سرعة ${Math.round(v.speed * 3.6)} كم/س`, 'اشتري', () => net.send({ t: 'buy', shop: id, item: vid, color }), { extra: sw }));
      }
      body.appendChild(el('div', 'muted', `معاك ${state.me.vehicles.length} من ${S.ECON.MAX_VEHICLES} عربيات. العربية بتستناك قدام المعرض.`));
    } else {
      for (const [fid, f] of Object.entries(S.FOOD)) {
        if (f.shop !== type) continue;
        grid.appendChild(itemCard(f.icon, f.label, f.price, foodSub(f), f.instant ? 'اطلب وكُل' : 'اشتري', () => net.send({ t: 'buy', shop: id, item: fid })));
      }
      if (type === 'cafe' || type === 'restaurant') body.appendChild(el('div', 'muted', 'الأكل هنا بيتاكل على طول 😋'));
    }
    body.prepend(grid);
  });
}

function openInventory(tab) {
  openModal('🎒 حاجاتي', (body, t) => {
    if (t === 'bag') {
      const grid = el('div', 'items');
      const entries = Object.entries(state.me.food).filter(([, n]) => n > 0);
      for (const [fid, n] of entries) {
        const f = S.FOOD[fid];
        grid.appendChild(itemCard(f.icon, `${f.label} ×${n}`, null, foodSub(f), f.thirst && !f.hunger ? 'اشرب' : f.hp ? 'استخدم' : 'كُل', () => net.send({ t: 'eat', item: fid })));
      }
      body.appendChild(entries.length ? grid : el('div', 'muted', 'الشنطة فاضية. اشتري أكل من السوبر ماركت 🛒'));
    } else if (t === 'weapons') {
      const grid = el('div', 'items');
      for (const wid of state.me.weapons) {
        const w = S.WEAPONS[wid], on = state.flags.weapon === wid;
        grid.appendChild(itemCard(w.icon, w.label, null, on ? 'ماسكه دلوقتي' : '', on ? 'شيله' : 'امسكه', () => { net.send({ t: 'equip', weapon: on ? null : wid }); closeModal(); }, { owned: on }));
      }
      body.appendChild(state.me.weapons.length ? grid : el('div', 'muted', 'معاكش سلاح. محل الأسلحة في وسط البلد 🔫'));
    } else if (t === 'cars') {
      if (!state.me.vehicles.length) body.appendChild(el('div', 'muted', 'معاكش عربيات. روح معرض العربيات أو الموتوسيكلات 🚗'));
      for (const v of state.me.vehicles) {
        const spec = S.VEHICLES[v.model];
        const row = el('div', 'row-item');
        const sw = el('span', 'swatch sm'); sw.style.background = v.color;
        row.append(sw, el('span', 'nm', `${spec.type === 'car' ? '🚗' : '🏍️'} ${spec.label}`), el('span', 'muted', `⛽ ${Math.round(v.fuel)}%`));
        const gps = el('button', 'btn', '📍'); gps.type = 'button'; gps.onclick = () => { const o = state.vehicles.get(v.key); if (o) { setGps(o.mesh.position.x, o.mesh.position.z, '🚗 ' + spec.label); closeModal(); } };
        const call = el('button', 'btn primary', '📞 هاتها'); call.type = 'button'; call.onclick = () => { net.send({ t: 'veh_call', uid: v.uid }); closeModal(); };
        row.append(gps, call); body.appendChild(row);
      }
    } else if (t === 'house') {
      const idx = state.me.houseIndex;
      if (idx === null || idx === undefined) { body.appendChild(el('div', 'muted', 'مفيش بيت متاح دلوقتي 😢')); return; }
      body.appendChild(el('div', 'row-item', `🏠 بيتك رقم ${idx + 1} في الحي السكني`));
      const go = el('button', 'btn primary', '📍 وديني لبيتي'); go.type = 'button';
      go.onclick = () => { const h = L.houses[idx]; const p = S.toWorld(h, 0, S.HOUSE_T.D / 2 + 3); setGps(p.x, p.z, '🏠 بيتي'); closeModal(); };
      body.appendChild(go);
      body.appendChild(el('div', 'muted', 'افتح الباب بزرار 🚪 قدام البيت. جوه البيت هتلاقي زرار 🛋️ الأثاث. خلي بالك: الحرامية ممكن يقتحموا بيتك ويسرقوا لحد 1500$!'));
    }
  }, [{ id: 'bag', label: '🎒 الشنطة' }, { id: 'weapons', label: '🔫 الأسلحة' }, { id: 'cars', label: '🚗 عربياتي' }, { id: 'house', label: '🏠 بيتي' }], tab);
}

function openFurniture() {
  openModal('🛋️ أثاث البيت', (body, t) => {
    if (t === 'buy') {
      const grid = el('div', 'items');
      for (const [fid, f] of Object.entries(S.FURNITURE)) grid.appendChild(itemCard(f.icon, f.label, f.price, '', 'اشتري', () => net.send({ t: 'furn_buy', item: fid })));
      body.appendChild(grid);
    } else if (t === 'have') {
      const ent = Object.entries(state.me.furnInv).filter(([, n]) => n > 0);
      if (!ent.length) body.appendChild(el('div', 'muted', 'معندكش أثاث مش متحط. اشتري من تاب "اشتري"'));
      const grid = el('div', 'items');
      for (const [fid, n] of ent) { const f = S.FURNITURE[fid]; grid.appendChild(itemCard(f.icon, `${f.label} ×${n}`, null, '', '📍 حطها', () => { closeModal(); startPlacing(fid); })); }
      body.appendChild(grid);
    } else {
      if (!state.me.furniture.length) body.appendChild(el('div', 'muted', 'مفيش أثاث متحط لسه'));
      for (const f of state.me.furniture) {
        const row = el('div', 'row-item');
        row.append(el('span', 'nm', `${S.FURNITURE[f.item].icon} ${S.FURNITURE[f.item].label}`));
        const rm = el('button', 'btn danger', 'شيلها'); rm.type = 'button'; rm.onclick = () => net.send({ t: 'furn_remove', uid: f.uid });
        row.appendChild(rm); body.appendChild(row);
      }
    }
  }, [{ id: 'buy', label: '🛒 اشتري' }, { id: 'have', label: '📦 عندك' }, { id: 'placed', label: '🏠 في البيت' }]);
}

function showNotePaper(code) {
  openModal('📄 لقيت الورقة!', (body) => {
    const p = el('div', 'paper');
    p.append(el('div', '', 'كود الخزنة'), el('div', 'code', code), el('div', '', 'متنسوش 🤫'));
    body.appendChild(p);
    const b = el('button', 'btn primary', 'تمام، رايح للخزنة 🔐'); b.type = 'button'; b.onclick = closeModal; body.appendChild(b);
  });
}
function openKeypad(shop) {
  let code = '';
  openModal('🔐 الخزنة', (body) => {
    const disp = el('div', 'kp-display', '____');
    const kp = el('div', 'keypad');
    const upd = () => { disp.textContent = (code + '____').slice(0, 4); };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓']) {
      const b = el('button', 'btn' + (k === '✓' ? ' primary' : ''), k); b.type = 'button';
      b.onclick = () => {
        sfx.click();
        if (k === '⌫') code = code.slice(0, -1);
        else if (k === '✓') { if (code.length === 4) net.send({ t: 'rob_safe', shop, code }); code = ''; }
        else if (code.length < 4) code += k;
        upd();
      };
      kp.appendChild(b);
    }
    body.append(disp, kp, el('div', 'muted', 'عندك 3 محاولات بس'));
  });
}
function openArrest(target, name) {
  openModal(`👮 القبض على ${name}`, (body) => {
    let mins = 10;
    const lbl = el('div', 'kp-display', mins + ' دقيقة');
    const r = document.createElement('input'); r.type = 'range'; r.min = S.ECON.JAIL_MIN; r.max = S.ECON.JAIL_MAX; r.value = mins;
    r.oninput = () => { mins = Number(r.value); lbl.textContent = mins + ' دقيقة'; };
    const b = el('button', 'btn primary', '⛓️ اقبض عليه'); b.type = 'button';
    b.onclick = () => { closeModal(); startAction('arrest', target, mins); };
    body.append(el('div', 'menu-title', 'مدة السجن:'), lbl, r, b);
  });
}

// ---------- الخريطة الكبيرة ----------
function openMap() {
  openModal('🗺️ الخريطة', (body, t) => {
    const c = document.createElement('canvas'); c.className = 'big-map'; c.width = 800; c.height = 800;
    body.appendChild(c);
    const cityView = t === 'city';
    const half = cityView ? S.CITY.HALF + 10 : S.WORLD.HALF_SIZE;
    const k = 800 / (half * 2);
    const X = (x) => (x + half) * k;
    const ctx = c.getContext('2d');
    const wh = S.WORLD.HALF_SIZE, img = world.minimapImage;
    ctx.fillStyle = '#0b2a44'; ctx.fillRect(0, 0, 800, 800);
    ctx.drawImage(img, X(-wh), X(-wh), wh * 2 * k, wh * 2 * k);
    ctx.drawImage(city.mapCanvas, X(-city.mapHalf), X(-city.mapHalf), city.mapHalf * 2 * k, city.mapHalf * 2 * k);
    const icon = (x, z, txt, size = 22) => { ctx.font = `${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, X(x), X(z)); };
    for (const s of L.shops) icon(s.x, s.z, s.icon, cityView ? 26 : 16);
    icon(L.police.x, L.police.z, '👮', cityView ? 26 : 16); icon(L.hospital.x, L.hospital.z, '🏥', cityView ? 26 : 16);
    if (state.me.houseIndex !== null && state.me.houseIndex !== undefined) { const h = L.houses[state.me.houseIndex]; icon(h.x, h.z, '🏠', 26); }
    for (const v of state.me.vehicles) { const o = state.vehicles.get(v.key); if (o) icon(o.mesh.position.x, o.mesh.position.z, S.VEHICLES[v.model].type === 'car' ? '🚗' : '🏍️', 20); }
    for (const a of state.alerts.values()) icon(a.x, a.z, '🚨', 28);
    if (state.gps) icon(state.gps.x, state.gps.z, '📍', 28);
    ctx.fillStyle = '#ffd34d';
    for (const p of state.players.values()) { ctx.beginPath(); ctx.arc(X(p.pos.x), X(p.pos.z), 5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1b6fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(X(me.pos.x), X(me.pos.z), 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    c.onclick = (e) => {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * half * 2 - half, z = (e.clientY - r.top) / r.height * half * 2 - half;
      setGps(x, z, '📍 المكان اللي اخترته');
      if (state.me.isAdmin && tpMode) { net.send({ t: 'admin', cmd: 'tpxy', x, z }); tpMode = false; }
      closeModal();
    };
    body.appendChild(el('div', 'muted', 'دوس على أي مكان في الخريطة عشان تحط GPS'));
    if (state.me.isAdmin) { const b = el('button', 'btn', '👑 انتقل للمكان اللي هدوس عليه'); b.type = 'button'; b.onclick = () => { tpMode = true; toast('دوس على المكان', 'xp'); }; body.appendChild(b); }
  }, [{ id: 'city', label: '🏙️ المدينة' }, { id: 'world', label: '🌍 العالم كله' }]);
}
let tpMode = false;

// ---------- لوحة الأدمن ----------
function openAdmin() {
  if (!state.me.isAdmin) return;
  const A = (cmd, extra) => net.send(Object.assign({ t: 'admin', cmd }, extra || {}));
  openModal('👑 لوحة الأدمن', (body, t) => {
    if (t === 'me') {
      const row = el('div', 'chips');
      const mk = (label, fn, cls) => { const b = el('button', 'btn ' + (cls || ''), label); b.type = 'button'; b.onclick = fn; row.appendChild(b); };
      mk(state.flags.invis ? '👁️ اظهر' : '👻 اختفي', () => A('invis'), 'primary');
      mk(state.me.god ? '🛡️ اقفل الخلود' : '🛡️ وضع الخلود', () => A('god'));
      mk('💰 +100,000$', () => A('money', { target: state.myId, amount: 100000 }));
      mk('❤️ عالج نفسي', () => A('heal', { target: state.myId }));
      mk('🔫 مسدس', () => A('giveweapon', { weapon: 'pistol' }));
      mk('💥 رشاش', () => A('giveweapon', { weapon: 'rifle' }));
      mk('🗺️ انتقل بالخريطة', () => { openMap(); tpMode = true; });
      body.appendChild(row);
      const cars = el('div', 'chips');
      for (const [vid, v] of Object.entries(S.VEHICLES)) { const b = el('button', 'chip', `${v.type === 'car' ? '🚗' : '🏍️'} ${v.label}`); b.type = 'button'; b.onclick = () => A('givecar', { model: vid }); cars.appendChild(b); }
      body.append(el('div', 'menu-title', 'هات عربية ببلاش:'), cars);
      const ann = el('div', 'inline'); const inp = document.createElement('input'); inp.placeholder = 'إعلان لكل السيرفر'; inp.maxLength = 200;
      const ab = el('button', 'btn primary', '📢'); ab.type = 'button'; ab.onclick = () => { if (inp.value.trim()) A('announce', { text: inp.value }); inp.value = ''; };
      ann.append(inp, ab); body.append(el('div', 'menu-title', 'إعلان:'), ann);
      const ub = el('div', 'inline'); const uin = document.createElement('input'); uin.placeholder = 'يوزر لفك البان'; uin.dir = 'ltr';
      const ubb = el('button', 'btn', 'فك البان'); ubb.type = 'button'; ubb.onclick = () => { if (uin.value.trim()) A('unban', { name: uin.value.trim() }); };
      ub.append(uin, ubb); body.append(el('div', 'menu-title', 'البان:'), ub);
    } else {
      if (!state.players.size) body.appendChild(el('div', 'muted', 'مفيش لاعيبة تانيين أونلاين'));
      for (const p of state.players.values()) {
        const row = el('div', 'admin-row');
        const st = [p.flags.wanted ? '🚨' : '', p.flags.jailed ? '⛓️' : '', p.flags.down ? '🩸' : ''].join('');
        row.appendChild(el('span', 'nm', `${p.flags.admin ? '👑 ' : ''}${p.character.name} • Lv${p.level} • ${(S.OPTIONS.role.find(r => r.id === p.character.role) || {}).label || ''} ${st}`));
        const mk = (label, fn, cls) => { const b = el('button', 'btn ' + (cls || ''), label); b.type = 'button'; b.onclick = fn; row.appendChild(b); };
        mk('📍 روحله', () => A('tp', { target: p.id }));
        mk('🧲 هاته', () => A('bring', { target: p.id }));
        mk('💰 فلوس', () => { const v = Number(prompt('كام دولار؟ (ممكن بالسالب)', '1000')); if (v) A('money', { target: p.id, amount: v }); });
        mk('❤️ عالج', () => A('heal', { target: p.id }));
        mk('⛓️ سجن', () => { const v = Number(prompt('كام دقيقة؟', '10')); if (v) A('jail', { target: p.id, minutes: v }); });
        mk('🔓 فك', () => A('unjail', { target: p.id }));
        mk('🚨✕', () => A('clearwanted', { target: p.id }));
        mk('👮 شرطي', () => A('setrole', { target: p.id, role: 'police' }));
        mk('🚑 مسعف', () => A('setrole', { target: p.id, role: 'doctor' }));
        mk('👢 طرد', () => { if (confirm('تطرده؟')) A('kick', { target: p.id }); }, 'danger');
        mk('🚫 بان', () => { if (confirm('تبنده؟')) A('ban', { target: p.id }); }, 'danger');
        body.appendChild(row);
      }
    }
  }, [{ id: 'me', label: '⚡ أوامر' }, { id: 'players', label: '👥 اللاعيبة' }]);
}

// ================= الدولاب / محل اللبس =================
const WD_TABS = [{ id: 'top', label: '👕 فوق' }, { id: 'bottom', label: '👖 تحت' }, { id: 'shoes', label: '👟 جزم' }, { id: 'hat', label: '🧢 راس' }, { id: 'glasses', label: '🕶️ نضارة' }, { id: 'extra', label: '🎒 إضافات' }];
function wdMsg(t, ok) { setMsg($('wdMsg'), t, ok); }
function openWardrobe(shopId) {
  if (!me || me.driving || state.me.downUntil > now()) return;
  closeModal();
  state.wardrobe = { shop: shopId, slot: 'top', sel: null, draft: Object.assign({}, S.DEFAULT_CHARACTER, state.account.character) };
  // الشخصية تبص للكاميرا (بعيد عن الحيطة لو جوه المحل)
  // بندوّر على أوسع اتجاه فاضي جوه المحل عشان الكاميرا متبقاش ورا حيطة
  {
    const def = shopId && L.shops.find(x => x.id === shopId);
    const pref = def ? def.theta + Math.PI : me.ry;
    let best = pref, bestScore = -1, bestFree = 0;
    for (let i = 0; i < 24; i++) {
      const a = pref + (i / 24) * Math.PI * 2;
      let free = 0;
      for (let d = 0.5; d <= 4.0; d += 0.25) { if (world.colliders.blocked(me.pos.x + Math.sin(a) * d, me.pos.z + Math.cos(a) * d)) break; free = d; }
      const score = Math.min(free, 3.6) - 0.05 * Math.min(i, 24 - i);
      if (score > bestScore) { bestScore = score; best = a; bestFree = free; }
    }
    me.ry = best;
    state.wardrobe.camDist = Math.max(1.7, Math.min(3.3, bestFree - 0.35));
  }
  document.body.classList.add('wardrobe-open');
  if (me.char.setLabelVisible) me.char.setLabelVisible(false);
  $('wardrobe').classList.remove('hidden');
  $('wdTitle').textContent = shopId ? '👕 محل اللبس' : '🧥 دولابي';
  $('wdBuy').classList.toggle('hidden', !shopId);
  controls.enabled = false;
  cancelPlacing();
  wdMsg(shopId ? 'اختار القطعة وشوفها عليك، وبعدين اشتريها 🛍️' : 'البس من الحاجات اللي عندك. عشان تشتري جديد روح محل اللبس 👕', true);
  renderWardrobe();
}
function closeWardrobe(save) {
  if (!state.wardrobe) return;
  const w = state.wardrobe;
  state.wardrobe = null;
  if (me && me.char.setLabelVisible) me.char.setLabelVisible(true);
  document.body.classList.remove('wardrobe-open');
  $('wardrobe').classList.add('hidden');
  controls.enabled = true;
  if (!save) me.char.setAppearance(state.account.character);
  camTarget.copy(me.pos).y += 1.5;
  controls.yaw = me.ry + Math.PI;
  return w;
}
function renderWardrobe() {
  const w = state.wardrobe;
  if (!w) return;
  $('wdMoney').textContent = fmt(state.me.money);
  const tabs = $('wdTabs'); tabs.innerHTML = '';
  for (const t of WD_TABS) {
    const b = el('button', t.id === w.slot ? 'active' : '', t.label); b.type = 'button';
    b.onclick = () => { w.slot = t.id; w.sel = null; renderWardrobe(); };
    tabs.appendChild(b);
  }
  const slotDef = S.SLOTS.find(x => x.id === w.slot);
  const colorKey = slotDef.color;
  const grid = $('wdGrid'); grid.innerHTML = '';
  const female = w.draft.body === 'female';
  for (const id of S.clothesFor(w.slot)) {
    const c = S.CLOTHES[id];
    if (c.female && !female) continue;
    const owned = owns(id), wearing = w.draft[w.slot] === id, saved = state.account.character[w.slot] === id;
    const card = el('div', 'wd-card' + (w.sel === id ? ' sel' : '') + (wearing ? ' wearing' : ''));
    const img = document.createElement('img'); img.alt = c.label; img.loading = 'lazy';
    img.src = itemPhoto(id) || clothThumb(id, colorKey ? { [colorKey]: w.draft[colorKey] } : {}) || 'icon.svg';
    card.append(img, el('div', 'nm', c.label));
    const row = el('div', 'wd-row');
    if (!owned) {
      row.appendChild(el('span', 'pr', '🪙 ' + c.price));
      const b = el('button', w.shop ? 'b-buy' : 'b-lock', w.shop ? 'شراء' : '🔒'); b.type = 'button';
      b.onclick = (e) => { e.stopPropagation(); if (w.shop) net.send({ t: 'buy', shop: w.shop, item: id }); else wdMsg('القطعة دي في محل اللبس 👕'); };
      row.appendChild(b);
    } else {
      const b = el('button', wearing ? 'b-on' : 'b-wear', wearing ? (saved ? 'لابسه' : 'متجرّب') : 'البس'); b.type = 'button';
      b.onclick = (e) => { e.stopPropagation(); tryOn(id); };
      row.appendChild(b);
    }
    card.appendChild(row);
    card.onclick = () => tryOn(id);
    grid.appendChild(card);
  }
  const cols = $('wdColors'); cols.innerHTML = '';
  if (colorKey) for (const col of S.PALETTES.cloth) {
    const b = el('button', 'swatch sm' + (w.draft[colorKey] === col ? ' active' : '')); b.type = 'button'; b.style.background = col;
    b.onclick = () => { w.draft[colorKey] = col; me.char.setAppearance(w.draft); renderWardrobe(); };
    cols.appendChild(b);
  }
  const locked = S.SLOTS.map(x => w.draft[x.id]).filter(id => !owns(id));
  $('wdBuy').disabled = !locked.length;
  $('wdBuy').textContent = locked.length ? `شراء (${fmt(locked.reduce((n, id) => n + S.CLOTHES[id].price, 0))})` : 'شراء';
}
function tryOn(id) {
  const w = state.wardrobe;
  w.sel = id; w.draft[w.slot] = id;
  if (S.CLOTHES[id].slot === 'top' && (id === 'dress' || id === 'floral') && w.draft.bottom === 'jeans') w.draft.bottom = 'shorts';
  me.char.setAppearance(w.draft);
  state.emote = null;
  renderWardrobe();
}
$('wdBuy').onclick = () => {
  const w = state.wardrobe; if (!w || !w.shop) return;
  const locked = S.SLOTS.map(x => w.draft[x.id]).filter(id => !owns(id));
  for (const id of locked) net.send({ t: 'buy', shop: w.shop, item: id });
};
$('wdApply').onclick = async () => {
  const w = state.wardrobe; if (!w) return;
  if (S.SLOTS.some(x => !owns(w.draft[x.id]))) return wdMsg('فيه حاجة لابسها ولسه مش مشتريها 🔒 اشتريها الأول');
  try {
    const r = await net.request({ t: 'saveCharacter', character: w.draft }, ['character_ok']);
    if (r.t === 'error') return wdMsg(r.msg);
    state.account = r.account;
    closeWardrobe(true);
    me.char.setAppearance(r.account.character);
    updateHud();
    toast('✅ لبسك الجديد اتحفظ', 'xp');
  } catch (e) { wdMsg('مشكلة في الاتصال، جرب تاني'); }
};
$('wdExit').onclick = () => closeWardrobe(false);
// لف الشخصية بالسحب
let wdDrag = null;
canvas.addEventListener('pointerdown', (e) => { if (state.wardrobe) wdDrag = e.clientX; });
window.addEventListener('pointermove', (e) => { if (state.wardrobe && wdDrag !== null) { me.ry += (e.clientX - wdDrag) * 0.012; wdDrag = e.clientX; } });
window.addEventListener('pointerup', () => { wdDrag = null; });

// ================= الأكشن اللي بياخد وقت =================
function startAction(kind, target, minutes) {
  if (state.action) return;
  state.pendingAction = { kind, target, minutes };
  net.send({ t: 'act_start', kind, target, minutes });
}
function showProgress(label, f) { $('progress').classList.remove('hidden'); $('progressLabel').textContent = label; $('progressFill').style.width = (f * 100) + '%'; }
function hideProgress() { $('progress').classList.add('hidden'); }
function updateAction() {
  const a = state.action;
  if (!a) return;
  if (Math.hypot(me.pos.x - a.x, me.pos.z - a.z) > 1.5 || state.me.downUntil > now()) {
    net.send({ t: 'act_cancel' }); state.action = null; hideProgress(); toast('اتلغى ❌', 'err'); return;
  }
  const f = (performance.now() - a.start) / a.ms;
  showProgress(a.label, Math.min(1, f));
  if (f >= 1) { net.send({ t: 'act_finish', kind: a.kind }); state.action = null; setTimeout(hideProgress, 300); }
}

// ================= الأثاث =================
function renderFurniture(idx, list) {
  let o = state.furn.get(idx);
  if (o) { world.scene.remove(o.group); for (const c of o.colls) c.off = true; }
  const h = L.houses[idx];
  const group = new THREE.Group();
  const colls = [];
  for (const f of list || []) {
    const m = buildFurniture(f.item);
    const p = S.toWorld(h, f.x, f.z);
    m.position.set(p.x, S.CITY.TOP + 0.05, p.z);
    m.rotation.y = h.theta + f.ry;
    group.add(m);
    if (f.item !== 'rug') { const sz = FURN_SIZE[f.item] || [0.6, 0.6]; colls.push(world.colliders.circle(p.x, p.z, Math.min(sz[0], sz[1]) * 0.45)); }
  }
  world.scene.add(group);
  state.furn.set(idx, { group, colls, at: Date.now() });
}
function startPlacing(item) {
  cancelPlacing();
  const ghost = buildFurniture(item);
  world.scene.add(ghost);
  state.placing = { item, ghost, ry: 0, lx: 0, lz: 0 };
}
function cancelPlacing() { if (state.placing) { world.scene.remove(state.placing.ghost); state.placing = null; } }
function updatePlacing() {
  const pl = state.placing;
  if (!pl) return;
  const idx = state.me.houseIndex;
  const h = L.houses[idx];
  const tx = me.pos.x + Math.sin(me.ry) * 1.8, tz = me.pos.z + Math.cos(me.ry) * 1.8;
  const l = S.toLocal(h, tx, tz);
  const B = S.HOUSE_T.bounds;
  pl.lx = Math.round(Math.max(-B.x, Math.min(B.x, l.x)) * 10) / 10;
  pl.lz = Math.round(Math.max(-B.z, Math.min(B.z, l.z)) * 10) / 10;
  const w = S.toWorld(h, pl.lx, pl.lz);
  pl.ghost.position.set(w.x, S.CITY.TOP + 0.05 + Math.sin(performance.now() / 200) * 0.03, w.z);
  pl.ghost.rotation.y = h.theta + pl.ry;
}

// ================= التفاعل (الأزرار اللي بتظهر حسب مكانك) =================
let ctxTimer = 0, ctxKey = '';
function updateContext(dt) {
  ctxTimer += dt;
  if (ctxTimer < 0.15) return;
  ctxTimer = 0;
  const acts = [];
  const p = me.pos, t = now();
  const role = state.account.character.role, admin = state.me.isAdmin;
  const armed = !!state.flags.weapon, down = state.me.downUntil > t, jailed = state.me.jailUntil > t;
  if (down) return renderCtx([]);
  if (state.action) acts.push({ label: '✕ إلغاء', cls: 'red', fn: () => { net.send({ t: 'act_cancel' }); state.action = null; hideProgress(); } });
  else if (state.placing) {
    acts.push({ label: '✅ حطها هنا', cls: 'green', fn: () => { const pl = state.placing; net.send({ t: 'furn_place', item: pl.item, x: pl.lx, z: pl.lz, ry: pl.ry }); cancelPlacing(); } });
    acts.push({ label: '⟲ لف', fn: () => { state.placing.ry += Math.PI / 4; } });
    acts.push({ label: '✕ إلغاء', cls: 'red', fn: () => cancelPlacing() });
  } else if (me.driving) {
    acts.push({ label: '🚪 انزل', fn: () => { net.send({ t: 'veh_exit' }); leaveVehicleLocal(); } });
    for (const it of city.interactables) if (it.kind === 'refuel' && Math.hypot(it.x - p.x, it.z - p.z) < it.r) acts.push({ label: '⛽ عبّي بنزين', cls: 'gold', fn: () => net.send({ t: 'refuel' }) });
  } else {
    for (const it of city.interactables) {
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d > it.r) continue;
      if (it.kind === 'shop' && !jailed) {
        const def = L.shops.find(s => s.id === it.shop);
        const robbing = state.shops.get(it.shop) && state.shops.get(it.shop).robbing;
        acts.push({ label: `${def.icon} ${it.type === 'cardealer' || it.type === 'motodealer' ? 'شوف العربيات' : it.type === 'restaurant' || it.type === 'cafe' ? 'المنيو' : 'تسوق'}`, fn: () => openShop(it.shop) });
        if (armed && !robbing && !state.rob) acts.push({ label: '🔫 ابدأ السرقة', cls: 'red', fn: () => net.send({ t: 'rob_start', shop: it.shop }) });
      } else if (it.kind === 'refuel') {
        let near = false;
        for (const v of state.me.vehicles) { const o = state.vehicles.get(v.key); if (o && o.mesh.position.distanceTo(p) < 8) near = true; }
        if (near) acts.push({ label: '⛽ عبّي بنزين', cls: 'gold', fn: () => net.send({ t: 'refuel' }) });
      } else if (it.kind === 'door') {
        const h = state.houses.get(it.house);
        const mine = it.house === state.me.houseIndex;
        if (mine || admin) acts.push({ label: h && h.open ? '🚪 اقفل الباب' : '🚪 افتح الباب', cls: 'green', fn: () => net.send({ t: 'door', house: it.house }) });
        else if (h && h.owner) {
          acts.push({ info: `🏠 بيت ${h.owner}` });
          if (armed && !h.open && !it.inside) acts.push({ label: '🔫 اقتحم البيت', cls: 'red', fn: () => startAction('breakin', it.house) });
        } else acts.push({ info: `🏠 بيت فاضي (رقم ${it.house + 1})` });
      } else if (it.kind === 'housesafe') {
        if (state.brokenHouse === it.house) acts.push({ label: '💰 افتح خزنة البيت', cls: 'gold', fn: () => startAction('housesafe', it.house) });
      }
    }
    if (state.rob) {
      if (!state.rob.code && state.rob.notePos && Math.hypot(state.rob.notePos.x - p.x, state.rob.notePos.z - p.z) < 1.9) acts.push({ label: '📄 اقرأ الورقة', cls: 'gold', fn: () => net.send({ t: 'rob_note', shop: state.rob.shop }) });
      if (Math.hypot(state.rob.safePos.x - p.x, state.rob.safePos.z - p.z) < 1.9) acts.push({ label: '🔐 افتح الخزنة', cls: 'gold', fn: () => openKeypad(state.rob.shop) });
    }
    const inside = city.interiorAt(p.x, p.z);
    if (inside && inside.kind === 'house' && inside.index === state.me.houseIndex) acts.push({ label: '🛋️ الأثاث', fn: () => openFurniture() });
    if (!jailed) {
      let best = null, bd = 4.5;
      for (const [key, o] of state.vehicles) {
        if (o.v.driven) continue;
        const mine = state.me.vehicles.some(v => v.key === key);
        if (!mine && !admin) continue;
        const d = o.mesh.position.distanceTo(p);
        if (d < bd) { bd = d; best = key; }
      }
      if (best) acts.push({ label: '🚗 اركب', cls: 'green', fn: () => net.send({ t: 'veh_enter', key: best }) });
    }
    for (const o of state.players.values()) {
      if (o.pos.distanceTo(p) > 3) continue;
      if (o.flags.down && (role === 'doctor' || admin)) acts.push({ label: `🚑 أنعش ${o.character.name}`, cls: 'green', fn: () => startAction('revive', o.id) });
      if (!o.flags.jailed && ((o.flags.wanted && role === 'police') || admin) && !o.flags.admin) acts.push({ label: `👮 اقبض على ${o.character.name}`, fn: () => openArrest(o.id, o.character.name) });
    }
  }
  renderCtx(acts.slice(0, 4));
}
function renderCtx(acts) {
  const key = acts.map(a => a.label || a.info).join('|');
  if (key === ctxKey) { ctxActs = acts; return; }
  ctxKey = key; ctxActs = acts;
  const box = $('ctxActions'); box.innerHTML = '';
  acts.forEach((a, i) => {
    if (a.info) { box.appendChild(el('div', 'ctx-info', a.info)); return; }
    const b = el('button', 'ctx-btn ' + (a.cls || ''), a.label); b.type = 'button';
    b.onclick = () => { sfx.click(); const cur = ctxActs[i]; if (cur && cur.fn) cur.fn(); ctxKey = ''; };
    box.appendChild(b);
  });
}
let ctxActs = [];

// ================= ضرب النار =================
let firing = false;
const tracers = [];
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpD = new THREE.Vector3();
function tracer(from, to) {
  const g = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#ffe680', transparent: true, opacity: 0.9 }));
  world.scene.add(line);
  tracers.push({ line, t: 0.09 });
}
function updateTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const tr = tracers[i]; tr.t -= dt; tr.line.material.opacity = Math.max(0, tr.t / 0.09);
    if (tr.t <= 0) { world.scene.remove(tr.line); tr.line.geometry.dispose(); tr.line.material.dispose(); tracers.splice(i, 1); }
  }
}
function fire() {
  const w = state.flags.weapon && S.WEAPONS[state.flags.weapon];
  if (!w || !me || me.driving || state.me.downUntil > now() || state.me.jailUntil > now()) return;
  const t = performance.now();
  if (t - me.lastFire < w.rate * 1000) return;
  me.lastFire = t;
  const o = camera.position;
  const d = tmpD.copy(camTarget).sub(o).normalize();
  me.ry = Math.atan2(d.x, d.z);
  const camDist = o.distanceTo(camTarget);
  const maxT = camDist + w.range;
  // أقرب لاعب على خط الضرب
  let hitT = maxT, hitId = 0;
  for (const p of state.players.values()) {
    if (p.flags.down || p.flags.jailed || !p.char.root.visible) continue;
    const a = tmpA.copy(p.pos).setY(p.pos.y + 0.2), b = tmpB.copy(p.pos).setY(p.pos.y + 1.75);
    const tt = rayToSegment(o, d, a, b);
    if (tt && tt.dist < 0.45 && tt.t > camDist * 0.6 && tt.t < hitT) { hitT = tt.t; hitId = p.id; }
  }
  // الحيطان والأرض بتوقف الرصاصة
  for (let s = camDist + 0.6; s < hitT; s += 0.4) {
    const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
    if (y < world.groundHeight(x, z) || world.colliders.blocked(x, z)) { hitT = s; hitId = 0; break; }
  }
  const end = new THREE.Vector3(o.x + d.x * hitT, o.y + d.y * hitT, o.z + d.z * hitT);
  net.send({ t: 'fire', target: hitId, x: end.x, y: end.y, z: end.z });
  me.char.recoil = 1;
  tracer(me.char.muzzlePosition(new THREE.Vector3()), end);
  sfx.shot(0.35, state.flags.weapon === 'rifle');
}
function rayToSegment(o, d, a, b) {
  // أقرب مسافة بين شعاع (o + d t) وقطعة مستقيمة (a..b)
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const A = d.x * d.x + d.y * d.y + d.z * d.z, B = d.x * ux + d.y * uy + d.z * uz, C = ux * ux + uy * uy + uz * uz;
  const D = d.x * wx + d.y * wy + d.z * wz, E = ux * wx + uy * wy + uz * wz;
  const den = A * C - B * B;
  let t = den > 1e-6 ? (B * E - C * D) / den : 0;
  let s = den > 1e-6 ? (A * E - B * D) / den : 0;
  s = Math.max(0, Math.min(1, s));
  t = Math.max(0, (B * s - D) / A);
  const px = o.x + d.x * t - (a.x + ux * s), py = o.y + d.y * t - (a.y + uy * s), pz = o.z + d.z * t - (a.z + uz * s);
  return { t, dist: Math.hypot(px, py, pz) };
}

// ================= حركة اللاعب =================
const camTarget = new THREE.Vector3();
const tmpV = new THREE.Vector3();
let moveTimer = 0, zoneTimer = 0, mapTimer = 0, slowTimer = 0;

function updateWalking(dt) {
  const inp = controls.getInput();
  const p = me.pos;
  const down = state.me.downUntil > now();
  const ground = world.groundHeight(p.x, p.z);
  const swimY = S.WORLD.WATER_LEVEL - 1.05;
  const swimming = ground < swimY + 0.05;
  const moving = inp.mag > 0.08 && !down && !state.action;
  if (moving) {
    const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw), rx = -fz, rz = fx;
    let dx = fx * inp.y + rx * inp.x, dz = fz * inp.y + rz * inp.x;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const speed = (inp.run ? S.WORLD.RUN_SPEED : S.WORLD.WALK_SPEED) * (swimming ? 0.55 : 1) * Math.max(0.35, inp.mag);
    const step = speed * dt;
    const tryMove = (mx, mz) => {
      const nx = p.x + mx * step, nz = p.z + mz * step;
      const nh = world.groundHeight(nx, nz);
      if (!swimming && nh - ground > step * 1.35 + 0.25 && nh > ground) return false;
      p.x = nx; p.z = nz; return true;
    };
    if (!tryMove(dx, dz)) { if (!tryMove(dx, 0)) tryMove(0, dz); }
    world.colliders.resolve(p, 0.32);
    const lim = S.WORLD.HALF_SIZE - 3;
    p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
    if (!state.flags.weapon) {
      const targetRy = Math.atan2(dx, dz);
      let diff = targetRy - me.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      me.ry += diff * Math.min(1, dt * 12);
    } else me.ry = Math.atan2(-Math.sin(controls.yaw), -Math.cos(controls.yaw));
    state.emote = null;
  }
  const g2 = world.groundHeight(p.x, p.z);
  const swim2 = g2 < swimY + 0.05;
  if (swim2) { p.y += (swimY - p.y) * Math.min(1, dt * 6); me.vy = 0; me.grounded = true; }
  else {
    if (inp.jump && me.grounded && !down) { me.vy = 8.2; me.grounded = false; state.emote = null; }
    me.vy -= 24 * dt; p.y += me.vy * dt;
    if (p.y <= g2) { p.y = g2; me.vy = 0; me.grounded = true; }
    else if (me.grounded && me.vy <= 0 && p.y - g2 < 0.45) { p.y = g2; me.vy = 0; }
    else if (p.y - g2 > 0.45) me.grounded = false;
  }
  if (state.emote && state.emoteT > 0) { state.emoteT -= dt; if (state.emoteT <= 0) state.emote = null; }
  let anim = 'idle';
  if (down) anim = 'down';
  else if (swim2) anim = 'swim';
  else if (!me.grounded) anim = 'jump';
  else if (moving) anim = inp.run ? 'run' : 'walk';
  else if (state.emote) anim = state.emote;
  me.anim = anim;
  me.char.root.position.copy(p);
  me.char.root.rotation.y = me.ry;
  me.char.update(dt, anim, moving ? (inp.run ? S.WORLD.RUN_SPEED : S.WORLD.WALK_SPEED) : 0);
}

function seatWorld(x, y, z, ry, type, out, mesh) {
  const s = (mesh && mesh.userData.seat) || SEATS[type];
  const c = Math.cos(ry), sn = Math.sin(ry);
  return out.set(x + s.x * c + s.z * sn, y + s.y, z - s.x * sn + s.z * c);
}

function updateDriving(dt) {
  const d = me.driving, sim = d.sim;
  const inp = controls.getInput();
  let throttle = inp.y;
  if (controls.keys.has('Space') || controls.brakeHeld) throttle = -1;
  sim.update(dt, { throttle, steer: inp.x }, world);
  me.pos.set(sim.x, sim.y, sim.z);
  me.ry = sim.ry;
  poseVehicle(d.mesh, sim.x, sim.y, sim.z, sim.ry, sim.speed, sim.pitch, sim.roll, dt, sim.steer);
  seatWorld(sim.x, sim.y, sim.z, sim.ry, d.type, me.char.root.position, d.mesh);
  me.char.root.visible = !d.mesh.userData.hideDriver;
  me.char.root.rotation.y = sim.ry;
  me.anim = SEATS[d.type].anim;
  me.char.update(dt, me.anim, 0);
  if (Math.abs(sim.speed) > 3 && !controls.looks.size) {
    let diff = (sim.ry + Math.PI) - controls.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    controls.yaw += diff * Math.min(1, dt * 2.5);
  }
  $('vehSpeed').textContent = Math.round(Math.abs(sim.speed) * 3.6);
  $('vehFuel').textContent = `⛽ ${Math.round(sim.fuel)}%`;
}

function updateMe(dt) {
  if (state.wardrobe) {
    me.char.root.position.copy(me.pos); me.char.root.rotation.y = me.ry;
    me.char.update(dt, 'pose', 0); me.anim = 'idle';
    return;
  }
  if (me.driving) updateDriving(dt); else updateWalking(dt);
  if (firing && state.flags.weapon === 'rifle') fire();
  const p = me.pos;
  moveTimer += dt;
  if (moveTimer >= 0.1) {
    moveTimer = 0;
    const key = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${me.ry.toFixed(2)},${me.anim}`;
    if (key !== me.sentKey) { me.sentKey = key; net.send({ t: 'move', x: p.x, y: p.y, z: p.z, ry: me.ry, anim: me.anim }); }
  }
  const t = performance.now();
  if (!me.driving) for (const [id, g] of world.crystals) {
    if (Math.hypot(g.position.x - p.x, g.position.z - p.z) < 2.2 && Math.abs(g.position.y - p.y) < 3) {
      const pt = state.pendingCrystals.get(id);
      if (!pt || t - pt > 2000) { state.pendingCrystals.set(id, t); net.send({ t: 'collect', id }); }
    }
  }
  zoneTimer += dt;
  if (zoneTimer > 0.5) {
    zoneTimer = 0;
    const z = S.zoneAt(p.x, p.z);
    if (z !== state.zone) {
      state.zone = z;
      $('zoneName').textContent = '📍 ' + z;
      const zt = $('zoneToast'); zt.textContent = z; zt.classList.add('show');
      clearTimeout(zt._t); zt._t = setTimeout(() => zt.classList.remove('show'), 2500);
    }
  }
}

function updateOthers(dt) {
  const k = 1 - Math.exp(-dt * 10);
  for (const p of state.players.values()) {
    const bx = p.pos.x, bz = p.pos.z;
    if (p.pos.distanceToSquared(p.target) > 900) p.pos.copy(p.target); else p.pos.lerp(p.target, k);
    const moved = Math.hypot(p.pos.x - bx, p.pos.z - bz);
    p.speed = p.speed * 0.8 + (moved / Math.max(dt, 1e-3)) * 0.2;
    let diff = p.ry - p.curRy; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    p.curRy += diff * Math.min(1, dt * 10);
    const d = me ? p.pos.distanceTo(me.pos) : 0;
    const vis = d < 300;
    p.char.root.visible = vis;
    if (p.vehMesh) p.vehMesh.visible = vis;
    if (!vis) continue;
    if (p.vehMesh) {
      const type = p.vehMesh.userData.type;
      poseVehicle(p.vehMesh, p.pos.x, p.pos.y, p.pos.z, p.curRy, p.speed, 0, 0, dt);
      seatWorld(p.pos.x, p.pos.y, p.pos.z, p.curRy, type, p.char.root.position, p.vehMesh);
      if (p.vehMesh.userData.hideDriver) p.char.root.visible = false;
      p.char.root.rotation.y = p.curRy;
      p.char.update(dt, SEATS[type].anim, 0);
    } else {
      p.char.root.position.copy(p.pos);
      p.char.root.rotation.y = p.curRy;
      p.char.update(dt, p.flags.down ? 'down' : p.anim, p.speed);
    }
    p.char.setLabelVisible(d < 70);
  }
}

let indoors = null;
function updateCamera(dt) {
  if (state.wardrobe) {
    const f = { x: Math.sin(me.ry), z: Math.cos(me.ry) };
    const portrait = window.innerHeight > window.innerWidth;
    const dist = Math.min(portrait ? 4.6 : 3.3, state.wardrobe.camDist || 3.3);
    tmpV.set(me.pos.x + f.x * dist, me.pos.y + 1.2, me.pos.z + f.z * dist);
    camera.position.lerp(tmpV, 1 - Math.exp(-dt * 6));
    const rx = f.z, rz = -f.x; // يمين الكاميرا
    camTarget.set(me.pos.x + (portrait ? 0 : rx * 0.85), me.pos.y + (portrait ? 0.35 : 1.0), me.pos.z + (portrait ? 0 : rz * 0.85));
    camera.lookAt(camTarget);
    if (indoors) { indoors = null; city.setRoofsVisible(true); }
    return;
  }
  const sitting = me.anim === 'sit' || me.anim === 'down';
  const drive = me.driving;
  tmpV.set(me.pos.x, me.pos.y + (drive ? 1.7 : sitting || me.anim === 'swim' ? 1.0 : 1.55), me.pos.z);
  camTarget.lerp(tmpV, 1 - Math.exp(-dt * (drive ? 10 : 14)));
  const inside = drive ? null : city.interiorAt(me.pos.x, me.pos.z);
  if (inside !== indoors) { indoors = inside; city.setRoofsVisible(!inside); }
  let dist = controls.distance, pitch = controls.pitch;
  if (drive) dist = Math.max(dist, drive.type === 'moto' ? 6 : 8.5);
  if (inside) { dist = Math.min(dist, 6); pitch = Math.max(pitch, 0.85); }
  if (state.flags.weapon && !drive) { dist = Math.min(dist, 4.5); }
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  camera.position.set(camTarget.x + Math.sin(controls.yaw) * cp * dist, camTarget.y + sp * dist, camTarget.z + Math.cos(controls.yaw) * cp * dist);
  if (state.flags.weapon && !drive) {
    // الكاميرا على كتف اللاعب عشان التصويب
    const rx = Math.cos(controls.yaw), rz = -Math.sin(controls.yaw);
    camera.position.x -= rx * 0.7; camera.position.z -= rz * 0.7;
  }
  const gh = world.groundHeight(camera.position.x, camera.position.z) + 0.45;
  if (camera.position.y < gh) camera.position.y = gh;
  camera.lookAt(camTarget);
}

// ================= الخريطة الصغيرة =================
const mm = $('minimap'), mctx = mm.getContext('2d');
function drawLayer(img, half, p, range, scale) {
  const N = img.width, ppm = N / (half * 2);
  mctx.drawImage(img, (p.x + half) * ppm - range * ppm * 1.5, (p.z + half) * ppm - range * ppm * 1.5, range * 3 * ppm, range * 3 * ppm,
    -range * 1.5 * scale, -range * 1.5 * scale, range * 3 * scale, range * 3 * scale);
}
function drawMinimap() {
  const W = mm.width, p = me.pos;
  const range = me.driving ? 140 : 80;
  const scale = W / (range * 2);
  mctx.save();
  mctx.clearRect(0, 0, W, W);
  mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#0b2a44'; mctx.fillRect(0, 0, W, W);
  mctx.translate(W / 2, W / 2);
  const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
  mctx.rotate(-Math.PI / 2 - Math.atan2(fz, fx));
  drawLayer(world.minimapImage, S.WORLD.HALF_SIZE, p, range, scale);
  if (Math.max(Math.abs(p.x), Math.abs(p.z)) < S.CITY.HALF + range * 1.6) drawLayer(city.mapCanvas, city.mapHalf, p, range, scale);
  const dot = (x, z, color, r) => { const dx = (x - p.x) * scale, dz = (z - p.z) * scale; if (Math.abs(dx) > W || Math.abs(dz) > W) return; mctx.fillStyle = color; mctx.beginPath(); mctx.arc(dx, dz, r, 0, Math.PI * 2); mctx.fill(); };
  for (const g of world.crystals.values()) dot(g.position.x, g.position.z, '#7ef9ff', 4);
  for (const v of state.me.vehicles) { const o = state.vehicles.get(v.key); if (o && !(me.driving && me.driving.key === v.key)) dot(o.mesh.position.x, o.mesh.position.z, '#36ff9a', 6); }
  if (state.me.houseIndex !== null && state.me.houseIndex !== undefined) { const h = L.houses[state.me.houseIndex]; dot(h.x, h.z, '#ff9f43', 7); }
  for (const a of state.alerts.values()) dot(a.x, a.z, (performance.now() % 600 < 300) ? '#ff2a2a' : '#ffffff', 9);
  if (state.gps) dot(state.gps.x, state.gps.z, '#36ff9a', 8);
  for (const o of state.players.values()) {
    const dx = (o.pos.x - p.x) * scale, dz = (o.pos.z - p.z) * scale;
    mctx.fillStyle = o.flags.admin ? '#ff3b3b' : o.flags.wanted ? '#ff8a3d' : '#ffd34d'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(dx, dz, 6, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
  mctx.rotate(Math.atan2(Math.cos(me.ry), Math.sin(me.ry)));
  mctx.fillStyle = '#ffffff'; mctx.strokeStyle = '#1b6fff'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(13, 0); mctx.lineTo(-8, 8); mctx.lineTo(-4, 0); mctx.lineTo(-8, -8); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.strokeStyle = 'rgba(255,255,255,0.35)'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); mctx.stroke();
}

// طلب أثاث البيوت القريبة
function requestNearbyHouses() {
  let sent = 0;
  for (const h of L.houses) {
    if (Math.abs(h.x - me.pos.x) > 45 || Math.abs(h.z - me.pos.z) > 45) continue;
    const info = state.houses.get(h.index);
    if (!info || !info.owner) continue;
    const f = state.furn.get(h.index), last = state.furnReq.get(h.index) || 0;
    if ((!f || Date.now() - f.at > 120000) && Date.now() - last > 15000) {
      state.furnReq.set(h.index, Date.now());
      net.send({ t: 'house_info', house: h.index });
      if (++sent >= 2) break;
    }
  }
}

function dayCycle() { return (((now() - state.worldStart) / S.WORLD.DAY_LENGTH_MS) + 0.1) % 1; }
function clockText(cycle) {
  const hours = (cycle * 24 + 6) % 24;
  const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
  return `${world.night > 0.5 ? '🌙' : '☀️'} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ================= اللوب الرئيسي =================
let last = performance.now(), fpsAcc = 0, fpsN = 0, lowFpsWarned = false;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!world) return;
  const cycle = dayCycle();
  if (state.mode === 'creator') {
    if (preview) { if (previewDrag === null) previewYaw += dt * 0.3; preview.root.rotation.y = previewYaw; preview.update(dt, 'idle', 0); }
    renderer.render(studio, studioCam);
    return;
  }
  if (state.mode === 'world' && me) {
    updateMe(dt);
    updateOthers(dt);
    updateCamera(dt);
    updateAction();
    updatePlacing();
    updateContext(dt);
    updateTracers(dt);
    updateGps();
    world.update(dt, cycle, me.pos, camera);
    city.update(dt, world.night, me.pos);
    gfx.update(dt, world.night);
    if (beacon && beacon.visible) beacon.material.opacity = 0.18 + Math.sin(t / 300) * 0.08;
    mapTimer += dt;
    if (mapTimer > 0.1) { mapTimer = 0; drawMinimap(); }
    slowTimer += dt;
    if (slowTimer > 1) {
      slowTimer = 0;
      $('timeBadge').textContent = clockText(cycle);
      updateBadges(); renderAlerts(); requestNearbyHouses();
    }
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 6) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (fps < 24 && state.quality !== 'low' && !lowFpsWarned) { lowFpsWarned = true; toast('اللعبة تقيلة على جهازك؟ غيّر الجودة من ⚙️', 'err'); }
    }
  } else {
    const a = t * 0.00004;
    camera.position.set(Math.cos(a) * 90, 40 + Math.sin(a * 3) * 8, Math.sin(a) * 90);
    camTarget.set(0, 8, 0);
    camera.lookAt(camTarget);
    world.update(dt, cycle, camTarget, camera);
    city.update(dt, world.night, camTarget);
    gfx.update(dt, world.night);
  }
  gfx.render();
}

window.addEventListener('resize', () => {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  if (gfx) gfx.resize(W, H);
  layoutStudio();
});

boot().catch((e) => { console.error(e); setLoading('حصلت مشكلة: ' + e.message, true); });

// للاختبار
window.__game = { state, net, get world() { return world; }, get city() { return city; }, get me() { return me; }, fire, openShop };
