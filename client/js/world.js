// بناء العالم المفتوح: سما بدورة ليل ونهار، أرض، بحيرة، مدينة، غابة، جبال، سحاب، كريستالات
import * as THREE from 'three';

const S = window.SHARED;

export const QUALITY = {
  high: { label: 'عالي جدًا ✨', pixelRatio: 2, shadows: true, shadowMap: 2048, shadowExtent: 50, terrainSeg: 260, pines: 1500, round: 700, rocks: 450, bushes: 550, flowers: 1800, grassClusters: 900, pointLights: true, antialias: true, far: 1400, bloom: true, parkedCars: 36 },
  medium: { label: 'عالي', pixelRatio: 1.5, shadows: true, shadowMap: 1024, shadowExtent: 40, terrainSeg: 200, pines: 1000, round: 450, rocks: 300, bushes: 350, flowers: 1000, grassClusters: 450, pointLights: true, antialias: true, far: 1100, bloom: false, parkedCars: 16 },
  low: { label: 'خفيف', pixelRatio: 1, shadows: false, shadowMap: 512, shadowExtent: 30, terrainSeg: 150, pines: 550, round: 250, rocks: 160, bushes: 160, flowers: 400, grassClusters: 0, pointLights: false, antialias: false, far: 800, bloom: false, parkedCars: 0 },
};

function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const C = (hex) => new THREE.Color(hex);
const smoothstep = S.smoothstep;

// ---------- التصادم (شبكة مكانية) ----------
class Colliders {
  constructor(cell = 10) { this.cell = cell; this.map = new Map(); }
  _key(cx, cz) { return cx * 10007 + cz; }
  _add(c, minX, minZ, maxX, maxZ) {
    const s = this.cell;
    for (let cx = Math.floor(minX / s); cx <= Math.floor(maxX / s); cx++)
      for (let cz = Math.floor(minZ / s); cz <= Math.floor(maxZ / s); cz++) {
        const k = this._key(cx, cz);
        let arr = this.map.get(k); if (!arr) { arr = []; this.map.set(k, arr); }
        arr.push(c);
      }
  }
  circle(x, z, r) { const c = { t: 0, x, z, r, off: false }; this._add(c, x - r, z - r, x + r, z + r); return c; }
  box(minX, minZ, maxX, maxZ) { const c = { t: 1, minX, minZ, maxX, maxZ, off: false }; this._add(c, minX, minZ, maxX, maxZ); return c; }
  // النقطة دي جوه حاجة صلبة؟ (للرصاص)
  blocked(x, z) {
    const arr = this.map.get(this._key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!arr) return false;
    for (const c of arr) {
      if (c.off) continue;
      if (c.t === 0) { if (Math.hypot(x - c.x, z - c.z) < c.r) return true; }
      else if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
    }
    return false;
  }
  resolve(p, radius) {
    const s = this.cell;
    const cx = Math.floor(p.x / s), cz = Math.floor(p.z / s);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = this.map.get(this._key(cx + i, cz + j));
      if (!arr) continue;
      for (const c of arr) {
        if (c.off) continue;
        if (c.t === 0) {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + radius;
          if (d < m && d > 1e-5) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
        } else {
          const qx = Math.max(c.minX, Math.min(p.x, c.maxX)), qz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
          const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
          if (d < radius && d > 1e-5) { p.x = qx + dx / d * radius; p.z = qz + dz / d * radius; }
          else if (d <= 1e-5) { // جوه الصندوق: نطلعه من أقرب جنب
            const l = p.x - c.minX, r = c.maxX - p.x, b = p.z - c.minZ, f = c.maxZ - p.z;
            const m = Math.min(l, r, b, f);
            if (m === l) p.x = c.minX - radius; else if (m === r) p.x = c.maxX + radius;
            else if (m === b) p.z = c.minZ - radius; else p.z = c.maxZ + radius;
          }
        }
      }
    }
  }
}

function finishInstanced(m) {
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  if (m.computeBoundingSphere) m.computeBoundingSphere(); else m.frustumCulled = false;
}

function jitterGeometry(geo, amount, seed) {
  const r = rng(seed);
  const pos = geo.attributes.position;
  const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = map.get(k);
    if (!o) { o = [(r() - 0.5) * amount, (r() - 0.5) * amount, (r() - 0.5) * amount]; map.set(k, o); }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 8;
  return t;
}

const K = { orange: C('#ff9a55'), white: C('#ffffff'), peach: C('#ffb38a') };
const SKY = {
  dayTop: C('#2f7fd6'), dayHor: C('#bfe2ff'),
  setTop: C('#33427a'), setHor: C('#ff9b5e'),
  nightTop: C('#03060f'), nightHor: C('#0f1a33'),
};

