import * as THREE from 'three';
import { getFinish } from '../model/catalog';

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** Texture de veinage générée en canvas (aucun fichier image à charger). */
function grainTexture(base: string): THREE.Texture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const x0 = rnd() * size;
    const amp = 2 + rnd() * 10;
    const freq = 0.004 + rnd() * 0.01;
    const dark = rnd() > 0.35;
    ctx.strokeStyle = dark ? `rgba(40,20,5,${0.04 + rnd() * 0.1})` : `rgba(255,240,220,${0.03 + rnd() * 0.06})`;
    ctx.lineWidth = 0.6 + rnd() * 2.2;
    ctx.beginPath();
    for (let y = 0; y <= size; y += 8) {
      const x = x0 + Math.sin(y * freq + i) * amp;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function finishMaterial(id: string): THREE.MeshStandardMaterial {
  const hit = cache.get(id);
  if (hit) return hit;
  const f = getFinish(id);
  const mat = new THREE.MeshStandardMaterial({
    color: f.grain ? '#ffffff' : f.color,
    map: f.grain ? grainTexture(f.color) : null,
    roughness: f.roughness,
    metalness: 0,
  });
  cache.set(id, mat);
  return mat;
}

export const drawerBoxMaterial = new THREE.MeshStandardMaterial({ color: '#efede8', roughness: 0.8 });
export const backMaterial = (id: string) => finishMaterial(id);
export const metalMaterial = new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.85, roughness: 0.3 });
export const darkMetalMaterial = new THREE.MeshStandardMaterial({ color: '#2a2a2c', metalness: 0.6, roughness: 0.4 });
