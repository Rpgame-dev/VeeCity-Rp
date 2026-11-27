// الملف الرئيسي: بيربط العالم والشخصيات والتحكم والسيرفر والواجهة
import * as THREE from 'three';
import { World, QUALITY } from './world.js';
import { Character } from './character.js';
import { Controls } from './controls.js';
import { Net } from './net.js';

const S = window.SHARED;
const $ = (id) => document.getElementById(id);
const LS = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } },
};
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (!isTouch) document.body.classList.add('desktop');

const state = {
  mode: 'loading',
  account: null,
  token: LS.get('dunya_token'),
  quality: LS.get('dunya_quality') || 'high',
  inWorld: false,
  myId: 0,
  players: new Map(),
  serverOffset: 0,
  worldStart: Date.now() - S.WORLD.DAY_LENGTH_MS * 0.1,
  chatChannel: 'local',
  chatFilter: 'all',
  emote: null, emoteT: 0,
  pendingCrystals: new Map(),
  kicked: false,
  reconnecting: false,
  zone: '',
};

// ================= الريندرر =================
const Q = QUALITY[state.quality] || QUALITY.high;
const canvas = $('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.antialias, powerPreference: 'high-performance' });
} catch (e) {
  $('loadingText').textContent = 'جهازك مش بيدعم WebGL 😢';
  throw e;
}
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
let world = null;

// ================= استوديو إنشاء الشخصية =================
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
let preview = null;
let previewYaw = 0.4, previewDrag = null;
const draft = Object.assign({}, S.DEFAULT_CHARACTER);

function layoutStudio() {
  const W = window.innerWidth, H = window.innerHeight;
  studioCam.aspect = W / H;
  if (W >= H) {
    studioCam.position.set(0, 1.05, 4.6);
    studioCam.setViewOffset(W, H, W * 0.22, 0, W, H);
  } else {
    studioCam.position.set(0, 1.0, 8.2);
    studioCam.setViewOffset(W, H, 0, H * 0.27, W, H);
  }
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
function setMsg(el, text, ok) { el.textContent = text || ''; el.className = 'msg ' + (ok ? 'ok' : 'err'); }
function toast(text, cls) {
  const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = text;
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
  setLoading('بيبني العالم...');
  await new Promise(r => setTimeout(r, 50));
  world = new World(renderer, state.quality);
  layoutStudio();
  requestAnimationFrame(loop);
  await connectAndAuth();
}

async function connectAndAuth() {
  setLoading('بيتصل بالسيرفر...');
  try {
    await net.connect();
  } catch (e) {
    setLoading('مش قادر يتصل بالسيرفر. اتأكد من النت وحاول تاني.', true);
    showScreen('loading');
    return;
  }
  if (state.token) {
    try {
      const r = await net.request({ t: 'resume', token: state.token }, ['auth_ok']);
      if (r.t === 'auth_ok') return onAuth(r);
    } catch (e) { /* */ }
    state.token = null; LS.del('dunya_token');
  }
  showScreen('auth');
}
$('retryBtn').onclick = () => connectAndAuth();

function onAuth(r) {
  state.token = r.token;
  LS.set('dunya_token', r.token);
  state.account = r.account;
  if (!r.account.character) openCreator(true);
  else joinWorld();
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
  } catch (e) {
    setMsg($('authMsg'), 'مشكلة في الاتصال، جرب تاني');
    return null;
  } finally { btn.disabled = false; }
}

$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const r = await submitAuth(f, { t: 'login', username: f.username.value.trim(), password: f.password.value }, ['auth_ok']);
  if (r) { f.password.value = ''; setMsg($('authMsg'), ''); onAuth(r); }
};
$('registerForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.password.value !== f.password2.value) return setMsg($('authMsg'), 'الباسوردين مش زي بعض');
  if (!/^\d{6}$/.test(f.recovery.value)) return setMsg($('authMsg'), 'كود الاسترجاع لازم يكون 6 أرقام');
  const r = await submitAuth(f, { t: 'register', username: f.username.value.trim(), password: f.password.value, recovery: f.recovery.value }, ['auth_ok']);
  if (r) {
    f.reset(); setMsg($('authMsg'), '');
    toast('تم إنشاء الحساب! متنساش كود الاسترجاع 🔐', 'xp');
    onAuth(r);
  }
};
$('forgotForm').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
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

