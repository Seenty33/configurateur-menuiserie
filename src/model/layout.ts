import type { Column, Config, Zone, ZoneKind, DoorKind } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Dimensions hors-tout du meuble. */
export const outer = (c: Config) => ({
  width: c.niche.width - 2 * c.fitGap,
  height: c.niche.height - c.fitGap,
  depth: Math.min(c.depth, c.niche.depth),
});

export const interiorWidth = (c: Config) => outer(c).width - (c.columns.length + 1) * c.thickness;
export const interiorHeight = (c: Config) => outer(c).height - c.plinth - 2 * c.thickness;
export const columnZonesHeight = (c: Config, col: Column) =>
  interiorHeight(c) - (col.zones.length - 1) * c.thickness;

/**
 * Répartit `total` entre des éléments verrouillés (taille fixe) et libres (taille partagée).
 * Le dernier élément libre absorbe l'arrondi ; s'il n'y a aucun élément libre, le dernier absorbe tout.
 */
export function distribute(items: { size: number; locked: boolean }[], total: number): number[] {
  const sizes = items.map((i) => i.size);
  if (!items.length) return sizes;
  const free = items.map((it, i) => (it.locked ? -1 : i)).filter((i) => i >= 0);
  if (!free.length) {
    const sum = sizes.reduce((a, b) => a + b, 0);
    sizes[sizes.length - 1] += total - sum;
    return sizes;
  }
  const lockedSum = items.reduce((a, it) => a + (it.locked ? it.size : 0), 0);
  const rest = total - lockedSum;
  const base = Math.floor(rest / free.length);
  free.forEach((i) => (sizes[i] = base));
  sizes[free[free.length - 1]] += rest - base * free.length;
  return sizes;
}

/** Recalcule largeurs de colonnes et hauteurs de zones pour que tout tombe juste. */
export function normalize(c: Config): Config {
  const widths = distribute(
    c.columns.map((col) => ({ size: col.width, locked: col.locked })),
    interiorWidth(c),
  );
  const columns = c.columns.map((col, i) => {
    const withWidth = { ...col, width: widths[i] };
    const heights = distribute(
      col.zones.map((z) => ({ size: z.height, locked: z.locked })),
      columnZonesHeight(c, withWidth),
    );
    return { ...withWidth, zones: col.zones.map((z, j) => ({ ...z, height: heights[j] })) };
  });
  return { ...c, depth: Math.min(c.depth, c.niche.depth), columns };
}

export const makeZone = (kind: ZoneKind, height = 0, locked = false, extra: Partial<Zone> = {}): Zone => ({
  id: uid(),
  kind,
  height,
  locked,
  shelves: kind === 'etageres' ? 2 : 0,
  drawers: kind === 'tiroirs' ? 3 : 0,
  ...extra,
});

export interface ColumnPreset {
  id: string;
  label: string;
  /** Zones du bas vers le haut. */
  zones: () => Zone[];
  door?: DoorKind;
}

export const PRESETS: ColumnPreset[] = [
  {
    id: 'penderie-longue',
    label: 'Penderie longue',
    zones: () => [makeZone('penderie'), makeZone('etageres', 350, true, { shelves: 0 })],
  },
  {
    id: 'double-penderie',
    label: 'Double penderie',
    zones: () => [makeZone('penderie'), makeZone('penderie'), makeZone('etageres', 300, true, { shelves: 0 })],
  },
  {
    id: 'tiroirs-etageres',
    label: 'Tiroirs + étagères',
    zones: () => [makeZone('tiroirs', 600, true), makeZone('etageres', 0, false, { shelves: 4 })],
  },
  {
    id: 'etageres',
    label: 'Étagères',
    zones: () => [makeZone('etageres', 0, false, { shelves: 5 })],
  },
  {
    id: 'biblio-bas-ferme',
    label: 'Étagères + bas à tiroirs',
    zones: () => [makeZone('tiroirs', 450, true, { drawers: 2 }), makeZone('etageres', 0, false, { shelves: 4 })],
  },
  {
    id: 'niches',
    label: 'Niches ouvertes',
    zones: () => [makeZone('vide'), makeZone('vide'), makeZone('vide'), makeZone('vide')],
  },
];

export const makeColumn = (presetId: string, door: DoorKind = 'aucune'): Column => {
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[3];
  return { id: uid(), width: 0, locked: false, door, zones: preset.zones() };
};

export function defaultConfig(type: 'dressing' | 'bibliotheque' = 'dressing'): Config {
  const dressing = type === 'dressing';
  return normalize({
    version: 1,
    name: dressing ? 'Mon dressing' : 'Ma bibliothèque',
    type,
    niche: dressing ? { width: 2400, height: 2500, depth: 650 } : { width: 2800, height: 2500, depth: 400 },
    depth: dressing ? 600 : 350,
    fitGap: 10,
    thickness: 19,
    plinth: 80,
    backPanel: true,
    finishes: dressing
      ? { carcass: 'mela-blanc', fronts: 'plaque-chene', handle: 'barre' }
      : { carcass: 'plaque-chene', fronts: 'plaque-chene', handle: 'prise-main' },
    columns: dressing
      ? [makeColumn('penderie-longue', 'double'), makeColumn('tiroirs-etageres', 'double'), makeColumn('double-penderie', 'double')]
      : [makeColumn('biblio-bas-ferme'), makeColumn('etageres'), makeColumn('biblio-bas-ferme'), makeColumn('etageres')],
  });
}