export class World {
  constructor(renderer, qualityKey) {
    this.renderer = renderer;
    this.q = QUALITY[qualityKey] || QUALITY.high;
    this.scene = new THREE.Scene();
    this.colliders = new Colliders(10);
    this.platforms = [];
    this.exclusions = [];
    this.time = 0;
    this.night = 0;
    this.uTime = { value: 0 };
    this.crystals = new Map();
    this.pointLights = [];
    this.flames = [];

    this.buildLights();
    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.windowMat = new THREE.MeshStandardMaterial({ color: '#23384d', roughness: 0.25, metalness: 0.3, emissive: '#ffbf66', emissiveIntensity: 0 });
    this.lampMat = new THREE.MeshStandardMaterial({ color: '#fff2c4', emissive: '#ffd27a', emissiveIntensity: 0.2, roughness: 0.4 });
    this.spray = null;
    this.buildPier();
    this.buildCampfire();
    this.buildNature();
    this.buildClouds();
    this.buildFireflies();
    this.buildMinimap();
  }

  groundHeight(x, z) {
    let h = S.groundAt(x, z);
    for (const p of this.platforms) if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) h = Math.max(h, p.top);
    return h;
  }

  // ================= الإضاءة =================
  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xbfdcff, 0x4a5a2a, 0.8);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.6);
    this.sun.castShadow = this.q.shadows;
    if (this.q.shadows) {
      const sc = this.sun.shadow;
      sc.mapSize.set(this.q.shadowMap, this.q.shadowMap);
      const e = this.q.shadowExtent;
      sc.camera.left = -e; sc.camera.right = e; sc.camera.top = e; sc.camera.bottom = -e;
      sc.camera.near = 1; sc.camera.far = 320;
      sc.bias = -0.0004;
      sc.normalBias = 0.04;
      sc.camera.updateProjectionMatrix();
    }
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.fog = new THREE.Fog(0xbfe2ff, 90, this.q.far * 0.55);
    this.sunDir = new THREE.Vector3(0.5, 0.8, 0.3).normalize();
  }

  // ================= السما =================
  buildSky() {
    this.skyUniforms = {
      uTop: { value: SKY.dayTop.clone() }, uHor: { value: SKY.dayHor.clone() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: C('#fff3d6') },
      uNight: { value: 0 }, uTime: this.uTime,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight; uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHor, uTop, pow(clamp(h,0.0,1.0), 0.55));
          col = mix(col, uHor*0.55, 1.0 - smoothstep(-0.25, 0.0, h));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(sd, 900.0)*10.0 + pow(sd, 14.0)*0.35 + pow(sd,3.0)*0.08) * (1.0-uNight*0.9);
          float md = max(dot(d, -uSunDir), 0.0);
          col += vec3(0.85,0.9,1.0) * (pow(md, 2200.0)*4.0 + pow(md, 60.0)*0.05) * uNight;
          vec3 cell = floor(d*260.0);
          float s = hash(cell);
          float tw = 0.6 + 0.4*sin(uTime*3.0 + s*80.0);
          col += vec3(step(0.9975, s)) * uNight * smoothstep(0.02,0.3,h) * 1.4 * tw;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(this.q.far * 0.9, 32, 16), mat);
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  // ================= الأرض =================
  colorAt(x, z, h, slope, out) {
    const n = S.noise2(x * 0.07, z * 0.07) * 0.5 + 0.5;
    const n2 = S.noise2(x * 0.3 + 7, z * 0.3 - 3) * 0.5 + 0.5;
    out.copy(this._c.grassA).lerp(this._c.grassB, n * 0.8 + n2 * 0.2);
    if (x < -300) out.lerp(this._c.forest, smoothstep(-300, -360, x) * 0.75);
    if (z > 330) out.lerp(this._c.dry, smoothstep(330, 420, z) * 0.35 * n);
    if (h < 1.1) out.lerp(this._c.sand, smoothstep(1.1, 0.35, h));
    if (h < -0.3) out.lerp(this._c.wetSand, smoothstep(-0.3, -3, h));
    out.lerp(n2 > 0.5 ? this._c.rock : this._c.rockD, smoothstep(0.32, 0.55, slope));
    if (h > 40) out.lerp(this._c.snow, smoothstep(42, 54, h + n * 6) * (1 - smoothstep(0.75, 0.95, slope)));
    const dist = Math.hypot(x, z);
    const m = Math.max(Math.abs(x), Math.abs(z));
    if (m <= S.CITY.HALF + 6) out.copy(this._c.plaza);
    const road = Math.min(Math.abs(x), Math.abs(z));
    if (m > S.CITY.HALF) out.lerp(this._c.path, smoothstep(3.6, 2.4, road));
    return out;
  }

  buildTerrain() {
    this._c = {
      grassA: C('#4c8a2b'), grassB: C('#7fb24a'), forest: C('#335f22'), dry: C('#b1a84f'), sand: C('#dccb98'), wetSand: C('#8c7b57'),
      rock: C('#857c70'), rockD: C('#5e5850'), snow: C('#f3f6fa'), plaza: C('#cbbfa8'), path: C('#b19c7c'),
    };
    const size = S.WORLD.HALF_SIZE * 2 + 40, seg = this.q.terrainSeg;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const inCity = Math.max(Math.abs(x), Math.abs(z)) < S.CITY.HALF + 4;
      pos.setY(i, S.heightAt(x, z) - (inCity ? 0.35 : 0));
    }
    geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      this.colorAt(pos.getX(i), pos.getZ(i), pos.getY(i), 1 - nor.getY(i), c);
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const grain = canvasTex(256, 256, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      const r = rng(99);
      for (let i = 0; i < w * h; i++) { const v = 222 + r() * 33; img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
      ctx.putImageData(img, 0, 0);
    }, 110);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.96, metalness: 0 });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  // ================= المية =================
  buildWater() {
    const N = 256, H = S.WORLD.HALF_SIZE;
    const data = new Uint8Array(N * N * 4);
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
      const x = -H + (ix + 0.5) / N * H * 2, z = -H + (iz + 0.5) / N * H * 2;
      const d = Math.max(0, Math.min(1, (S.WORLD.WATER_LEVEL - S.heightAt(x, z)) / 6));
      const k = (iz * N + ix) * 4;
      data[k] = d * 255; data[k + 1] = 0; data[k + 2] = 0; data[k + 3] = 255;
    }
    const depthTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    depthTex.magFilter = THREE.LinearFilter; depthTex.minFilter = THREE.LinearFilter;
    depthTex.wrapS = depthTex.wrapT = THREE.ClampToEdgeWrapping;
    depthTex.needsUpdate = true;
    this.waterUniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: C('#fff1d0') },
      uDeep: { value: C('#0d4a74') }, uShallow: { value: C('#2fa3b8') }, uSky: { value: C('#bfe2ff') }, uDepth: { value: depthTex },
      uHalf: { value: H },
    }]);
    this.waterUniforms.uDepth.value = depthTex;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms, transparent: true, fog: true,
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        varying vec3 vWorld;
        void main(){
          vec4 wp = modelMatrix * vec4(position,1.0);
          vWorld = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        uniform float uTime; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky;
        uniform sampler2D uDepth; uniform float uHalf;
        varying vec3 vWorld;
        void main(){
          vec2 p = vWorld.xz; float t = uTime;
          vec2 g = vec2(cos(p.x*0.35 + t*1.1), cos(p.y*0.31 + t*0.9)) * 0.08;
          g += vec2(cos((p.x+p.y)*0.9 + t*1.7), cos((p.x-p.y)*0.8 + t*1.4)) * 0.045;
          g += vec2(cos(p.x*2.3 - t*2.4 + p.y*1.1), cos(p.y*2.1 + t*2.1 - p.x*0.7)) * 0.022;
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 v = normalize(cameraPosition - vWorld);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          float depth = texture2D(uDepth, (p + uHalf) / (2.0*uHalf)).r * 6.0;
          vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 4.0, depth));
          col = mix(col, uSky, fres * 0.75 + 0.06);
          vec3 r = reflect(-uSunDir, n);
          col += uSunColor * pow(max(dot(r, v), 0.0), 160.0) * 2.5;
          float foam = 1.0 - smoothstep(0.0, 0.4 + 0.12*sin(t*1.8 + p.x*0.6 + p.y*0.45), depth);
          col = mix(col, vec3(0.93, 0.97, 1.0), foam * 0.65);
          float alpha = clamp(0.5 + smoothstep(0.0, 2.5, depth)*0.42 + fres*0.2, 0.0, 0.97);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(H * 2 + 40, H * 2 + 40, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = S.WORLD.WATER_LEVEL;
    this.water.renderOrder = 1;
    this.scene.add(this.water);
  }

  // رذاذ النافورة (المدينة بتحدد مكانها)
  setFountain(x, y, z) {
    const N = 160;
    const sp = new Float32Array(N * 3);
    this.spray = { seeds: Array.from({ length: N }, () => [Math.random() * Math.PI * 2, Math.random(), 0.8 + Math.random() * 0.6]), x, y0: y, z, attr: null };
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.spray.attr = sg.attributes.position;
    const pts = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#d8f1ff', size: 0.12, transparent: true, opacity: 0.8, depthWrite: false }));
    pts.frustumCulled = false;
    this.scene.add(pts);
  }

  buildPier() {
    // نلاقي الشط من ناحية الغرب للبحيرة
    const L = S.LAKE;
    let sx = L.x - L.r;
    for (let x = L.x - 10; x > L.x - L.r - 30; x -= 0.5) { if (S.heightAt(x, L.z) > 0.35) { sx = x; break; } }
    const minX = sx - 2, maxX = sx + 16, minZ = L.z - 1.3, maxZ = L.z + 1.3, top = 0.6;
    this.platforms.push({ minX, maxX, minZ, maxZ, top });
    this.exclusions.push({ x: (minX + maxX) / 2, z: L.z, r: 12 });
    const wood = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.9 });
    const g = new THREE.Group(); this.scene.add(g);
    const plank = new THREE.BoxGeometry(0.45, 0.1, 2.6);
    for (let x = minX; x < maxX; x += 0.5) {
      const m = new THREE.Mesh(plank, wood); m.position.set(x + 0.22, top - 0.05, L.z); m.castShadow = this.q.shadows; m.receiveShadow = true; g.add(m);
    }
    const post = new THREE.CylinderGeometry(0.12, 0.12, 3, 8);
    for (let x = minX + 2; x <= maxX; x += 3) for (const dz of [-1.25, 1.25]) {
      const m = new THREE.Mesh(post, wood); m.position.set(x, -0.6, L.z + dz); g.add(m);
    }
    // مركب صغير
    const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.6, 0.6, 12, 1, false), new THREE.MeshStandardMaterial({ color: '#b0442c', roughness: 0.7 }));
    boat.scale.set(1, 1, 2.4); boat.position.set(maxX + 1.5, 0.1, L.z + 3); this.boat = boat; g.add(boat);
  }

  buildCampfire() {
    const x = -430, z = 60, y = S.heightAt(x, z);
    this.exclusions.push({ x, z, r: 10 });
    const g = new THREE.Group(); g.position.set(x, y, z); this.scene.add(g);
    const stoneM = new THREE.MeshStandardMaterial({ color: '#77736b', roughness: 0.95, flatShading: true });
    const sGeo = new THREE.DodecahedronGeometry(0.25, 0);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const m = new THREE.Mesh(sGeo, stoneM); m.position.set(Math.cos(a) * 0.9, 0.08, Math.sin(a) * 0.9); g.add(m); }
    const logM = new THREE.MeshStandardMaterial({ color: '#4d3220', roughness: 0.95 });
    const logGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.2, 8);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(logGeo, logM); m.rotation.z = Math.PI / 2; m.rotation.y = i * Math.PI / 4; m.position.y = 0.12; g.add(m); }
    const flameM = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const flameM2 = new THREE.MeshBasicMaterial({ color: '#ffd36a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.35 - i * 0.08, 1.1 - i * 0.2, 8), i === 2 ? flameM2 : flameM);
      f.position.set((i - 1) * 0.12, 0.55, (i % 2) * 0.1); g.add(f); this.flames.push(f);
    }
    if (this.q.pointLights) {
      this.fireLight = new THREE.PointLight('#ff9a40', 15, 18, 2);
      this.fireLight.position.set(x, y + 1.2, z); this.scene.add(this.fireLight);
    }
    const seatGeo = new THREE.CylinderGeometry(0.25, 0.25, 1.8, 10);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.4;
      const sx = Math.cos(a) * 2.6, sz = Math.sin(a) * 2.6;
      const m = new THREE.Mesh(seatGeo, logM); m.rotation.z = Math.PI / 2; m.rotation.y = -a + Math.PI / 2; m.position.set(sx, 0.25, sz);
      m.castShadow = this.q.shadows; g.add(m);
      this.colliders.circle(x + sx, z + sz, 0.6);
    }
    this.colliders.circle(x, z, 1.0);
  }

  // ================= الطبيعة =================
  spotOk(x, z, maxSlope, minH = 0.9, maxH = 60) {
    const h = S.heightAt(x, z);
    if (h < minH || h > maxH) return null;
    if (Math.max(Math.abs(x), Math.abs(z)) < S.CITY.HALF + 14) return null;
    if (Math.min(Math.abs(x), Math.abs(z)) < 4) return null;
    for (const e of this.exclusions) if (Math.hypot(x - e.x, z - e.z) < e.r) return null;
    const sl = Math.hypot(S.heightAt(x + 1, z) - S.heightAt(x - 1, z), S.heightAt(x, z + 1) - S.heightAt(x, z - 1)) / 2;
    if (sl > maxSlope) return null;
    return h;
  }

  buildNature() {
    const R = rng(1337);
    const H = S.WORLD.HALF_SIZE - 5;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const shadows = this.q.shadows;

    // ---- الصنوبر ----
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.4, 7); trunkGeo.translate(0, 1.2, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a3b24', roughness: 0.95 });
    const pineMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, flatShading: true });
    const coneGeos = [[1.7, 2.6, 2.3], [1.3, 2.2, 3.6], [0.85, 1.8, 4.8]].map(([r, h, y]) => { const g = new THREE.ConeGeometry(r, h, 9); g.translate(0, y, 0); return jitterGeometry(g, 0.18, r * 100); });
    const pines = [];
    for (let tries = 0; pines.length < this.q.pines && tries < this.q.pines * 12; tries++) {
      const x = (R() * 2 - 1) * H, z = (R() * 2 - 1) * H;
      const forest = x < -330;
      const mountain = Math.max(Math.abs(x), Math.abs(z)) > 450;
      if (R() > (forest ? 1 : mountain ? 0.55 : 0.18)) continue;
      const h = this.spotOk(x, z, 0.9, 1.0, 75);
      if (h === null) continue;
      pines.push([x, h - 0.1, z, 0.75 + R() * 0.8, R() * Math.PI * 2]);
    }
    const trunks1 = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);
    const pineMeshes = coneGeos.map(g => new THREE.InstancedMesh(g, pineMat, pines.length));
    pines.forEach(([x, y, z, s, r], i) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, r, 0); dummy.scale.set(s, s * (0.9 + (i % 5) * 0.06), s); dummy.updateMatrix();
      trunks1.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.33 + (R() - 0.5) * 0.06, 0.45 + R() * 0.15, 0.2 + R() * 0.08);
      for (const m of pineMeshes) { m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, col); }
      this.colliders.circle(x, z, 0.35 * s);
    });
    [trunks1, ...pineMeshes].forEach(m => { m.castShadow = shadows; finishInstanced(m); this.scene.add(m); });

    // ---- شجر مدور ----
    const roundGeo = jitterGeometry(new THREE.IcosahedronGeometry(1.8, 1), 0.5, 7); roundGeo.translate(0, 3.6, 0);
    const roundGeo2 = jitterGeometry(new THREE.IcosahedronGeometry(1.2, 1), 0.35, 8); roundGeo2.translate(0.9, 4.6, 0.3);
    const trunkGeo2 = new THREE.CylinderGeometry(0.2, 0.32, 3.2, 7); trunkGeo2.translate(0, 1.6, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: true });
    const rounds = [];
    for (let tries = 0; rounds.length < this.q.round && tries < this.q.round * 12; tries++) {
      const x = (R() * 2 - 1) * H, z = (R() * 2 - 1) * H;
      if (x < -330 && R() > 0.15) continue;
      const h = this.spotOk(x, z, 0.6, 1.0, 30);
      if (h === null) continue;
      rounds.push([x, h - 0.1, z, 0.75 + R() * 0.6, R() * Math.PI * 2]);
    }
    const trunks2 = new THREE.InstancedMesh(trunkGeo2, trunkMat, rounds.length);
    const leaves = new THREE.InstancedMesh(roundGeo, leafMat, rounds.length);
    const leaves2 = new THREE.InstancedMesh(roundGeo2, leafMat, rounds.length);
    rounds.forEach(([x, y, z, s, r], i) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, r, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
      trunks2.setMatrixAt(i, dummy.matrix); leaves.setMatrixAt(i, dummy.matrix); leaves2.setMatrixAt(i, dummy.matrix);
      const autumn = R() < 0.14;
      if (autumn) col.setHSL(0.06 + R() * 0.07, 0.75, 0.45); else col.setHSL(0.24 + R() * 0.1, 0.5 + R() * 0.2, 0.3 + R() * 0.1);
      leaves.setColorAt(i, col); leaves2.setColorAt(i, col.offsetHSL(0, 0, 0.04));
      this.colliders.circle(x, z, 0.4 * s);
    });
    [trunks2, leaves, leaves2].forEach(m => { m.castShadow = shadows; finishInstanced(m); this.scene.add(m); });

    // ---- صخور ----
    const rockGeo = jitterGeometry(new THREE.DodecahedronGeometry(1, 1), 0.35, 3);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, this.q.rocks);
    let rc = 0;
    for (let tries = 0; rc < this.q.rocks && tries < this.q.rocks * 10; tries++) {
      const x = (R() * 2 - 1) * H, z = (R() * 2 - 1) * H;
      const h = this.spotOk(x, z, 2.5, -2, 80);
      if (h === null) continue;
      const s = 0.4 + Math.pow(R(), 2) * 2.2;
      dummy.position.set(x, h - s * 0.3, z); dummy.rotation.set(R() * 3, R() * 3, R() * 3); dummy.scale.set(s * (0.8 + R() * 0.5), s * (0.6 + R() * 0.4), s * (0.8 + R() * 0.5)); dummy.updateMatrix();
      rocks.setMatrixAt(rc, dummy.matrix);
      col.setHSL(0.08, 0.05 + R() * 0.08, 0.35 + R() * 0.2); rocks.setColorAt(rc, col);
      if (s > 0.6) this.colliders.circle(x, z, s * 0.8);
      rc++;
    }
    rocks.count = rc; rocks.castShadow = shadows; rocks.receiveShadow = true; finishInstanced(rocks); this.scene.add(rocks);

    // ---- شجيرات ----
    const bushGeo = jitterGeometry(new THREE.IcosahedronGeometry(0.75, 1), 0.25, 11); bushGeo.translate(0, 0.4, 0);
    const bushes = new THREE.InstancedMesh(bushGeo, leafMat, this.q.bushes);
    let bc = 0;
    for (let tries = 0; bc < this.q.bushes && tries < this.q.bushes * 10; tries++) {
      const x = (R() * 2 - 1) * H, z = (R() * 2 - 1) * H;
      const h = this.spotOk(x, z, 0.6, 0.9, 35);
      if (h === null) continue;
      const s = 0.6 + R() * 0.9;
      dummy.position.set(x, h - 0.1, z); dummy.rotation.set(0, R() * 6, 0); dummy.scale.set(s, s * 0.75, s); dummy.updateMatrix();
      bushes.setMatrixAt(bc, dummy.matrix);
      col.setHSL(0.26 + R() * 0.08, 0.5, 0.25 + R() * 0.1); bushes.setColorAt(bc, col);
      bc++;
    }
    bushes.count = bc; bushes.castShadow = shadows; finishInstanced(bushes); this.scene.add(bushes);

    // ---- ورد ----
    const flowerGeo = new THREE.IcosahedronGeometry(0.11, 0); flowerGeo.translate(0, 0.22, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, emissive: '#111111' });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, this.q.flowers);
    const fc = ['#ff6fa8', '#ffd84d', '#ffffff', '#b57bff', '#ff5a4d', '#7fd0ff'];
    let fl = 0;
    for (let tries = 0; fl < this.q.flowers && tries < this.q.flowers * 8; tries++) {
      const cx0 = (R() * 2 - 1) * H, cz0 = (R() * 2 - 1) * H;
      const color = fc[Math.floor(R() * fc.length)];
      for (let k = 0; k < 6 && fl < this.q.flowers; k++) {
        const x = cx0 + (R() - 0.5) * 4, z = cz0 + (R() - 0.5) * 4;
        const h = this.spotOk(x, z, 0.5, 1.0, 30);
        if (h === null) continue;
        dummy.position.set(x, h, z); dummy.rotation.set(0, R() * 6, 0); dummy.scale.setScalar(0.7 + R() * 0.6); dummy.updateMatrix();
        flowers.setMatrixAt(fl, dummy.matrix); flowers.setColorAt(fl, col.set(color)); fl++;
      }
    }
    flowers.count = fl; finishInstanced(flowers); this.scene.add(flowers);

    // ---- عشب بيتحرك مع الهوا ----
    if (this.q.grassClusters > 0) {
      const blade = new THREE.ConeGeometry(0.05, 0.55, 3); blade.translate(0, 0.27, 0);
      const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
      const uTime = this.uTime;
      grassMat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 wpos = instanceMatrix[3];
            float sway = sin(uTime * 2.2 + wpos.x * 0.45 + wpos.z * 0.3) * 0.18 + sin(uTime * 3.7 + wpos.x) * 0.05;
            transformed.x += sway * position.y;
            transformed.z += sway * 0.5 * position.y;
          #endif`);
      };
      const total = this.q.grassClusters * 12;
      const grass = new THREE.InstancedMesh(blade, grassMat, total);
      let gc = 0;
      for (let c = 0; c < this.q.grassClusters * 3 && gc < total; c++) {
        const ang = R() * Math.PI * 2, rad = 320 + R() * 240;
        const cx0 = Math.cos(ang) * rad, cz0 = Math.sin(ang) * rad;
        if (this.spotOk(cx0, cz0, 0.5, 1.0, 25) === null) continue;
        for (let k = 0; k < 12 && gc < total; k++) {
          const x = cx0 + (R() - 0.5) * 2.2, z = cz0 + (R() - 0.5) * 2.2;
          dummy.position.set(x, S.heightAt(x, z) - 0.05, z);
          dummy.rotation.set((R() - 0.5) * 0.5, R() * 6, (R() - 0.5) * 0.5);
          dummy.scale.set(1, 0.6 + R() * 0.9, 1); dummy.updateMatrix();
          grass.setMatrixAt(gc, dummy.matrix);
          col.setHSL(0.22 + R() * 0.08, 0.55, 0.3 + R() * 0.15); grass.setColorAt(gc, col);
          gc++;
        }
      }
      grass.count = gc; finishInstanced(grass); this.scene.add(grass);
    }
  }

  buildClouds() {
    const R = rng(55);
    const n = 34 * 5;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, fog: false, emissive: '#ffffff', emissiveIntensity: 0.25 });
    const m = new THREE.InstancedMesh(geo, this.cloudMat, n);
    const dummy = new THREE.Object3D();
    let i = 0;
    for (let c = 0; c < 34; c++) {
      const a = R() * Math.PI * 2, r = 120 + R() * 650, y = 150 + R() * 60;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, base = 7 + R() * 8;
      for (let k = 0; k < 5; k++) {
        dummy.position.set(cx + (k - 2) * base * 0.9 + (R() - 0.5) * 4, y + (R() - 0.3) * base * 0.4, cz + (R() - 0.5) * base);
        const s = base * (0.7 + R() * 0.6) * (k === 2 ? 1.3 : 1);
        dummy.scale.set(s * 1.3, s * 0.6, s); dummy.updateMatrix(); m.setMatrixAt(i++, dummy.matrix);
      }
    }
    finishInstanced(m);
    m.frustumCulled = false;
    this.clouds = new THREE.Group(); this.clouds.add(m); this.scene.add(this.clouds);
  }

  buildFireflies() {
    const N = 140;
    const pos = new Float32Array(N * 3);
    this.ffSeeds = Array.from({ length: N }, () => [(Math.random() - 0.5) * 70, Math.random() * 3 + 0.4, (Math.random() - 0.5) * 70, Math.random() * 10]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = canvasTex(64, 64, (ctx) => {
      const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(0.3, 'rgba(255,240,120,0.6)'); gr.addColorStop(1, 'rgba(255,240,120,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
    });
    this.glowTex = tex;
    this.fireflies = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: 0.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.fireflies.frustumCulled = false;
    this.scene.add(this.fireflies);
  }

  // ================= الخريطة الصغيرة =================
  buildMinimap() {
    const N = 256, H = S.WORLD.HALF_SIZE;
    const c = document.createElement('canvas'); c.width = N; c.height = N;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(N, N);
    const col = new THREE.Color();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -H + (i + 0.5) / N * 2 * H, z = -H + (j + 0.5) / N * 2 * H;
      const h = S.heightAt(x, z);
      const sl = Math.hypot(S.heightAt(x + 1.5, z) - h, S.heightAt(x, z + 1.5) - h) / 1.5;
      if (h < S.WORLD.WATER_LEVEL) col.set('#2f86c2').lerp(C('#0f4b78'), Math.min(1, -h / 5));
      else this.colorAt(x, z, h, Math.min(1, sl * 0.7), col);
      const shadeF = 0.85 + Math.max(-0.25, Math.min(0.25, (S.heightAt(x - 1, z - 1) - h) * 0.3));
      const k = (j * N + i) * 4;
      // الألوان جوه الـ Color خطية؛ بنحولها sRGB للرسم
      const srgb = col.clone().convertLinearToSRGB();
      img.data[k] = Math.min(255, srgb.r * 255 * shadeF); img.data[k + 1] = Math.min(255, srgb.g * 255 * shadeF); img.data[k + 2] = Math.min(255, srgb.b * 255 * shadeF); img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    this.minimapImage = c;
  }

  // ================= الكريستالات =================
  addCrystal(c) {
    if (this.crystals.has(c.id)) return;
    if (!this._crystalGeo) {
      this._crystalGeo = new THREE.OctahedronGeometry(0.42, 0);
      this._crystalMat = new THREE.MeshStandardMaterial({ color: '#7ef9ff', emissive: '#22d3ee', emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.3, flatShading: true });
      this._glowMat = new THREE.SpriteMaterial({ map: this.glowTex, color: '#7ef9ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
    }
    const g = new THREE.Group();
    const m = new THREE.Mesh(this._crystalGeo, this._crystalMat); m.scale.set(1, 1.6, 1); m.castShadow = this.q.shadows;
    const glow = new THREE.Sprite(this._glowMat); glow.scale.set(2.4, 2.4, 1);
    g.add(m); g.add(glow);
    g.position.set(c.x, c.y, c.z);
    g.userData = { id: c.id, baseY: c.y, mesh: m, phase: Math.random() * 6 };
    this.scene.add(g);
    this.crystals.set(c.id, g);
  }
  removeCrystal(id) {
    const g = this.crystals.get(id);
    if (g) { this.scene.remove(g); this.crystals.delete(id); }
  }
  clearCrystals() { for (const id of [...this.crystals.keys()]) this.removeCrystal(id); }

  // ================= التحديث كل فريم =================
  update(dt, cycle, focus, camera) {
    this.time += dt;
    this.uTime.value = this.time;
    this.waterUniforms.uTime.value = this.time;

    // دورة الليل والنهار
    const ang = cycle * Math.PI * 2;
    const elev = Math.sin(ang) * 0.95 + 0.18;
    this.sunDir.set(Math.cos(ang), elev, 0.35).normalize();
    const sunY = this.sunDir.y;
    const day = smoothstep(-0.08, 0.3, sunY);
    const sunset = smoothstep(0.38, 0.0, Math.abs(sunY - 0.04)) * 0.85;
    this.night = 1 - day;
    const top = this.skyUniforms.uTop.value, hor = this.skyUniforms.uHor.value;
    top.copy(SKY.nightTop).lerp(SKY.dayTop, day).lerp(SKY.setTop, sunset * 0.5);
    hor.copy(SKY.nightHor).lerp(SKY.dayHor, day).lerp(SKY.setHor, sunset);
    this.skyUniforms.uSunDir.value.copy(this.sunDir);
    this.skyUniforms.uNight.value = this.night;
    this.scene.fog.color.copy(hor);

    if (!this._moon) this._moon = new THREE.Vector3();
    let lightDir = this.sunDir;
    if (sunY <= -0.02) { this._moon.copy(this.sunDir).negate(); this._moon.y = Math.max(0.35, this._moon.y); this._moon.normalize(); lightDir = this._moon; }
    this.sun.intensity = sunY > -0.02 ? 0.2 + day * 2.6 : 0.45;
    this.sun.color.set(sunY > -0.02 ? '#fff4e0' : '#9db4ff');
    if (sunY > -0.02) this.sun.color.lerp(K.orange, sunset * 0.7);
    this.hemi.intensity = (0.35 + day * 0.55) * (this.scene.environment ? 0.6 : 1);
    this.hemi.color.copy(hor).lerp(K.white, 0.3);
    this.hemi.groundColor.set('#3d4a2a').multiplyScalar(0.4 + day * 0.6);

    // الضل بيمشي ورا اللاعب
    const fx = Math.round(focus.x * 2) / 2, fz = Math.round(focus.z * 2) / 2;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + lightDir.x * 150, focus.y + lightDir.y * 150, fz + lightDir.z * 150);

    // المية
    this.waterUniforms.uSunDir.value.copy(lightDir);
    this.waterUniforms.uSunColor.value.set('#fff1d0').multiplyScalar(sunY > -0.02 ? day : 0.3);
    this.waterUniforms.uSky.value.copy(hor);
    this.waterUniforms.uDeep.value.set('#0d4a74').multiplyScalar(0.25 + day * 0.75);
    this.waterUniforms.uShallow.value.set('#2fa3b8').multiplyScalar(0.25 + day * 0.75);

    // أنوار الليل
    const n = this.night;
    this.windowMat.emissiveIntensity = n * 1.8;
    this.lampMat.emissiveIntensity = 0.2 + n * 3.5;
    for (const L of this.pointLights) L.intensity = n * 35;
    this.cloudMat.color.set('#ffffff').multiplyScalar(0.15 + day * 0.85).lerp(K.peach, sunset * 0.4);
    this.cloudMat.emissiveIntensity = 0.05 + day * 0.25;
    this.clouds.rotation.y += dt * 0.004;

    // السما تمشي مع الكاميرا
    this.sky.position.copy(camera.position);

    // النار
    const fl = 0.85 + Math.sin(this.time * 17) * 0.08 + Math.sin(this.time * 23) * 0.06;
    this.flames.forEach((f, i) => { f.scale.set(1, fl + i * 0.05 * Math.sin(this.time * 9 + i), 1); f.rotation.y = this.time * (1 + i); });
    if (this.fireLight) this.fireLight.intensity = 12 * fl + n * 10;

    // رذاذ النافورة
    const sp = this.spray;
    if (sp) {
    for (let i = 0; i < sp.seeds.length; i++) {
      const [a, ph, sv] = sp.seeds[i];
      const t = (this.time * 0.6 + ph) % 1;
      const r = t * 1.6 * sv;
      sp.attr.setXYZ(i, sp.x + Math.cos(a) * r, sp.y0 + t * 1.8 * sv - t * t * 3.2, sp.z + Math.sin(a) * r);
    }
    sp.attr.needsUpdate = true;
    }

    // اليراعات بالليل
    this.fireflies.material.opacity = Math.max(0, n - 0.3) * 1.4;
    this.fireflies.visible = n > 0.3;
    if (this.fireflies.visible) {
      const pa = this.fireflies.geometry.attributes.position;
      this.ffSeeds.forEach(([x, y, z, ph], i) => {
        const wx = focus.x + x + Math.sin(this.time * 0.3 + ph) * 3, wz = focus.z + z + Math.cos(this.time * 0.25 + ph) * 3;
        pa.setXYZ(i, wx, S.groundAt(wx, wz) + y + Math.sin(this.time + ph) * 0.4, wz);
      });
      pa.needsUpdate = true;
    }

    // الكريستالات
    for (const g of this.crystals.values()) {
      const u = g.userData;
      u.mesh.rotation.y += dt * 1.5;
      g.position.y = u.baseY + Math.sin(this.time * 2 + u.phase) * 0.18;
    }
    if (this.boat) { this.boat.position.y = 0.05 + Math.sin(this.time * 1.3) * 0.06; this.boat.rotation.z = Math.sin(this.time * 0.9) * 0.04; }
  }
}

function mat(color, rough = 0.6, metal = 0) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); }