// ================= إنشاء الشخصية =================
let creatorFirstTime = true;
function buildCreatorUI() {
  const box = $('creatorOptions');
  const sec = (title) => { const d = document.createElement('div'); const t = document.createElement('div'); t.className = 'opt-title'; t.textContent = title; d.appendChild(t); box.appendChild(d); return d; };
  const chips = (parent, key) => {
    const c = document.createElement('div'); c.className = 'chips'; c.dataset.key = key;
    for (const o of S.OPTIONS[key]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = o.label; b.dataset.val = o.id;
      b.onclick = () => { draft[key] = o.id; syncCreator(); };
      c.appendChild(b);
    }
    parent.appendChild(c);
  };
  const swatches = (parent, key, palette) => {
    const c = document.createElement('div'); c.className = 'swatches'; c.dataset.key = key;
    for (const col of S.PALETTES[palette]) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch'; b.style.background = col; b.dataset.val = col; b.title = col;
      b.onclick = () => { draft[key] = col; syncCreator(); };
      c.appendChild(b);
    }
    parent.appendChild(c);
  };
  chips(sec('النوع'), 'body');
  chips(sec('الدور في الرول بلاي'), 'role');
  swatches(sec('لون البشرة'), 'skin', 'skin');
  const h = sec('الشعر'); chips(h, 'hair'); swatches(h, 'hairColor', 'hair');
  const t = sec('اللبس الفوقاني'); chips(t, 'top'); swatches(t, 'topColor', 'cloth');
  const bt = sec('اللبس التحتاني'); chips(bt, 'bottom'); swatches(bt, 'bottomColor', 'cloth');
  swatches(sec('لون الجزمة'), 'shoesColor', 'cloth');
  chips(sec('إكسسوار'), 'accessory');
  $('charName').addEventListener('input', () => { draft.name = $('charName').value; });
}
function syncCreator() {
  document.querySelectorAll('#creatorOptions [data-key]').forEach(c => {
    const key = c.dataset.key;
    c.querySelectorAll('[data-val]').forEach(b => b.classList.toggle('active', String(draft[key]).toLowerCase() === b.dataset.val.toLowerCase()));
  });
  if (preview) preview.setAppearance(draft);
}
function openCreator(firstTime) {
  creatorFirstTime = firstTime;
  const cur = state.account && state.account.character;
  Object.assign(draft, S.DEFAULT_CHARACTER, cur || {});
  if (!cur) randomizeDraft(true);
  $('charName').value = draft.name || '';
  $('saveChar').textContent = firstTime ? 'يلا ندخل العالم 🌍' : 'حفظ التعديلات ✅';
  $('cancelChar').classList.toggle('hidden', firstTime);
  setMsg($('charMsg'), '');
  if (!preview) { preview = new Character(draft, { label: false }); studio.add(preview.root); }
  syncCreator();
  showScreen('creator');
  layoutStudio();
}
function randomizeDraft(keepName) {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (const k of ['body', 'hair', 'top', 'bottom', 'accessory', 'role']) draft[k] = pick(S.OPTIONS[k]).id;
  draft.skin = pick(S.PALETTES.skin); draft.hairColor = pick(S.PALETTES.hair);
  draft.topColor = pick(S.PALETTES.cloth); draft.bottomColor = pick(S.PALETTES.cloth); draft.shoesColor = pick(S.PALETTES.cloth);
  if (draft.body === 'male' && (draft.top === 'dress' || draft.bottom === 'skirt')) { draft.top = 'hoodie'; draft.bottom = 'jeans'; }
  if (!keepName) draft.name = $('charName').value;
}
$('randomChar').onclick = () => { randomizeDraft(); syncCreator(); };
$('cancelChar').onclick = () => { if (state.inWorld) showScreen('hud'); };
$('saveChar').onclick = async () => {
  draft.name = $('charName').value.trim();
  if (draft.name.length < 2) return setMsg($('charMsg'), 'اكتب اسم للشخصية (حرفين على الأقل)');
  $('saveChar').disabled = true;
  try {
    const r = await net.request({ t: 'saveCharacter', character: draft }, ['character_ok']);
    if (r.t === 'error') return setMsg($('charMsg'), r.msg);
    state.account = r.account;
    if (state.inWorld && me) {
      me.char.setAppearance(r.account.character);
      updateHud();
      showScreen('hud');
    } else joinWorld();
  } catch (e) {
    setMsg($('charMsg'), 'مشكلة في الاتصال، جرب تاني');
  } finally { $('saveChar').disabled = false; }
};
canvas.addEventListener('pointerdown', (e) => { if (state.mode === 'creator') previewDrag = e.clientX; });
window.addEventListener('pointermove', (e) => { if (previewDrag !== null && state.mode === 'creator') { previewYaw += (e.clientX - previewDrag) * 0.01; previewDrag = e.clientX; } });
window.addEventListener('pointerup', () => { previewDrag = null; });

