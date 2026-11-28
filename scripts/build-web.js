// بيجهز فولدر www لتطبيق الأندرويد: ملفات اللعبة + Three.js + رابط السيرفر
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const serverUrl = (process.env.SERVER_URL || '').trim().replace(/\/+$/, '');

if (!serverUrl) {
  console.error('\n❌ SERVER_URL مش متحدد!');
  console.error('   حط رابط السيرفر بتاع Railway في GitHub: Settings > Secrets and variables > Actions > Variables > SERVER_URL');
  console.error('   مثال: https://dunya-rp-production.up.railway.app\n');
  if (process.env.CI) process.exit(1);
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

fs.rmSync(out, { recursive: true, force: true });
copyDir(path.join(root, 'client'), out);

const threeBuild = path.join(root, 'node_modules', 'three', 'build');
if (!fs.existsSync(threeBuild)) { console.error('❌ three مش متسطب. شغل npm install الأول'); process.exit(1); }
copyDir(threeBuild, path.join(out, 'vendor', 'three'));
// إضافات three (الإضاءة والتأثيرات ولودر الموديلات)
const addons = path.join(root, 'node_modules', 'three', 'examples', 'jsm');
for (const sub of ['postprocessing', 'shaders', 'loaders', 'utils', 'libs', 'environments', 'geometries', 'math', 'objects']) {
  const src = path.join(addons, sub);
  if (fs.existsSync(src)) copyDir(src, path.join(out, 'vendor', 'three-addons', sub));
}

fs.writeFileSync(path.join(out, 'config.js'),
  `// اتعمل أوتوماتيك وقت البناء\nwindow.GAME_CONFIG = { SERVER_URL: ${JSON.stringify(serverUrl)} };\n`);

console.log(`✅ www جاهز. السيرفر: ${serverUrl || '(نفس الموقع)'}`);
