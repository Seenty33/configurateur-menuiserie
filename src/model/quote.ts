import type { Config } from './types';
import { buildModel, type Part } from './geometry';
import { FINISHES, getFinish } from './catalog';
import { outer } from './layout';

/** Grille tarifaire de l'atelier (HT), modifiable dans l'atelier. Valeurs indicatives. */
export interface Tarifs {
  /** Prix au m² par finition (fourniture + usinage), clé = id du catalogue. */
  materials: Record<string, number>;
  back: number; // €/m² panneau de fond 8 mm
  drawerBox: number; // €/m² caisson de tiroir 16 mm
  waste: number; // % de chutes ajouté aux surfaces
  /** Prix unitaire de quincaillerie, clé = préfixe de référence (TAQ, COUL, CHARN…). */
  hardware: Record<string, number>;
  hourlyRate: number;
  minutesPerPart: number;
  minutesPerDrawer: number;
  minutesPerDoor: number;
  delivery: number;
  installBase: number;
  installPerMeter: number;
  vatRate: number;
  validityDays: number;
  depositPct: number;
  company: { name: string; address: string; phone: string; email: string; siret: string };
}

const FAMILY_PRICE = { 'Mélaminé': 38, 'Bois plaqué': 95, 'Laqué': 150 } as const;

export const DEFAULT_TARIFS: Tarifs = {
  materials: Object.fromEntries(FINISHES.map((f) => [f.id, FAMILY_PRICE[f.family]])),
  back: 14,
  drawerBox: 30,
  waste: 15,
  hardware: { TAQ: 0.3, TRG: 12, SUP: 3, COUL: 28, CHARN: 6, POIG: 9, PUSH: 7, FIL: 25 },
  hourlyRate: 55,
  minutesPerPart: 10,
  minutesPerDrawer: 35,
  minutesPerDoor: 20,
  delivery: 90,
  installBase: 150,
  installPerMeter: 120,
  vatRate: 20,
  validityDays: 30,
  depositPct: 40,
  company: { name: 'Votre atelier', address: '', phone: '', email: '', siret: '' },
};

export const HARDWARE_LABELS: Record<string, string> = {
  TAQ: 'Taquets d’étagère',
  TRG: 'Tringles de penderie',
  SUP: 'Supports de tringle',
  COUL: 'Paires de coulisses',
  CHARN: 'Charnières',
  POIG: 'Poignées / boutons',
  PUSH: 'Poussoirs',
  FIL: 'Fileurs de finition',
};

export interface QuoteLine {
  label: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

export interface Quote {
  lines: QuoteLine[];
  discountPct: number;
  vatRate: number;
  validityDays: number;
  depositPct: number;
  notes: string;
  totals: Totals;
  updatedAt?: Date;
}

export interface Totals {
  ht: number;
  discount: number;
  netHt: number;
  vat: number;
  ttc: number;
  deposit: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function computeTotals(lines: QuoteLine[], discountPct: number, vatRate: number, depositPct: number): Totals {
  const ht = r2(lines.reduce((a, l) => a + r2(l.qty * l.unitPrice), 0));
  const discount = r2((ht * discountPct) / 100);
  const netHt = r2(ht - discount);
  const vat = r2((netHt * vatRate) / 100);
  const ttc = r2(netHt + vat);
  return { ht, discount, netHt, vat, ttc, deposit: r2((ttc * depositPct) / 100) };
}

const area = (p: Part) => {
  const [a, b] = [...p.size].sort((x, y) => y - x);
  return (a * b) / 1e6;
};

/** Devis calculé à partir du modèle (mêmes pièces que la 3D et la fiche de débit). */
export function buildQuote(c: Config, t: Tarifs): Quote {
  const model = buildModel(c);
  const lines: QuoteLine[] = [];
  const wasteK = 1 + t.waste / 100;

  const surfaces = new Map<string, { label: string; m2: number; price: number }>();
  const add = (key: string, label: string, m2: number, price: number) => {
    const s = surfaces.get(key) ?? { label, m2: 0, price };
    s.m2 += m2;
    surfaces.set(key, s);
  };
  for (const p of model.parts) {
    if (p.material === 'carcass' || p.material === 'fronts') {
      const id = p.material === 'carcass' ? c.finishes.carcass : c.finishes.fronts;
      add(`f:${id}`, `Panneaux ${getFinish(id).name} ${c.thickness} mm`, area(p), t.materials[id] ?? 0);
    } else if (p.material === 'back') {
      add('back', 'Panneaux de fond 8 mm', area(p), t.back);
    } else {
      add('box', 'Caissons de tiroirs 16 mm', area(p), t.drawerBox);
    }
  }
  for (const s of surfaces.values()) {
    lines.push({ label: `${s.label} (chutes ${t.waste} % incluses)`, qty: r2(s.m2 * wasteK), unit: 'm²', unitPrice: s.price });
  }

  const hw = new Map<string, number>();
  for (const h of model.hardware) {
    const key = h.ref.split('-')[0];
    hw.set(key, (hw.get(key) ?? 0) + h.qty);
  }
  for (const [key, qty] of hw) {
    lines.push({ label: HARDWARE_LABELS[key] ?? key, qty, unit: 'u', unitPrice: t.hardware[key] ?? 0 });
  }

  const drawers = model.parts.filter((p) => p.role === 'facade-tiroir').length;
  const doors = model.parts.filter((p) => p.role === 'porte').length;
  const minutes = model.parts.length * t.minutesPerPart + drawers * t.minutesPerDrawer + doors * t.minutesPerDoor;
  lines.push({ label: 'Fabrication et assemblage en atelier', qty: Math.ceil(minutes / 30) / 2, unit: 'h', unitPrice: t.hourlyRate });

  const meters = outer(c).width / 1000;
  if (t.delivery > 0) lines.push({ label: 'Livraison', qty: 1, unit: 'forfait', unitPrice: t.delivery });
  lines.push({ label: `Pose sur site (${meters.toFixed(2)} m linéaires)`, qty: 1, unit: 'forfait', unitPrice: r2(t.installBase + t.installPerMeter * meters) });

  return {
    lines,
    discountPct: 0,
    vatRate: t.vatRate,
    validityDays: t.validityDays,
    depositPct: t.depositPct,
    notes: '',
    totals: computeTotals(lines, 0, t.vatRate, t.depositPct),
  };
}

export const euro = (v: number) => v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