// ================= دخول العالم =================
let me = null;
function joinWorld() {
  setLoading('بيدخل العالم...');
  showScreen('loading');
  net.send({ t: 'join' });
}

net.on('welcome', (m) => {
  state.serverOffset = m.serverNow - Date.now();
  state.worldStart = m.worldStart;
  state.myId = m.you.id;
  state.inWorld = true;
  // تنضيف القديم
  for (const p of state.players.values()) p.char.dispose();
  state.players.clear();
  world.clearCrystals();
  if (me) me.char.dispose();

  const char = new Character(m.you.character, { isSelf: true });
  char.setLevel(m.you.level);
  world.scene.add(char.root);
  me = { char, pos: new THREE.Vector3(m.you.x, m.you.y, m.you.z), vy: 0, ry: m.you.ry, grounded: true, anim: 'idle', lastSent: 0, sentKey: '' };
  char.root.position.copy(me.pos);
  camTarget.copy(me.pos).y += 1.5;
  controls.yaw = me.ry + Math.PI;

  for (const p of m.players) addPlayer(p);
  for (const c of m.crystals) world.addCrystal(c);
  $('chatLog').innerHTML = '';
  for (const c of m.history) addChat(c, true);
  $('onlineCount').textContent = m.online;
  updateHud();
  showScreen('hud');
  overlay(null);
  state.reconnecting = false;
  state.zone = '';
  keepAwake();
});

// الشاشة متطفيش أثناء اللعب (لو الجهاز بيدعم)
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.inWorld) keepAwake(); });

function addPlayer(p) {
  if (p.id === state.myId || state.players.has(p.id)) return;
  const char = new Character(p.character);
  char.setLevel(p.level);
  char.root.position.set(p.x, p.y, p.z);
  char.root.rotation.y = p.ry;
  world.scene.add(char.root);
  state.players.set(p.id, { id: p.id, char, target: new THREE.Vector3(p.x, p.y, p.z), ry: p.ry, anim: p.anim, level: p.level, character: p.character, speed: 0 });
}

