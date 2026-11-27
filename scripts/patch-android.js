// تعديلات على مشروع الأندرويد بعد ما Capacitor يعمله:
// - اللعبة بالعرض (Landscape)
// - ملء الشاشة من غير شريط الحالة
const fs = require('fs');
const path = require('path');

const appDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main');
const manifestPath = path.join(appDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('android:screenOrientation')) {
  manifest = manifest.replace(/<activity\b/, '<activity android:screenOrientation="sensorLandscape"');
}
fs.writeFileSync(manifestPath, manifest);
console.log('✅ AndroidManifest: landscape');

const stylesPath = path.join(appDir, 'res', 'values', 'styles.xml');
if (fs.existsSync(stylesPath)) {
  let styles = fs.readFileSync(stylesPath, 'utf8');
  const extra = '\n        <item name="android:windowFullscreen">true</item>';
  styles = styles.replace(/(<style name="AppTheme\.NoActionBar"[^>]*>)/, `$1${extra}`);
  styles = styles.replace(/(<style name="AppTheme\.NoActionBarLaunch"[^>]*>)/, `$1${extra}`);
  fs.writeFileSync(stylesPath, styles);
  console.log('✅ styles.xml: fullscreen');
}

// رقم الإصدار من رقم البيلد في GitHub Actions
const gradlePath = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
const run = process.env.GITHUB_RUN_NUMBER;
if (run && fs.existsSync(gradlePath)) {
  let g = fs.readFileSync(gradlePath, 'utf8');
  g = g.replace(/versionCode\s+\d+/, `versionCode ${Number(run)}`).replace(/versionName\s+"[^"]*"/, `versionName "1.0.${run}"`);
  fs.writeFileSync(gradlePath, g);
  console.log(`✅ version 1.0.${run}`);
}
