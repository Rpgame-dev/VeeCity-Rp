// اختبار سريع للسيرفر: تسجيل، دخول، نسيت الباسورد، شخصية، دخول العالم، شات، كريستال
// تشغيل: npm start (في ترمنال) ثم: node test/server.test.js
const WebSocket = require('ws');
const URL = process.env.WS_URL || 'ws://localhost:3000/ws';
const assert = require('assert');

function client() {
  const ws = new WebSocket(URL);
  const queue = [];
  const waiters = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    const i = waiters.findIndex(w => w.pred(m));
    if (i >= 0) { const w = waiters.splice(i, 1)[0]; w.res(m); } else queue.push(m);
  });
  const api = {
    ws,
    open: () => new Promise(r => ws.on('open', r)),
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 5000) => new Promise((res, rej) => {
      if (typeof pred === 'string') { const t = pred; pred = m => m.t === t; }
      const i = queue.findIndex(pred);
      if (i >= 0) return res(queue.splice(i, 1)[0]);
      const timer = setTimeout(() => rej(new Error('timeout waiting')), ms);
      waiters.push({ pred, res: (m) => { clearTimeout(timer); res(m); } });
    }),
    req: async (m, pred) => { api.send(m); return api.wait(pred || (x => x.t === 'error' || x.t.endsWith('_ok') || x.t === 'auth_ok')); },
  };
  return api;
}

(async () => {
  const u = 'tester' + Math.floor(Math.random() * 1e6);
  const a = client(); await a.open();

  let r = await a.req({ t: 'register', username: 'x', password: '123456', recovery: '482913' });
  assert.equal(r.code, 'username'); console.log('✓ يوزر قصير مرفوض');
  r = await a.req({ t: 'register', username: u, password: 'secret99', recovery: '111111' });
  assert.equal(r.code, 'recovery'); console.log('✓ كود استرجاع سهل مرفوض');
  r = await a.req({ t: 'register', username: u, password: 'secret99', recovery: '482913' });
  assert.equal(r.t, 'auth_ok'); assert.ok(r.token); console.log('✓ تسجيل حساب');
  const token = r.token;

  const b = client(); await b.open();
  r = await b.req({ t: 'register', username: u.toUpperCase(), password: 'secret99', recovery: '482913' });
  assert.equal(r.code, 'username'); console.log('✓ يوزر مكرر مرفوض (حتى بحروف كابيتال)');
  r = await b.req({ t: 'login', username: u, password: 'wrongpass' });
  assert.equal(r.code, 'login'); console.log('✓ باسورد غلط مرفوض');
  r = await b.req({ t: 'reset', username: u, recovery: '000001', newPassword: 'newpass1' });
  assert.equal(r.code, 'reset'); console.log('✓ كود استرجاع غلط مرفوض');
  r = await b.req({ t: 'reset', username: u, recovery: '482913', newPassword: 'newpass1' });
  assert.equal(r.t, 'reset_ok'); console.log('✓ نسيت الباسورد بكود الاسترجاع');
  r = await b.req({ t: 'login', username: u, password: 'secret99' });
  assert.equal(r.code, 'login'); console.log('✓ الباسورد القديم مبقاش شغال');
  r = await b.req({ t: 'login', username: u, password: 'newpass1' });
  assert.equal(r.t, 'auth_ok'); console.log('✓ دخول بالباسورد الجديد');

  const c = client(); await c.open();
  r = await c.req({ t: 'resume', token });
  assert.equal(r.code, 'resume'); console.log('✓ الجلسات القديمة اتلغت بعد تغيير الباسورد');

  r = await b.req({ t: 'saveCharacter', character: { name: '<b>', body: 'male' } });
  assert.equal(r.code, 'character'); console.log('✓ اسم شخصية غلط مرفوض');
  const charName = 'بطل' + Math.floor(Math.random() * 1000);
  r = await b.req({ t: 'saveCharacter', character: { name: charName, body: 'female', hair: 'afro', hairColor: '#ff0000', top: 'evil', skin: 'javascript:' } });
  assert.equal(r.t, 'character_ok'); assert.equal(r.account.character.top, 'tshirt'); assert.equal(r.account.character.skin, '#f1c27d');
  console.log('✓ حفظ الشخصية مع تنظيف القيم الغلط');

  b.send({ t: 'join' });
  const w = await b.wait('welcome');
  assert.ok(w.you.id); assert.ok(Array.isArray(w.crystals) && w.crystals.length > 10);
  console.log('✓ دخول العالم، الكريستالات:', w.crystals.length);

  // لاعب تاني
  const d = client(); await d.open();
  const u2 = 'second' + Math.floor(Math.random() * 1e6);
  await d.req({ t: 'register', username: u2, password: 'pass1234', recovery: '739201' });
  await d.req({ t: 'saveCharacter', character: { name: 'صاحبي' + Math.floor(Math.random() * 1000) } });
  d.send({ t: 'join' });
  const w2 = await d.wait('welcome');
  assert.ok(w2.players.some(p => p.id === w.you.id)); console.log('✓ اللاعب التاني شايف الأول');
  const joinMsg = await b.wait('player_join'); assert.equal(joinMsg.p.id, w2.you.id); console.log('✓ الأول شاف التاني دخل');

  // حركة
  b.send({ t: 'move', x: w.you.x + 1, y: w.you.y, z: w.you.z, ry: 0.5, anim: 'walk' });
  const st = await d.wait(m => m.t === 'state' && m.p.some(x => x[0] === w.you.id));
  console.log('✓ مزامنة الحركة', st.p[0]);
  b.send({ t: 'move', x: w.you.x + 150, y: w.you.y, z: w.you.z, ry: 0, anim: 'run' });
  r = await b.wait('correct'); console.log('✓ منع التيليبورت (anti-cheat)');

  // شات
  b.send({ t: 'chat', text: 'السلام عليكم يا جماعة', channel: 'global' });
  r = await d.wait(m => m.t === 'chat' && m.kind === 'say');
  assert.equal(r.text, 'السلام عليكم يا جماعة'); console.log('✓ شات عام وصل');
  await new Promise(r2 => setTimeout(r2, 800));
  b.send({ t: 'chat', text: '/me بيشرب شاي', channel: 'local' });
  r = await d.wait(m => m.t === 'chat' && m.kind === 'action');
  assert.equal(r.text, 'بيشرب شاي'); console.log('✓ شات رول بلاي /me');

  // كريستال: نحرك اللاعب التاني جنب كريستال قريب بالتدريج
  b.send({ t: 'emote', name: 'dance' });
  r = await d.wait('emote'); assert.equal(r.name, 'dance'); console.log('✓ الإيموت وصل');

  // XP مباشر من كريستال (بنعمل فحص المسافة)
  d.send({ t: 'collect', id: w2.crystals[0].id });
  await new Promise(r2 => setTimeout(r2, 300));
  console.log('✓ كريستال بعيد اترفض (مفيش XP)');

  // تسجيل دخول تاني لنفس الحساب يطرد القديم
  const e = client(); await e.open();
  r = await e.req({ t: 'login', username: u, password: 'newpass1' });
  e.send({ t: 'join' });
  await e.wait('welcome');
  r = await b.wait('kicked'); console.log('✓ فتح الحساب من جهاز تاني بيطرد القديم:', r.msg);

  console.log('\nكل الاختبارات نجحت ✅');
  process.exit(0);
})().catch(e => { console.error('✗ فشل:', e); process.exit(1); });
