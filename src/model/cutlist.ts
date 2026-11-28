import type { Config } from './types';
import { buildModel, ROLE_LABELS, type Material, type Model, type PartRole } from './geometry';
import { getFinish } from './catalog';

export interface CutRow {
  ref: string;
  designation: string;
  material: string;
  length: number; // sens du fil / plus grande cote
  width: number;
  thickness: number;
  qty: number;
}

export interface CutList {
  rows: CutRow[];
  hardware: Model['hardware'];
  /** Surface de panneau par matière (m²), hors chutes. */
  areas: { material: string; m2: number }[];
}

const materialName = (c: Config, m: Material, t: number) => {
  switch (m) {
    case 'carcass':
      return `${getFinish(c.finishes.carcass).name} ${t} mm`;
    case 'fronts':
      return `${getFinish(c.finishes.fronts).name} ${t} mm`;
    case 'drawerBox':
      return 'Mélaminé blanc 16 mm (caisson tiroir)';
    case 'back':
      return 'Panneau de fond 8 mm';
  }
};

const ORDER: PartRole[] = [
  'montant', 'dessus', 'dessous', 'tablette-fixe', 'tablette', 'socle', 'fond',
  'porte', 'facade-tiroir', 'tiroir-cote', 'tiroir-face', 'tiroir-fond',
];

const round = (v: number) => Math.round(v * 10) / 10;

/** Fiche de débit : regroupe les pièces identiques (même rôle, matière et cotes). */
export function buildCutList(c: Config): CutList {
  const model = buildModel(c);
  const map = new Map<string, CutRow & { order: number }>();
  for (const p of model.parts) {
    const dims = [...p.size].map(round).sort((a, b) => b - a);
    const [length, width, thickness] = dims;
    const material = materialName(c, p.material, thickness);
    const key = `${p.role}|${material}|${length}|${width}|${thickness}`;
    const row = map.get(key);
    if (row) row.qty++;
    else
      map.set(key, {
        ref: '',
        designation: ROLE_LABELS[p.role],
        material,
        length,
        width,
        thickness,
        qty: 1,
        order: ORDER.indexOf(p.role),
      });
  }
  const rows = [...map.values()]
    .sort((a, b) => a.order - b.order || b.length - a.length)
    .map(({ order: _o, ...r }, i) => ({ ...r, ref: `P${String(i + 1).padStart(2, '0')}` }));

  const areaMap = new Map<string, number>();
  rows.forEach((r) => areaMap.set(r.material, (areaMap.get(r.material) ?? 0) + (r.length * r.width * r.qty) / 1e6));
  const areas = [...areaMap].map(([material, m2]) => ({ material, m2: Math.round(m2 * 100) / 100 }));

  return { rows, hardware: model.hardware, areas };
}

/** Export CSV compatible Excel FR (séparateur « ; »). */
export function cutListToCsv(c: Config, list: CutList): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    [`Projet : ${c.name}`],
    [`Niche L×H×P : ${c.niche.width} × ${c.niche.height} × ${c.niche.depth} mm`],
    [],
    ['Réf', 'Désignation', 'Matière', 'Longueur', 'Largeur', 'Épaisseur', 'Qté'],
    ...list.rows.map((r) => [r.ref, r.designation, r.material, r.length, r.width, r.thickness, r.qty]),
    [],
    ['Quincaillerie', 'Qté'],
    ...list.hardware.map((h) => [h.label, h.qty]),
  ];
  return '﻿' + lines.map((l) => l.map(esc).join(';')).join('\r\n');
}