net.on('player_join', (m) => { addPlayer(m.p); $('onlineCount').textContent = m.online; });
net.on('player_leave', (m) => {
  const p = state.players.get(m.id);
  if (p) { p.char.dispose(); state.players.delete(m.id); }
  $('onlineCount').textContent = m.online;
});
net.on('player_update', (m) => {
  const p = state.players.get(m.id);
  if (p) { p.character = m.character; p.char.setAppearance(m.character); }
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
net.on('correct', (m) => { if (me) { me.pos.set(m.x, m.y, m.z); me.vy = 0; } });
net.on('crystal_spawn', (m) => world.addCrystal(m.c));
net.on('crystal_taken', (m) => { world.removeCrystal(m.id); state.pendingCrystals.delete(m.id); });
net.on('xp', (m) => {
  if (!state.account) return;
  Object.assign(state.account, { xp: m.xp, level: m.level, xpInLevel: m.xpInLevel, xpNeeded: m.xpNeeded });
  const reasons = { crystal: '💎 كريستالة', explore: '🧭 استكشاف', chat: '💬 دردشة', time: '⏱️ وقت لعب' };
  toast(`+${m.gained} XP  ${reasons[m.reason] || ''}`, 'xp');
  updateHud();
});
net.on('player_level', (m) => {
  if (m.id === state.myId) {
    if (me) me.char.setLevel(m.level);
    const el = $('levelUp');
    el.innerHTML = '';
    const big = document.createElement('div'); big.className = 'big'; big.textContent = `ليفل ${m.level}!`;
    const sub = document.createElement('div'); sub.textContent = '🎉 مبروك! طلعت ليفل جديد';
    el.append(big, sub);
    el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    setTimeout(() => el.classList.add('hidden'), 3000);
  } else {
    const p = state.players.get(m.id);
    if (p) { p.level = m.level; p.char.setLevel(m.level); }
  }
});
net.on('chat', (m) => addChat(m));
net.on('error', (m) => { if (state.mode === 'world') toast(m.msg, 'err'); });
net.on('kicked', (m) => {
  state.kicked = true;
  overlay(m.msg || 'اتطردت من السيرفر', false, true);
});
net.on('logged_out', () => {});
net.on('_close', () => {
  if (state.kicked) return;
  if (state.inWorld) {
    overlay('انقطع الاتصال... بنحاول نرجع', true, false);
    if (!state.reconnecting) { state.reconnecting = true; setTimeout(reconnect, 1500); }
  } else if (state.mode === 'auth' || state.mode === 'creator') {
    setTimeout(() => net.connect().catch(() => {}), 2000);
  }
});
$('overlayBtn').onclick = () => location.reload();

async function reconnect() {
  try {
    await net.connect();
    const r = await net.request({ t: 'resume', token: state.token }, ['auth_ok']);
    if (r.t !== 'auth_ok') { overlay('الجلسة انتهت، سجل دخول تاني', false, true); LS.del('dunya_token'); return; }
    state.account = r.account;
    net.send({ t: 'join' });
  } catch (e) {
    setTimeout(reconnect, 3000);
  }
}

// ================= الشات =================
function addChat(m, silent) {
  const log = $('chatLog');
  const d = document.createElement('div');
  d.className = 'cm ' + (m.kind || 'say') + (m.id === state.myId ? ' me' : '');
  d.dataset.ch = m.channel;
  if (m.kind === 'system') {
    d.textContent = '★ ' + m.text;
  } else {
    const ch = document.createElement('span'); ch.className = 'ch ' + m.channel; ch.textContent = m.channel === 'global' ? 'عام' : 'قريب';
    const lv = document.createElement('span'); lv.className = 'lvl'; lv.textContent = ` Lv${m.level} `;
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = m.name;
    d.append(ch, nm, lv);
    d.append(document.createTextNode(m.kind === 'action' ? ` * ${m.text} *` : `: ${m.text}`));
    if (!silent) {
      const who = m.id === state.myId ? me : state.players.get(m.id);
      if (who) who.char.say(m.text, m.kind);
    }
  }
  if (state.chatFilter !== 'all' && m.channel !== state.chatFilter && m.kind !== 'system') d.style.display = 'none';
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  log.appendChild(d);
  while (log.children.length > 80) log.firstChild.remove();
  if (atBottom || m.id === state.myId) log.scrollTop = log.scrollHeight;
}
document.querySelectorAll('#chatTabs button').forEach(b => b.onclick = () => {
  state.chatFilter = b.dataset.ch;
  document.querySelectorAll('#chatTabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('#chatLog .cm').forEach(d => { d.style.display = (state.chatFilter === 'all' || d.dataset.ch === state.chatFilter || d.classList.contains('system')) ? '' : 'none'; });
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
});
function openChat() {
  $('chatInputBar').classList.remove('hidden');
  $('chatInput').focus();
}
function closeChat() { $('chatInputBar').classList.add('hidden'); $('chatInput').blur(); }
function sendChat() {
  const text = $('chatInput').value.trim();
  if (text) net.send({ t: 'chat', text, channel: state.chatChannel });
  $('chatInput').value = '';
  closeChat();
}
$('btnChat').onclick = openChat;
$('chatClose').onclick = closeChat;
$('chatSend').onclick = sendChat;
$('chatChannel').onclick = () => {
  state.chatChannel = state.chatChannel === 'local' ? 'global' : 'local';
  $('chatChannel').textContent = state.chatChannel === 'local' ? '📍 قريب' : '🌍 عام';
  $('chatInput').focus();
};
$('chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
  if (e.key === 'Escape') closeChat();
  e.stopPropagation();
});
window.addEventListener('keydown', (e) => {
  if (state.mode !== 'world' || e.target.tagName === 'INPUT') return;
  if (e.key === 'Enter') { e.preventDefault(); openChat(); }
  const n = Number(e.key);
  if (n >= 1 && n <= S.EMOTES.length) doEmote(S.EMOTES[n - 1].id);
});

// ================= الإيموت والأزرار =================
const EMOTE_TIME = { wave: 2.6, clap: 3, cheer: 2.6, think: 4 };
function doEmote(id) {
  if (!me) return;
  state.emote = id;
  state.emoteT = EMOTE_TIME[id] || 0;
  net.send({ t: 'emote', name: id });
  $('emoteWheel').classList.add('hidden');
}
{
  const w = $('emoteWheel');
  for (const em of S.EMOTES) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = em.label;
    b.onclick = () => doEmote(em.id);
    w.appendChild(b);
  }
}
$('btnEmote').onclick = () => $('emoteWheel').classList.toggle('hidden');
$('btnJump').addEventListener('pointerdown', (e) => { e.preventDefault(); controls.jumpPressed = true; });
$('btnRun').onclick = () => { controls.runToggle = !controls.runToggle; $('btnRun').classList.toggle('on', controls.runToggle); };

// ================= القايمة =================
document.querySelectorAll('.close-modal').forEach(b => b.onclick = () => b.closest('.modal').classList.add('hidden'));
document.querySelectorAll('.modal').forEach(m => m.addEventListener('pointerdown', (e) => { if (e.target === m) m.classList.add('hidden'); }));
$('btnMenu').onclick = () => $('menuModal').classList.remove('hidden');
{
  const qb = $('qualityBtns');
  for (const k of ['high', 'medium', 'low']) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (k === state.quality ? ' active' : ''); b.textContent = QUALITY[k].label;
    b.onclick = () => { if (k === state.quality) return; LS.set('dunya_quality', k); location.reload(); };
    qb.appendChild(b);
  }
  $('sensRange').value = controls.lookSensitivity * 1000;
  $('sensRange').oninput = () => { controls.lookSensitivity = Number($('sensRange').value) / 1000; LS.set('dunya_sens', $('sensRange').value); };
}
$('btnEditChar').onclick = () => { $('menuModal').classList.add('hidden'); openCreator(false); };
$('btnFullscreen').onclick = () => {
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (el.requestFullscreen) el.requestFullscreen().then(() => { try { screen.orientation.lock('landscape'); } catch (e) { /* */ } }).catch(() => {});
};
$('btnLogout').onclick = () => {
  state.kicked = true;
  net.send({ t: 'logout' });
  LS.del('dunya_token');
  setTimeout(() => location.reload(), 300);
};
$('btnPlayers').onclick = () => {
  const list = $('playersList'); list.innerHTML = '';
  const rows = [{ name: state.account.character.name + ' (انت)', level: state.account.level, role: state.account.character.role, d: 0 }];
  for (const p of state.players.values()) rows.push({ name: p.character.name, level: p.level, role: p.character.role, d: me ? Math.round(p.char.root.position.distanceTo(me.pos)) : 0 });
  for (const r of rows) {
    const row = document.createElement('div'); row.className = 'pl-row';
    const lv = document.createElement('span'); lv.className = 'lv'; lv.textContent = 'Lv ' + r.level;
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = r.name;
    const rl = document.createElement('span'); rl.className = 'muted'; rl.textContent = (S.OPTIONS.role.find(x => x.id === r.role) || {}).label || '';
    const d = document.createElement('span'); d.className = 'd'; d.textContent = r.d ? r.d + 'm' : '';
    row.append(lv, nm, rl, d); list.appendChild(row);
  }
  $('playersModal').classList.remove('hidden');
};

