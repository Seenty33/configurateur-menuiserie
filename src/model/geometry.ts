import type { Config } from './types';
import { interiorHeight, outer } from './layout';

/**
 * Repère (mm) : x vers la droite depuis le flanc gauche du meuble,
 * y vers le haut depuis le sol, z vers l'avant depuis le mur du fond.
 */
export type Vec3 = [number, number, number];

export type PartRole =
  | 'montant'
  | 'dessus'
  | 'dessous'
  | 'tablette-fixe'
  | 'tablette'
  | 'socle'
  | 'fond'
  | 'porte'
  | 'facade-tiroir'
  | 'tiroir-cote'
  | 'tiroir-face'
  | 'tiroir-fond';

export const ROLE_LABELS: Record<PartRole, string> = {
  montant: 'Montant',
  dessus: 'Dessus',
  dessous: 'Dessous',
  'tablette-fixe': 'Tablette fixe',
  tablette: 'Tablette réglable',
  socle: 'Plinthe',
  fond: 'Fond',
  porte: 'Porte',
  'facade-tiroir': 'Façade tiroir',
  'tiroir-cote': 'Côté de tiroir',
  'tiroir-face': 'Face / arrière de tiroir',
  'tiroir-fond': 'Fond de tiroir',
};

export type Material = 'carcass' | 'fronts' | 'drawerBox' | 'back';

/** Groupe mobile : porte (rotation sur charnières) ou tiroir (translation). */
export type Motion =
  | { kind: 'door'; id: string; hinge: 'left' | 'right'; pivot: Vec3 }
  | { kind: 'drawer'; id: string; travel: number };

export interface Part {
  role: PartRole;
  material: Material;
  /** Dimensions de la pièce suivant x, y, z. */
  size: Vec3;
  /** Centre de la pièce. */
  pos: Vec3;
  column?: number;
  zone?: number;
  motion?: Motion;
  /** Ajoute une poignée sur cette pièce. */
  handle?: boolean;
}

export interface Rod {
  column: number;
  zone: number;
  length: number;
  pos: Vec3;
}

export interface Hardware {
  ref: string;
  label: string;
  qty: number;
}

export interface Model {
  outer: { width: number; height: number; depth: number };
  parts: Part[];
  rods: Rod[];
  hardware: Hardware[];
  /** Emprise de chaque colonne (pour la sélection en 3D). */
  columns: { x: number; width: number; zones: { y: number; height: number }[] }[];
}

const BACK_T = 8;
const BACK_INSET = 10; // distance de la rainure de fond au chant arrière
const GAP = 3; // jeu entre façades
const DRAWER_BOX_T = 16;
const SLIDE_CLEARANCE = 13; // par côté
const INTERIOR_DRAWER_SETBACK = 25;

const hingesFor = (h: number) => (h <= 900 ? 2 : h <= 1600 ? 3 : h <= 2000 ? 4 : 5);

