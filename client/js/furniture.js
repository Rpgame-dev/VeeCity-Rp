// موديلات الأثاث 3D
import * as THREE from 'three';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 16);
const SPH = new THREE.IcosahedronGeometry(1, 1);
const mc = new Map();
function M(c, r = 0.7, e) {
  const k = c + r + (e || '');
  let m = mc.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: r }); if (e) { m.emissive = new THREE.Color(e); m.emissiveIntensity = 0.8; } mc.set(k, m); }
  return m;
}
function b(g, geo, mat, x, y, z, sx, sy, sz) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}

// الحجم التقريبي لكل قطعة (للتصادم)
export const FURN_SIZE = { sofa: [2.2, 0.9], armchair: [1, 0.9], bed: [1.7, 2.2], table: [1.4, 0.9], chair: [0.5, 0.5], desk: [1.4, 0.7], tv: [1.6, 0.45], lamp: [0.4, 0.4], plant: [0.5, 0.5], rug: [2.4, 1.6], bookshelf: [1.4, 0.4], fridge: [0.8, 0.75], wardrobe: [1.6, 0.6] };

export function buildFurniture(item) {
  const g = new THREE.Group();
  const wood = M('#8a5a34'), dark = M('#3b2a1e'), fabric = M('#3f6ea8', 0.95), white = M('#f2f2f0', 0.5);
  switch (item) {
    case 'sofa':
      b(g, BOX, fabric, 0, 0.25, 0, 2.2, 0.4, 0.9); b(g, BOX, fabric, 0, 0.65, -0.35, 2.2, 0.5, 0.2);
      b(g, BOX, fabric, -1.0, 0.45, 0, 0.2, 0.4, 0.9); b(g, BOX, fabric, 1.0, 0.45, 0, 0.2, 0.4, 0.9);
      b(g, BOX, M('#e8d7a8', 0.95), -0.5, 0.5, -0.15, 0.6, 0.15, 0.5); b(g, BOX, M('#e8d7a8', 0.95), 0.5, 0.5, -0.15, 0.6, 0.15, 0.5); break;
    case 'armchair':
      b(g, BOX, M('#a0522d', 0.9), 0, 0.25, 0, 0.9, 0.4, 0.85); b(g, BOX, M('#a0522d', 0.9), 0, 0.7, -0.33, 0.9, 0.55, 0.2);
      b(g, BOX, M('#a0522d', 0.9), -0.4, 0.5, 0, 0.12, 0.35, 0.85); b(g, BOX, M('#a0522d', 0.9), 0.4, 0.5, 0, 0.12, 0.35, 0.85); break;
    case 'bed':
      b(g, BOX, wood, 0, 0.2, 0, 1.7, 0.3, 2.2); b(g, BOX, white, 0, 0.42, 0.05, 1.6, 0.18, 2.05);
      b(g, BOX, M('#c0392b', 0.95), 0, 0.53, 0.35, 1.62, 0.06, 1.3); b(g, BOX, white, -0.4, 0.58, -0.8, 0.6, 0.14, 0.35); b(g, BOX, white, 0.4, 0.58, -0.8, 0.6, 0.14, 0.35);
      b(g, BOX, wood, 0, 0.6, -1.08, 1.7, 0.9, 0.08); break;
    case 'table':
      b(g, BOX, wood, 0, 0.74, 0, 1.4, 0.06, 0.9); for (const [x, z] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) b(g, BOX, wood, x, 0.37, z, 0.06, 0.74, 0.06); break;
    case 'chair':
      b(g, BOX, wood, 0, 0.45, 0, 0.45, 0.05, 0.45); b(g, BOX, wood, 0, 0.75, -0.2, 0.45, 0.55, 0.05);
      for (const [x, z] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) b(g, BOX, wood, x, 0.22, z, 0.04, 0.45, 0.04); break;
    case 'desk':
      b(g, BOX, M('#ddd6c9'), 0, 0.75, 0, 1.4, 0.05, 0.7); b(g, BOX, M('#ddd6c9'), -0.55, 0.37, 0, 0.3, 0.74, 0.65); b(g, BOX, M('#ddd6c9'), 0.65, 0.37, 0, 0.05, 0.74, 0.65);
      b(g, BOX, M('#111111', 0.3, '#22344a'), 0.1, 1.05, -0.2, 0.6, 0.38, 0.04); b(g, BOX, dark, 0.1, 0.82, -0.2, 0.08, 0.1, 0.08); break;
    case 'tv':
      b(g, BOX, dark, 0, 0.25, 0, 1.6, 0.5, 0.45); b(g, BOX, M('#0a0a0a', 0.2, '#1b3a5c'), 0, 0.95, 0, 1.4, 0.8, 0.06); b(g, BOX, dark, 0, 0.53, 0, 0.3, 0.06, 0.2); break;
    case 'lamp':
      b(g, CYL, dark, 0, 0.02, 0, 0.18, 0.04, 0.18); b(g, CYL, dark, 0, 0.75, 0, 0.025, 1.5, 0.025); b(g, CYL, M('#fff1c9', 0.6, '#ffd27a'), 0, 1.5, 0, 0.22, 0.3, 0.22); break;
    case 'plant':
      b(g, CYL, M('#b5562e'), 0, 0.2, 0, 0.22, 0.4, 0.22); b(g, SPH, M('#3f8a2e', 0.8), 0, 0.7, 0, 0.35, 0.45, 0.35); b(g, SPH, M('#4f9a3a', 0.8), 0.12, 0.95, 0.05, 0.2, 0.25, 0.2); break;
    case 'rug':
      b(g, BOX, M('#8e2b3b', 0.95), 0, 0.012, 0, 2.4, 0.02, 1.6); b(g, BOX, M('#d4af37', 0.95), 0, 0.014, 0, 2.0, 0.02, 1.2); b(g, BOX, M('#8e2b3b', 0.95), 0, 0.016, 0, 1.6, 0.02, 0.8); break;
    case 'bookshelf': {
      b(g, BOX, wood, 0, 0.9, 0, 1.4, 1.8, 0.4);
      const cols = ['#c0392b', '#2980b9', '#27ae60', '#f1c40f', '#8e44ad', '#ecf0f1'];
      for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) b(g, BOX, M(cols[(r * 3 + k) % 6]), -0.55 + k * 0.18, 0.28 + r * 0.42, 0.06, 0.12, 0.3, 0.28);
      break;
    }
    case 'fridge':
      b(g, BOX, M('#e8ecef', 0.35), 0, 0.9, 0, 0.8, 1.8, 0.75); b(g, BOX, M('#cfd6dc', 0.3), 0.3, 1.2, 0.38, 0.04, 0.5, 0.04); b(g, BOX, M('#cfd6dc', 0.3), 0, 1.25, 0.376, 0.78, 0.02, 0.01); break;
    case 'wardrobe':
      b(g, BOX, wood, 0, 1.05, 0, 1.6, 2.1, 0.6); b(g, BOX, dark, 0, 1.05, 0.301, 0.02, 2.0, 0.01); b(g, BOX, M('#d4af37', 0.3), -0.1, 1.1, 0.31, 0.03, 0.2, 0.03); b(g, BOX, M('#d4af37', 0.3), 0.1, 1.1, 0.31, 0.03, 0.2, 0.03); break;
    default: b(g, BOX, wood, 0, 0.3, 0, 0.6, 0.6, 0.6);
  }
  g.userData.item = item;
  return g;
}