function updateHud() {
  const a = state.account;
  if (!a || !a.character) return;
  $('hudName').textContent = a.character.name;
  $('hudLevel').textContent = 'Lv ' + a.level;
  $('hudRole').textContent = '🎭 ' + ((S.OPTIONS.role.find(r => r.id === a.character.role) || {}).label || '');
  $('xpFill').style.width = Math.min(100, a.xpInLevel / a.xpNeeded * 100) + '%';
  $('xpText').textContent = `${a.xpInLevel} / ${a.xpNeeded} XP`;
}

// ================= حركة اللاعب =================
const camTarget = new THREE.Vector3();
const tmpV = new THREE.Vector3();
let moveTimer = 0, zoneTimer = 0, mapTimer = 0;

function updateMe(dt) {
  const inp = controls.getInput();
  const p = me.pos;
  const ground = world.groundHeight(p.x, p.z);
  const swimY = S.WORLD.WATER_LEVEL - 1.05;
  const swimming = ground < swimY + 0.05;
  let moving = inp.mag > 0.08;

  if (moving) {
    const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
    const rx = -fz, rz = fx;
    let dx = fx * inp.y + rx * inp.x, dz = fz * inp.y + rz * inp.x;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const speed = (inp.run ? S.WORLD.RUN_SPEED : S.WORLD.WALK_SPEED) * (swimming ? 0.55 : 1) * Math.max(0.35, inp.mag);
    const step = speed * dt;
    const tryMove = (mx, mz) => {
      const nx = p.x + mx * step, nz = p.z + mz * step;
      const nh = world.groundHeight(nx, nz);
      if (!swimming && nh - ground > step * 1.35 + 0.02 && nh > ground) return false; // منحدر صعب
      p.x = nx; p.z = nz; return true;
    };
    if (!tryMove(dx, dz)) { if (!tryMove(dx, 0)) tryMove(0, dz); }
    world.colliders.resolve(p, 0.32);
    const lim = S.WORLD.HALF_SIZE - 3;
    p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
    const targetRy = Math.atan2(dx, dz);
    let diff = targetRy - me.ry; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    me.ry += diff * Math.min(1, dt * 12);
    state.emote = null;
  }

  const g2 = world.groundHeight(p.x, p.z);
  const swim2 = g2 < swimY + 0.05;
  if (swim2) {
    p.y += (swimY - p.y) * Math.min(1, dt * 6);
    me.vy = 0; me.grounded = true;
  } else {
    if (inp.jump && me.grounded) { me.vy = 8.2; me.grounded = false; state.emote = null; }
    me.vy -= 24 * dt;
    p.y += me.vy * dt;
    if (p.y <= g2) { p.y = g2; me.vy = 0; me.grounded = true; }
    else if (me.grounded && me.vy <= 0 && p.y - g2 < 0.45) { p.y = g2; me.vy = 0; }
    else if (p.y - g2 > 0.45) me.grounded = false;
  }

  if (state.emote && state.emoteT > 0) { state.emoteT -= dt; if (state.emoteT <= 0) state.emote = null; }
  let anim = 'idle';
  if (swim2) anim = 'swim';
  else if (!me.grounded) anim = 'jump';
  else if (moving) anim = inp.run ? 'run' : 'walk';
  else if (state.emote) anim = state.emote;
  me.anim = anim;

  me.char.root.position.copy(p);
  me.char.root.rotation.y = me.ry;
  me.char.update(dt, anim, moving ? (inp.run ? S.WORLD.RUN_SPEED : S.WORLD.WALK_SPEED) : 0);

  // إرسال الحركة للسيرفر 10 مرات في الثانية
  moveTimer += dt;
  if (moveTimer >= 0.1) {
    moveTimer = 0;
    const key = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${me.ry.toFixed(2)},${anim}`;
    if (key !== me.sentKey) { me.sentKey = key; net.send({ t: 'move', x: p.x, y: p.y, z: p.z, ry: me.ry, anim }); }
  }

  // جمع الكريستالات
  const now = performance.now();
  for (const [id, g] of world.crystals) {
    if (Math.hypot(g.position.x - p.x, g.position.z - p.z) < 2.2 && Math.abs(g.position.y - p.y) < 3) {
      const t = state.pendingCrystals.get(id);
      if (!t || now - t > 2000) { state.pendingCrystals.set(id, now); net.send({ t: 'collect', id }); }
    }
  }

  // اسم المنطقة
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
    const root = p.char.root;
    const before = tmpV.copy(root.position);
    const bx = before.x, bz = before.z;
    if (root.position.distanceToSquared(p.target) > 400) root.position.copy(p.target); // بعيد أوي: نقله على طول
    else root.position.lerp(p.target, k);
    const moved = Math.hypot(root.position.x - bx, root.position.z - bz);
    p.speed = p.speed * 0.8 + (moved / Math.max(dt, 1e-3)) * 0.2;
    let diff = p.ry - root.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    root.rotation.y += diff * Math.min(1, dt * 10);
    const d = me ? root.position.distanceTo(me.pos) : 0;
    root.visible = d < 230;
    if (root.visible) {
      p.char.setLabelVisible(d < 70);
      p.char.update(dt, p.anim, p.speed);
    }
  }
}

function updateCamera(dt) {
  const sitting = me.anim === 'sit';
  tmpV.set(me.pos.x, me.pos.y + (sitting ? 1.0 : me.anim === 'swim' ? 1.0 : 1.55), me.pos.z);
  camTarget.lerp(tmpV, 1 - Math.exp(-dt * 14));
  const cp = Math.cos(controls.pitch), sp = Math.sin(controls.pitch);
  let dist = controls.distance;
  camera.position.set(camTarget.x + Math.sin(controls.yaw) * cp * dist, camTarget.y + sp * dist, camTarget.z + Math.cos(controls.yaw) * cp * dist);
  // الكاميرا متدخلش جوه الأرض
  const gh = world.groundHeight(camera.position.x, camera.position.z) + 0.45;
  if (camera.position.y < gh) camera.position.y = gh;
  camera.lookAt(camTarget);
}

// ================= الخريطة الصغيرة =================
const mm = $('minimap'), mctx = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, H2 = S.WORLD.HALF_SIZE, img = world.minimapImage, N = img.width;
  const range = 70; // متر من كل ناحية
  const scale = W / (range * 2);
  const p = me.pos;
  mctx.save();
  mctx.clearRect(0, 0, W, W);
  mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#0b2a44'; mctx.fillRect(0, 0, W, W);
  mctx.translate(W / 2, W / 2);
  const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
  mctx.rotate(-Math.PI / 2 - Math.atan2(fz, fx));
  const pxPerM = N / (H2 * 2);
  mctx.drawImage(img, (p.x + H2) * pxPerM - range * pxPerM * 1.5, (p.z + H2) * pxPerM - range * pxPerM * 1.5, range * 3 * pxPerM, range * 3 * pxPerM,
    -range * 1.5 * scale, -range * 1.5 * scale, range * 3 * scale, range * 3 * scale);
  // كريستالات
  mctx.fillStyle = '#7ef9ff';
  for (const g of world.crystals.values()) {
    const dx = (g.position.x - p.x) * scale, dz = (g.position.z - p.z) * scale;
    if (Math.abs(dx) < W && Math.abs(dz) < W) { mctx.beginPath(); mctx.arc(dx, dz, 3.5, 0, Math.PI * 2); mctx.fill(); }
  }
  // لاعيبة
  for (const o of state.players.values()) {
    const dx = (o.char.root.position.x - p.x) * scale, dz = (o.char.root.position.z - p.z) * scale;
    mctx.fillStyle = '#ffd34d'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(dx, dz, 6, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
  }
  // أنا
  mctx.rotate(Math.atan2(Math.cos(me.ry), Math.sin(me.ry)));
  mctx.fillStyle = '#ffffff'; mctx.strokeStyle = '#1b6fff'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(13, 0); mctx.lineTo(-8, 8); mctx.lineTo(-4, 0); mctx.lineTo(-8, -8); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.strokeStyle = 'rgba(255,255,255,0.35)'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.arc(W / 2, W / 2, W / 2 - 2, 0, Math.PI * 2); mctx.stroke();
}

function dayCycle() {
  const now = Date.now() + state.serverOffset;
  return (((now - state.worldStart) / S.WORLD.DAY_LENGTH_MS) + 0.1) % 1;
}
function clockText(cycle) {
  // cycle 0.25 تقريبًا الضهر
  const hours = (cycle * 24 + 6) % 24;
  const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
  const icon = world.night > 0.5 ? '🌙' : '☀️';
  return `${icon} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ================= اللوب الرئيسي =================
let last = performance.now(), hudTimer = 0, fpsAcc = 0, fpsN = 0, lowFpsWarned = false;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!world) return;
  const cycle = dayCycle();

  if (state.mode === 'creator') {
    if (preview) {
      if (previewDrag === null) previewYaw += dt * 0.3;
      preview.root.rotation.y = previewYaw;
      preview.update(dt, 'idle', 0);
    }
    renderer.render(studio, studioCam);
    return;
  }

  if (state.mode === 'world' && me) {
    updateMe(dt);
    updateOthers(dt);
    updateCamera(dt);
    world.update(dt, cycle, me.pos, camera);
    mapTimer += dt;
    if (mapTimer > 0.1) { mapTimer = 0; drawMinimap(); }
    hudTimer += dt;
    if (hudTimer > 1) { hudTimer = 0; $('timeBadge').textContent = clockText(cycle); }
    // لو الجهاز ضعيف نقترح جودة أقل
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 6) {
      const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
      if (fps < 24 && state.quality !== 'low' && !lowFpsWarned) { lowFpsWarned = true; toast('اللعبة تقيلة على جهازك؟ غيّر الجودة من ⚙️', 'err'); }
    }
  } else {
    // خلفية سينمائية للمدينة في شاشة الدخول
    const a = t * 0.00004;
    camera.position.set(Math.cos(a) * 46, 16 + Math.sin(a * 3) * 3, Math.sin(a) * 46);
    camTarget.set(0, 3, 0);
    camera.lookAt(camTarget);
    world.update(dt, cycle, camTarget, camera);
  }
  renderer.render(world.scene, camera);
}

window.addEventListener('resize', () => {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  layoutStudio();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) controls.keys.clear(); });

buildCreatorUI();
boot().catch((e) => { console.error(e); setLoading('حصلت مشكلة: ' + e.message, true); });

// للاختبار
window.__game = { state, net, get world() { return world; }, get me() { return me; } };
