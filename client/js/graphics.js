// الجرافيك المتقدم: انعكاسات السما على العربيات والإزاز، توهج الأنوار بالليل، وتحميل موديلات 3D حقيقية
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

export class Graphics {
  constructor(renderer, scene, camera, world, q) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.world = world; this.q = q;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envTimer = 999;
    this.envRT = null;
    this.hdri = null;
    // مشهد صغير فيه السما بس، بنصوّره عشان نعمل منه انعكاسات
    this.envScene = new THREE.Scene();
    this.envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), world.sky.material);
    this.envScene.add(this.envSky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 24), new THREE.MeshBasicMaterial({ color: '#3a3a36' }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
    this.envGround = ground;
    this.envScene.add(ground);
    this.composer = null;
    if (q.bloom) {
      try {
        const size = renderer.getSize(new THREE.Vector2());
        const pr = renderer.getPixelRatio();
        const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: q.antialias ? 4 : 0 });
        this.composer = new EffectComposer(renderer, rt);
        this.composer.setPixelRatio(pr);
        this.composer.setSize(size.x, size.y);
        this.composer.addPass(new RenderPass(scene, camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.3, 0.45, 0.88);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
      } catch (e) { console.warn('bloom disabled', e); this.composer = null; }
    }
  }

  resize(w, h) { if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); } }

  setHdri(tex) {
    if (this.envRT) { this.envRT.dispose(); this.envRT = null; }
    this.hdri = this.pmrem.fromEquirectangular(tex);
    this.scene.environment = this.hdri.texture;
    tex.dispose();
  }

  update(dt, night) {
    const day = 1 - night;
    if (!this.hdri) {
      this.envTimer += dt;
      if (this.envTimer > 20) {
        this.envTimer = 0;
        this.envGround.material.color.set('#3a3a36').multiplyScalar(0.25 + day * 0.75);
        const rt = this.pmrem.fromScene(this.envScene, 0.03);
        if (this.envRT) this.envRT.dispose();
        this.envRT = rt;
        this.scene.environment = rt.texture;
      }
    }
    this.scene.environmentIntensity = 0.25 + day * 0.6;
    if (this.bloom) this.bloom.strength = 0.18 + night * 0.55;
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

// ======================= موديلات حقيقية (اختياري) =======================
// بيقرا client/assets/manifest.json لو موجود. لو مش موجود اللعبة بتستخدم الموديلات المبنية بالكود.
export const ASSETS = { cars: {}, characters: {}, ready: false };

export async function loadAssets(onProgress) {
  let manifest;
  try {
    const r = await fetch('assets/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return ASSETS;
    manifest = await r.json();
  } catch (e) { return ASSETS; }
  const loader = new GLTFLoader();
  const jobs = [];
  for (const [model, cfg0] of Object.entries(manifest.cars || {})) {
    const cfg = typeof cfg0 === 'string' ? { file: cfg0 } : cfg0;
    jobs.push(new Promise((resolve) => {
      loader.load('assets/' + cfg.file, (gltf) => {
        ASSETS.cars[model] = prepareCar(gltf.scene, cfg);
        if (onProgress) onProgress(model);
        resolve();
      }, undefined, (err) => { console.warn('model failed', cfg.file, err); resolve(); });
    }));
  }
  // شخصيات بشرية حقيقية (glb فيه هيكل عظمي + حركات)
  for (const [body, cfg0] of Object.entries(manifest.characters || {})) {
    const cfg = typeof cfg0 === 'string' ? { file: cfg0 } : cfg0;
    jobs.push((async () => {
      try {
        const gltf = await loader.loadAsync('assets/' + cfg.file);
        const clips = [...gltf.animations];
        for (const f of cfg.anims || []) {
          try { const ag = await loader.loadAsync('assets/' + (typeof f === 'string' ? f : f.file)); ag.animations.forEach((c, i) => { if (typeof f === 'object' && f.name) c.name = f.name + (i ? i : ''); else if (!/idle|walk|run|jump|dance|sit|wave|swim|die|down|drive/i.test(c.name)) c.name = f; clips.push(c); }); } catch (e) { console.warn('anim failed', f); }
        }
        ASSETS.characters[body] = prepareCharacter(gltf.scene, clips, cfg);
        if (onProgress) onProgress(body);
      } catch (e) { console.warn('character failed', cfg.file, e); }
    })());
  }
  if (manifest.hdri) {
    jobs.push(new Promise((resolve) => {
      new RGBELoader().load('assets/' + manifest.hdri, (tex) => { tex.mapping = THREE.EquirectangularReflectionMapping; ASSETS.hdri = tex; resolve(); }, undefined, () => resolve());
    }));
  }
  await Promise.all(jobs);
  ASSETS.ready = true;
  return ASSETS;
}

// تجهيز موديل العربية: نظبط الحجم والاتجاه ونلاقي العجل والبويه
function prepareCar(root, cfg) {
  const holder = new THREE.Group();
  root.rotation.y = (cfg.rotateY || 0) * Math.PI / 180;
  holder.add(root);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const length = cfg.length || 4.5;
  const s = length / Math.max(size.z, size.x, 0.001);
  root.scale.multiplyScalar(s);
  holder.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(holder);
  const c = box2.getCenter(new THREE.Vector3());
  root.position.x -= c.x; root.position.z -= c.z; root.position.y -= box2.min.y;
  const paintRe = new RegExp(cfg.paint || 'paint|body|car_?paint|carpaint|exterior', 'i');
  root.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material && paintRe.test(o.material.name || '')) o.userData.paint = true; }
  });
  return { template: holder, cfg };
}

export function cloneCar(model, color) {
  const a = ASSETS.cars[model];
  if (!a) return null;
  const g = a.template.clone(true);
  const wheels = [];
  const wheelRe = new RegExp(a.cfg.wheels || 'wheel|tire|tyre|rim', 'i');
  g.traverse(o => {
    if (o.isMesh && o.userData.paint) { o.material = o.material.clone(); o.material.color.set(color); }
    if (wheelRe.test(o.name || '') && !wheels.some(w => isAncestor(w.g, o))) wheels.push({ g: o, r: a.cfg.wheelRadius || 0.35 });
  });
  return { group: g, wheels, cfg: a.cfg };
}
function isAncestor(a, b) { let p = b.parent; while (p) { if (p === a) return true; p = p.parent; } return false; }

function prepareCharacter(root, animations, cfg) {
  const holder = new THREE.Group();
  root.rotation.y = (cfg.rotateY || 0) * Math.PI / 180;
  holder.add(root);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const s = (cfg.height || 1.75) / Math.max(size.y, 0.001);
  root.scale.multiplyScalar(s);
  holder.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(holder);
  root.position.y -= b2.min.y;
  return { template: holder, animations, cfg };
}
