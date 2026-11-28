import type { HandleKind, ZoneKind } from './types';

export interface Finish {
  id: string;
  name: string;
  family: 'Mélaminé' | 'Bois plaqué' | 'Laqué';
  color: string;
  /** Présence d'un veinage bois dans le rendu. */
  grain: boolean;
  roughness: number;
  /** Description anglaise utilisée pour le rendu IA. */
  en: string;
}

export const FINISHES: Finish[] = [
  { id: 'mela-blanc', name: 'Blanc perle', family: 'Mélaminé', color: '#f2f0eb', grain: false, roughness: 0.7, en: 'matte pearl white melamine' },
  { id: 'mela-gris', name: 'Gris galet', family: 'Mélaminé', color: '#a7a39b', grain: false, roughness: 0.7, en: 'pebble grey matte melamine' },
  { id: 'mela-anthracite', name: 'Anthracite', family: 'Mélaminé', color: '#3d3f42', grain: false, roughness: 0.65, en: 'anthracite dark grey matte melamine' },
  { id: 'mela-chene-clair', name: 'Chêne naturel', family: 'Mélaminé', color: '#c9a27a', grain: true, roughness: 0.75, en: 'natural light oak wood-effect melamine' },
  { id: 'plaque-chene', name: 'Chêne plaqué huilé', family: 'Bois plaqué', color: '#b98b5e', grain: true, roughness: 0.6, en: 'oiled natural oak wood veneer' },
  { id: 'plaque-noyer', name: 'Noyer plaqué', family: 'Bois plaqué', color: '#6b4630', grain: true, roughness: 0.55, en: 'dark walnut wood veneer' },
  { id: 'plaque-frene', name: 'Frêne blanchi', family: 'Bois plaqué', color: '#ddd0bd', grain: true, roughness: 0.6, en: 'whitewashed ash wood veneer' },
  { id: 'laque-sauge', name: 'Laqué vert sauge', family: 'Laqué', color: '#9aa68e', grain: false, roughness: 0.35, en: 'sage green satin lacquer' },
  { id: 'laque-terracotta', name: 'Laqué terracotta', family: 'Laqué', color: '#b4674a', grain: false, roughness: 0.35, en: 'terracotta satin lacquer' },
  { id: 'laque-bleu', name: 'Laqué bleu nuit', family: 'Laqué', color: '#2c3a52', grain: false, roughness: 0.3, en: 'midnight blue satin lacquer' },
  { id: 'laque-noir', name: 'Laqué noir mat', family: 'Laqué', color: '#1d1d1f', grain: false, roughness: 0.5, en: 'matte black lacquer' },
];

export const getFinish = (id: string): Finish => FINISHES.find((f) => f.id === id) ?? FINISHES[0];

export const ZONE_LABELS: Record<ZoneKind, string> = {
  etageres: 'Étagères',
  penderie: 'Penderie',
  tiroirs: 'Tiroirs',
  vide: 'Niche ouverte',
};

export const HANDLE_EN: Record<HandleKind, string> = {
  aucune: 'handleless push-to-open fronts',
  barre: 'slim brushed metal bar handles',
  bouton: 'small round metal knobs',
  'prise-main': 'integrated routed finger-pull grooves',
};

export const HANDLE_LABELS: Record<HandleKind, string> = {
  aucune: 'Sans (push-lack)',
  barre: 'Barre métal',
  bouton: 'Bouton',
  'prise-main': 'Prise de main usinée',
};

/** Limites de fabrication (à ajuster selon l'atelier). */
export const LIMITS = {
  nicheWidth: { min: 300, max: 6000 },
  nicheHeight: { min: 300, max: 3200 },
  nicheDepth: { min: 200, max: 1000 },
  columnWidth: { min: 150, max: 1200 },
  zoneHeight: { min: 80 },
  drawerHeight: { min: 100, max: 400 },
  /** Portée maxi d'une étagère 19 mm sans renfort. */
  shelfSpan: 900,
  /** Hauteur mini pour suspendre des vestes / chemises. */
  hangingShort: 900,
  /** Profondeur mini pour une penderie frontale (cintres). */
  hangingDepth: 550,
};
