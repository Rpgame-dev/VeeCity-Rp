// اختبار أنظمة اللعب جوه السيرفر مباشرة (من غير شبكة)
// تشغيل: node test/systems.test.js
process.env.DATA_FILE = process.env.DATA_FILE || require('path').join(require('os').tmpdir(), 'dunya-systems-test-' + Date.now() + '.json');
process.env.ADMIN_USERS = 'RobertEthan';
const assert = require('assert');
const S = require('../client/js/shared.js');
const { createStore } = require('../server/db.js');
const { Game } = require('../server/game.js');

(async () => {
  const store = createStore(); await store.init();
  const g = new Game(store);
  await g.housesReady;
  const mk = async (username, role, name) => {
    const out = [];
    const ws = { readyState: 1, send: d => out.push(JSON.parse(d)), on() {}, close() {}, ping() {}, terminate() {} };
    g.onConnection(ws, '10.0.0.' + Math.floor(Math.random() * 200));
    const s = [...g.sessions].pop();
    const send = (m) => g.onMessage(s, JSON.stringify(m));
    await send({ t: 'register', username, password: 'Secret#9988', recovery: '480261' });
    await send({ t: 'saveCharacter', character: { name, role } });
    await send({ t: 'join' });
    return { s, out, send, last: (t) => [...out].reverse().find(m => m.t === t), all: (t) => out.filter(m => m.t === t) };
  };
  const place = (c, x, z) => { c.s.player.x = x; c.s.player.z = z; c.s.player.y = S.groundAt(x, z); c.s.player.lastMoveAt = Date.now(); };
  const finishAction = async (c, kind) => { c.s.player.action.start = Date.now() - 20000; await c.send({ t: 'act_finish', kind }); };

  const rob = await mk('robber1', 'citizen', 'حرامي');
  const cop = await mk('cop1', 'police', 'ظابط');
  const doc = await mk('doc1', 'doctor', 'دكتور');
  const admin = await mk('RobertEthan', 'citizen', 'روبرت');
  assert.equal(rob.s.account.game.money, S.ECON.START_MONEY);
  assert.ok(rob.s.account.houseIndex !== null, 'لازم ياخد بيت');
  console.log('✓ حسابات جديدة بـ 3000$ وكل واحد خد بيت:', rob.s.account.houseIndex, cop.s.account.houseIndex, doc.s.account.houseIndex);
  assert.ok(admin.s.isAdmin && !rob.s.isAdmin); console.log('✓ RobertEthan أدمن');

  // ---------- أكل ----------
  const sm = S.LAYOUT.shops.find(x => x.type === 'supermarket');
  place(rob, sm.x, sm.z);
  await rob.send({ t: 'buy', shop: 'supermarket', item: 'sandwich' });
  assert.equal(rob.s.account.game.food.sandwich, 1);
  rob.s.account.game.hunger = 10;
  await rob.send({ t: 'eat', item: 'sandwich' });
  assert.equal(Math.round(rob.s.account.game.hunger), 45);
  console.log('✓ شراء ساندوتش وأكله (الجوع 10 → 45)');
  await rob.send({ t: 'buy', shop: 'restaurant', item: 'burger' });
  assert.ok(rob.last('error').code === 'far'); console.log('✓ مينفعش تشتري من محل وانت بره');

  // ---------- سلاح ----------
  const ws = S.LAYOUT.shops.find(x => x.type === 'weapons');
  place(rob, ws.x, ws.z);
  await rob.send({ t: 'buy', shop: 'weapons', item: 'rifle' });
  assert.equal(rob.last('error').code, 'money'); console.log('✓ الرشاش 5000$ والفلوس مش كفاية');
  await rob.send({ t: 'buy', shop: 'weapons', item: 'pistol' });
  assert.ok(rob.s.account.game.weapons.includes('pistol'));
  assert.equal(rob.s.account.game.money, 3000 - 15 - 1000);
  console.log('✓ اشترى مسدس بـ 1000$');

  // ---------- سرقة محل المجوهرات ----------
  const jw = S.LAYOUT.shops.find(x => x.type === 'jewelry');
  place(rob, jw.x, jw.z);
  await rob.send({ t: 'rob_start', shop: 'jewelry' });
  assert.ok(/سلاح/.test(rob.last('error').msg)); console.log('✓ مينفعش يسرق من غير ما يمسك سلاح');
  await rob.send({ t: 'equip', weapon: 'pistol' });
  await rob.send({ t: 'rob_start', shop: 'jewelry' });
  const info = rob.last('rob_info');
  assert.ok(info);
  const alert = cop.last('alert');
  assert.ok(alert && alert.alert.label.includes('مجوهرات'));
  assert.ok(!doc.last('alert'), 'المسعف ميوصلوش إشعار الشرطة');
  assert.ok(rob.last('pflags').wanted);
  console.log('✓ السرقة بدأت + الشرطة جالها إشعار GPS:', alert.alert.label, '+ الحرامي بقى مطلوب');
  await rob.send({ t: 'rob_safe', shop: 'jewelry', code: '0000' });
  assert.equal(rob.last('error').code, 'far');
  const n = S.SHOP_T.notes[info.note];
  const np = S.toWorld(jw, n[0], n[1]);
  place(rob, np.x, np.z);
  await rob.send({ t: 'rob_note', shop: 'jewelry' });
  const code = rob.last('rob_code').code;
  assert.ok(/^\d{4}$/.test(code)); console.log('✓ لقى الورقة والكود:', code);
  const sp = S.toWorld(jw, S.SHOP_T.safe.x, S.SHOP_T.safe.z + 0.8);
  place(rob, sp.x, sp.z);
  const wrong = code === '1111' ? '2222' : '1111';
  await rob.send({ t: 'rob_safe', shop: 'jewelry', code: wrong });
  assert.ok(/غلط/.test(rob.last('error').msg)); console.log('✓ كود غلط اترفض');
  const before = rob.s.account.game.money;
  await rob.send({ t: 'rob_safe', shop: 'jewelry', code });
  assert.equal(rob.s.account.game.money, before + 12000);
  assert.ok(cop.last('alert_end')); console.log('✓ فتح الخزنة وخد 12000$ والإشعار اتقفل');
  await rob.send({ t: 'rob_start', shop: 'jewelry' });
  assert.ok(/فاضية/.test(rob.last('error').msg)); console.log('✓ المحل مينفعش يتسرق تاني على طول');

  // ---------- ضرب نار وإصابة وإسعاف ----------
  place(doc, jw.x + 5, jw.z); place(rob, jw.x, jw.z);
  for (let i = 0; i < 4; i++) { rob.s.player.lastFire = 0; await rob.send({ t: 'fire', target: doc.s.player.id, x: 0, y: 0, z: 0 }); }
  assert.ok(doc.s.player.downUntil > Date.now()); assert.ok(doc.last('down'));
  console.log('✓ 4 طلقات مسدس = الشخص وقع مصاب (تايمر دقيقتين)');
  rob.s.player.lastFire = 0;
  await rob.send({ t: 'fire', target: doc.s.player.id });
  const med = await mk('doc2', 'doctor', 'مسعف2');
  place(med, jw.x + 6, jw.z);
  const docMoney = doc.s.account.game.money, medMoney = med.s.account.game.money;
  await med.send({ t: 'act_start', kind: 'revive', target: doc.s.player.id });
  assert.ok(med.last('act_ok'));
  await finishAction(med, 'revive');
  assert.equal(doc.s.player.downUntil, 0);
  assert.equal(doc.s.account.game.money, docMoney - 50);
  assert.equal(med.s.account.game.money, medMoney + 50);
  console.log('✓ المسعف أنعشه واتخصم 50$ من اللي اتعالج');
  await cop.send({ t: 'act_start', kind: 'revive', target: doc.s.player.id });
  assert.ok(/مسعف/.test(cop.last('error').msg)); console.log('✓ اللي مش مسعف مينفعش ينعش');

  // ---------- القبض والسجن ----------
  place(cop, jw.x + 1, jw.z);
  await doc.send({ t: 'act_start', kind: 'arrest', target: rob.s.player.id, minutes: 7 });
  assert.ok(/شرطي/.test(doc.last('error').msg));
  await cop.send({ t: 'act_start', kind: 'arrest', target: rob.s.player.id, minutes: 7 });
  await finishAction(cop, 'arrest');
  const jailMin = (rob.s.account.game.jailUntil - Date.now()) / 60000;
  assert.ok(jailMin > 6.9 && jailMin <= 7.01);
  assert.equal(rob.s.account.game.weapons.length, 0);
  assert.equal(rob.s.player.weapon, null);
  const J = S.LAYOUT.police.jail; const lj = S.toLocal(J, rob.s.player.x, rob.s.player.z);
  assert.ok(Math.abs(lj.x) < J.w / 2 && Math.abs(lj.z) < J.d / 2);
  console.log('✓ الشرطي قبض عليه: سجن 7 دقايق + السلاح اتسحب + اتنقل للسجن + مكافأة', cop.last('money').delta);
  const jx = rob.s.player.x;
  await rob.send({ t: 'move', x: jx + 30, y: rob.s.player.y, z: rob.s.player.z, ry: 0, anim: 'walk' });
  assert.ok(rob.last('correct')); console.log('✓ مينفعش يخرج من السجن');
  rob.s.account.game.jailUntil = Date.now() - 1;
  g.systemsSecond();
  assert.equal(rob.s.account.game.jailUntil, 0); console.log('✓ خرج من السجن لما المدة خلصت');

  // ---------- عربيات وبنزين ----------
  const cd = S.LAYOUT.shops.find(x => x.type === 'cardealer');
  place(rob, cd.x, cd.z);
  rob.s.account.game.money = 20000;
  await rob.send({ t: 'buy', shop: 'cardealer', item: 'sedan', color: '#c0392b' });
  const vb = rob.last('veh_bought'); assert.ok(vb);
  assert.equal(rob.s.account.game.money, 5000);
  await rob.send({ t: 'buy', shop: 'cardealer', item: 'scooter', color: '#c0392b' });
  assert.ok(rob.last('error'), 'المعرض ده بيبيع عربيات بس');
  const veh = g.vehicles.get(vb.key);
  place(rob, veh.x + 1, veh.z);
  await cop.send({ t: 'veh_enter', key: vb.key });
  assert.ok(/مش عربيتك/.test(cop.last('error').msg));
  await rob.send({ t: 'veh_enter', key: vb.key });
  assert.ok(rob.last('veh_entered'));
  assert.ok(rob.s.player.vehicle);
  // نسوق 300 متر
  let x = veh.x;
  for (let i = 0; i < 30; i++) { x += 10; rob.s.player.lastMoveAt = Date.now() - 500; await rob.send({ t: 'move', x, y: S.groundAt(x, veh.z), z: veh.z, ry: 1.57, anim: 'drive' }); }
  assert.ok(veh.fuel < 100 && veh.fuel > 85, 'fuel ' + veh.fuel);
  console.log('✓ اشترى سيدان بـ 15000$ وساق 300م والبنزين نزل لـ', veh.fuel.toFixed(1) + '%');
  const gas = S.LAYOUT.gas[0];
  rob.s.player.x = gas.x; rob.s.player.z = gas.z; veh.x = gas.x; veh.z = gas.z;
  await rob.send({ t: 'refuel' });
  assert.equal(veh.fuel, 100); console.log('✓ عبّى بنزين في البنزينة');
  await rob.send({ t: 'veh_exit' });
  assert.ok(!rob.s.player.vehicle && !veh.driver); console.log('✓ نزل من العربية');

  // ---------- البيوت والأثاث ----------
  const myH = S.LAYOUT.houses[rob.s.account.houseIndex];
  place(rob, myH.x, myH.z);
  await rob.send({ t: 'furn_buy', item: 'sofa' });
  await rob.send({ t: 'furn_place', item: 'sofa', x: 2, z: -1, ry: 0.5 });
  assert.equal(rob.s.account.game.furniture.length, 1);
  assert.ok(cop.last('house_info'));
  console.log('✓ اشترى كنبة وحطها في البيت');
  const dp = S.toWorld(myH, 0, S.HOUSE_T.D / 2 + 1);
  place(rob, dp.x, dp.z);
  await rob.send({ t: 'door', house: myH.index });
  assert.ok(rob.last('door').open);
  place(cop, dp.x, dp.z);
  await cop.send({ t: 'door', house: myH.index });
  assert.ok(/مش بيتك/.test(cop.last('error').msg));
  console.log('✓ صاحب البيت بيفتح الباب والغريب لأ');
  await rob.send({ t: 'door', house: myH.index });

  // اقتحام بيت الدكتور وهو أوفلاين
  const docH = S.LAYOUT.houses[doc.s.account.houseIndex];
  const docId = doc.s.account.id;
  doc.s.account.game.money = 5000;
  g.onClose(doc.s);
  await new Promise(r => setTimeout(r, 300));
  const robber2 = await mk('robber2', 'citizen', 'لص2');
  robber2.s.account.game.weapons = ['pistol'];
  await robber2.send({ t: 'equip', weapon: 'pistol' });
  const dd = S.toWorld(docH, 0, S.HOUSE_T.D / 2 + 1);
  place(robber2, dd.x, dd.z);
  await robber2.send({ t: 'act_start', kind: 'breakin', target: docH.index });
  assert.ok(robber2.last('act_ok'));
  await finishAction(robber2, 'breakin');
  assert.ok(g.houses.get(docH.index).doorOpen);
  assert.ok(cop.all('alert').length >= 2);
  const sf = S.toWorld(docH, S.HOUSE_T.safe.x, S.HOUSE_T.safe.z + 0.8);
  place(robber2, sf.x, sf.z);
  const r2m = robber2.s.account.game.money;
  await robber2.send({ t: 'act_start', kind: 'housesafe', target: docH.index });
  await finishAction(robber2, 'housesafe');
  assert.equal(robber2.s.account.game.money, r2m + 1500);
  const docAcc = await store.getAccountById(docId);
  assert.equal(docAcc.game.money, 3500);
  console.log('✓ اقتحم بيت (صاحبه أوفلاين) وسرق 1500$ بالظبط من الخزنة');

  // ---------- اللبس ----------
  const cl = S.LAYOUT.shops.find(x => x.type === 'clothing');
  await rob.send({ t: 'saveCharacter', character: Object.assign({}, rob.s.account.character, { top: 'leather' }) });
  assert.equal(rob.s.account.character.top, 'tshirt'); console.log('✓ مينفعش يلبس حاجة مش مشتريها');
  place(rob, cl.x, cl.z);
  await rob.send({ t: 'buy', shop: 'clothing', item: 'leather' });
  await rob.send({ t: 'saveCharacter', character: Object.assign({}, rob.s.account.character, { top: 'leather', topColor: '#111111' }) });
  assert.equal(rob.s.account.character.top, 'leather'); console.log('✓ اشترى جاكيت جلد ولبسه');

  // ---------- الأدمن ----------
  await rob.send({ t: 'admin', cmd: 'money', target: rob.s.player.id, amount: 99999 });
  assert.equal(rob.last('error').code, 'admin'); console.log('✓ اللاعب العادي مينفعش يستخدم أوامر الأدمن');
  const m0 = rob.s.account.game.money;
  await admin.send({ t: 'admin', cmd: 'money', target: rob.s.player.id, amount: 1000 });
  assert.equal(rob.s.account.game.money, m0 + 1000);
  rob.out.length = 0;
  await admin.send({ t: 'admin', cmd: 'invis' });
  assert.ok(rob.last('player_leave') && rob.last('player_leave').id === admin.s.player.id);
  assert.ok(admin.last('pflags').invis);
  admin.s.player.dirty = true; rob.out.length = 0; g.tick();
  assert.ok(!rob.all('state').some(st => st.p.some(r => r[0] === admin.s.player.id)));
  console.log('✓ الأدمن اختفى: محدش بيشوفه ولا بيوصل مكانه');
  await admin.send({ t: 'admin', cmd: 'invis' });
  assert.ok(rob.last('player_join')); console.log('✓ الأدمن ظهر تاني');
  for (let i = 0; i < 6; i++) { rob.s.player.lastFire = 0; rob.s.account.game.weapons = ['pistol']; rob.s.player.weapon = 'pistol'; place(rob, admin.s.player.x + 2, admin.s.player.z); await rob.send({ t: 'fire', target: admin.s.player.id }); }
  assert.equal(admin.s.player.downUntil, 0); console.log('✓ الأدمن مبيتصابش (وضع الخلود)');
  const victim = await mk('victim1', 'citizen', 'ضحية');
  await admin.send({ t: 'admin', cmd: 'ban', target: victim.s.player.id });
  const vAcc = await store.getAccountByUsername('victim1');
  assert.ok(vAcc.game.banned);
  const again = await mk('dummyX', 'citizen', 'دمي');
  await again.send({ t: 'login', username: 'victim1', password: 'Secret#9988' });
  assert.equal(again.last('error').code, 'banned'); console.log('✓ البان شغال');

  // ---------- الجوع والعطش والمرتب ----------
  const c = rob.s.account.game;
  c.hunger = 0; c.thirst = 0; c.hp = 0.1; rob.s.player.downUntil = 0;
  g.systemsSecond();
  assert.ok(rob.s.player.downUntil > 0); console.log('✓ الجوع والعطش لو خلصوا الصحة بتقل لحد ما يقع');
  c.payAcc = S.ECON.PAY_EVERY_MS - 1000;
  const pm = c.money;
  cop.s.account.game.payAcc = S.ECON.PAY_EVERY_MS - 1000; const copM = cop.s.account.game.money;
  g.systemsSecond();
  assert.equal(cop.s.account.game.money, copM + 400); console.log('✓ مرتب الشرطي 400$ كل 10 دقايق');

  // حفظ وتحميل
  await g.saveAll();
  const saved = await store.getAccountByUsername('robber1');
  assert.equal(saved.game.furniture.length, 1);
  assert.equal(saved.game.vehicles.length, 1);
  console.log('✓ كل البيانات بتتحفظ (أثاث، عربيات، فلوس)');

  console.log('\nكل اختبارات الأنظمة نجحت ✅');
  await g.shutdown(); await store.close();
  process.exit(0);
})().catch(e => { console.error('✗ فشل:', e); process.exit(1); });