export function buildModel(c: Config): Model {
  const o = outer(c);
  const t = c.thickness;
  const D = o.depth;
  const Hi = interiorHeight(c);
  const yBottom = c.plinth; // dessous du panneau bas
  const yInt = c.plinth + t; // début de l'intérieur
  const backZ = c.backPanel ? BACK_INSET + BACK_T : 0; // devant du fond
  const parts: Part[] = [];
  const rods: Rod[] = [];
  const hw = new Map<string, Hardware>();
  const addHw = (ref: string, label: string, qty: number) => {
    const h = hw.get(ref);
    if (h) h.qty += qty;
    else hw.set(ref, { ref, label, qty });
  };
  const columnsOut: Model['columns'] = [];

  let x = 0;
  // Premier montant
  parts.push({ role: 'montant', material: 'carcass', size: [t, o.height, D], pos: [t / 2, o.height / 2, D / 2] });
  x = t;

  c.columns.forEach((col, ci) => {
    const w = col.width;
    const cx = x + w / 2;
    const hasDoor = col.door !== 'aucune';
    const zonesOut: { y: number; height: number }[] = [];

    // Dessous, dessus, plinthe, fond
    parts.push({ role: 'dessous', material: 'carcass', size: [w, t, D], pos: [cx, yBottom + t / 2, D / 2], column: ci });
    parts.push({ role: 'dessus', material: 'carcass', size: [w, t, D], pos: [cx, o.height - t / 2, D / 2], column: ci });
    if (c.plinth > 0) {
      parts.push({ role: 'socle', material: 'carcass', size: [w, c.plinth, t], pos: [cx, c.plinth / 2, D - 30 - t / 2], column: ci });
    }
    if (c.backPanel) {
      // Fond engagé de 8 mm dans les rainures de chaque côté
      parts.push({
        role: 'fond',
        material: 'back',
        size: [w + 16, Hi + 16, BACK_T],
        pos: [cx, yInt + Hi / 2, BACK_INSET + BACK_T / 2],
        column: ci,
      });
    }

    // Zones du bas vers le haut
    let y = yInt;
    col.zones.forEach((z, zi) => {
      const zTop = y + z.height;
      zonesOut.push({ y, height: z.height });
      const shelfDepth = D - backZ;

      if (z.kind === 'etageres' && z.shelves > 0) {
        const pitch = (z.height - z.shelves * t) / (z.shelves + 1);
        for (let s = 0; s < z.shelves; s++) {
          const sy = y + pitch * (s + 1) + t * s + t / 2;
          parts.push({
            role: 'tablette',
            material: 'carcass',
            size: [w - 2, t, shelfDepth - 20],
            pos: [cx, sy, backZ + (shelfDepth - 20) / 2],
            column: ci,
            zone: zi,
          });
        }
        addHw('TAQ-5', 'Taquet d’étagère Ø5', 4 * z.shelves);
      }

      if (z.kind === 'penderie') {
        rods.push({ column: ci, zone: zi, length: w - 2, pos: [cx, zTop - 60, backZ + shelfDepth / 2] });
        addHw('TRG', 'Tringle ovale alu (à couper)', 1);
        addHw('SUP-TRG', 'Support de tringle', 2);
      }

      if (z.kind === 'tiroirs' && z.drawers > 0) {
        const n = z.drawers;
        const frontH = (z.height - GAP * (n + 1)) / n;
        const available = shelfDepth - t - (hasDoor ? INTERIOR_DRAWER_SETBACK : 0) - 10;
        const slide = Math.max(250, Math.min(600, Math.floor(available / 50) * 50));
        const frontZ = hasDoor ? D - INTERIOR_DRAWER_SETBACK - t / 2 : D - t / 2;
        const boxW = w - 2 * SLIDE_CLEARANCE;
        const boxH = Math.max(60, frontH - 40);
        for (let d = 0; d < n; d++) {
          const fy = y + GAP + d * (frontH + GAP) + frontH / 2;
          const id = `drawer-${ci}-${zi}-${d}`;
          const motion: Motion = { kind: 'drawer', id, travel: slide * 0.75 };
          parts.push({
            role: 'facade-tiroir',
            material: 'fronts',
            size: [w - 2 * GAP, frontH, t],
            pos: [cx, fy, frontZ],
            column: ci,
            zone: zi,
            motion,
            handle: !hasDoor,
          });
          const boxBack = frontZ - t / 2 - slide;
          const by = fy - frontH / 2 + 15 + boxH / 2;
          const sideZ = boxBack + slide / 2;
          parts.push(
            { role: 'tiroir-cote', material: 'drawerBox', size: [DRAWER_BOX_T, boxH, slide], pos: [cx - boxW / 2 + DRAWER_BOX_T / 2, by, sideZ], column: ci, zone: zi, motion },
            { role: 'tiroir-cote', material: 'drawerBox', size: [DRAWER_BOX_T, boxH, slide], pos: [cx + boxW / 2 - DRAWER_BOX_T / 2, by, sideZ], column: ci, zone: zi, motion },
            { role: 'tiroir-face', material: 'drawerBox', size: [boxW - 2 * DRAWER_BOX_T, boxH, DRAWER_BOX_T], pos: [cx, by, boxBack + DRAWER_BOX_T / 2], column: ci, zone: zi, motion },
            { role: 'tiroir-face', material: 'drawerBox', size: [boxW - 2 * DRAWER_BOX_T, boxH, DRAWER_BOX_T], pos: [cx, by, frontZ - t / 2 - DRAWER_BOX_T / 2], column: ci, zone: zi, motion },
            { role: 'tiroir-fond', material: 'back', size: [boxW - 2 * DRAWER_BOX_T + 16, BACK_T, slide - 2 * DRAWER_BOX_T + 16], pos: [cx, by - boxH / 2 + 12, sideZ], column: ci, zone: zi, motion },
          );
        }
        addHw(`COUL-${slide}`, `Paire de coulisses à sortie totale ${slide} mm`, n);
      }

      y = zTop;
      // Tablette fixe entre deux zones
      if (zi < col.zones.length - 1) {
        parts.push({
          role: 'tablette-fixe',
          material: 'carcass',
          size: [w, t, shelfDepth],
          pos: [cx, y + t / 2, backZ + shelfDepth / 2],
          column: ci,
          zone: zi,
        });
        y += t;
      }
    });

    // Portes en applique
    if (hasDoor) {
      const doorH = o.height - yBottom - GAP;
      const doorY = yBottom + GAP / 2 + doorH / 2;
      const z = D + t / 2 + 2;
      const span = w + t - GAP; // recouvre la moitié de chaque montant
      const leaves: { width: number; cx: number; hinge: 'left' | 'right' }[] =
        col.door === 'double'
          ? [
              { width: span / 2 - GAP / 2, cx: cx - span / 4 - GAP / 4, hinge: 'left' },
              { width: span / 2 - GAP / 2, cx: cx + span / 4 + GAP / 4, hinge: 'right' },
            ]
          : [{ width: span, cx, hinge: col.door === 'gauche' ? 'left' : 'right' }];
      leaves.forEach((leaf, li) => {
        const pivotX = leaf.hinge === 'left' ? leaf.cx - leaf.width / 2 : leaf.cx + leaf.width / 2;
        parts.push({
          role: 'porte',
          material: 'fronts',
          size: [leaf.width, doorH, t],
          pos: [leaf.cx, doorY, z],
          column: ci,
          motion: { kind: 'door', id: `door-${ci}-${li}`, hinge: leaf.hinge, pivot: [pivotX, doorY, z - t / 2] },
          handle: true,
        });
        addHw('CHARN-110', 'Charnière invisible 110° (applique)', hingesFor(doorH));
      });
    }

    columnsOut.push({ x, width: w, zones: zonesOut });
    x += w;
    parts.push({ role: 'montant', material: 'carcass', size: [t, o.height, D], pos: [x + t / 2, o.height / 2, D / 2] });
    x += t;
  });

  if (c.finishes.handle !== 'aucune' && c.finishes.handle !== 'prise-main') {
    const n = parts.filter((p) => p.handle).length;
    if (n) addHw(`POIG-${c.finishes.handle}`, c.finishes.handle === 'barre' ? 'Poignée barre' : 'Bouton de meuble', n);
  }
  if (c.finishes.handle === 'aucune') {
    const n = parts.filter((p) => p.handle).length;
    if (n) addHw('PUSH', 'Poussoir push-lack', n);
  }
  if (c.fitGap > 0) addHw('FIL', 'Fileur de finition à ajuster sur chantier', 3);

  return { outer: o, parts, rods, hardware: [...hw.values()], columns: columnsOut };
}
