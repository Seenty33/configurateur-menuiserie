import { create } from 'zustand';
import type { Column, Config, Zone } from './model/types';
import { defaultConfig, makeColumn, makeZone, normalize, PRESETS, uid } from './model/layout';

export type Step = 'espace' | 'agencement' | 'finitions' | 'visuel' | 'recap';
export type DoorView = 'fermees' | 'ouvertes' | 'masquees';

interface State {
  config: Config;
  past: Config[];
  future: Config[];
  step: Step;
  selected: { column: number; zone: number | null };
  doorView: DoorView;
  showDims: boolean;

  setStep: (s: Step) => void;
  select: (column: number, zone?: number | null) => void;
  setDoorView: (v: DoorView) => void;
  toggleDims: () => void;

  /** Applique une modification (avec historique et recalcul des cotes). */
  update: (fn: (c: Config) => Config) => void;
  updateColumn: (ci: number, patch: Partial<Column>) => void;
  updateZone: (ci: number, zi: number, patch: Partial<Zone>) => void;
  addColumn: () => void;
  removeColumn: (ci: number) => void;
  duplicateColumn: (ci: number) => void;
  moveColumn: (ci: number, dir: -1 | 1) => void;
  applyPreset: (ci: number, presetId: string) => void;
  applyToAll: (ci: number) => void;
  addZone: (ci: number) => void;
  removeZone: (ci: number, zi: number) => void;
  moveZone: (ci: number, zi: number, dir: -1 | 1) => void;
  reset: (type: Config['type']) => void;
  load: (c: Config) => void;
  undo: () => void;
  redo: () => void;
}

const DRAFT_KEY = 'configurateur:brouillon';

const loadDraft = (): Config | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    const c = raw ? (JSON.parse(raw) as Config) : null;
    return c && c.version === 1 && Array.isArray(c.columns) ? normalize(c) : null;
  } catch {
    return null;
  }
};

const saveDraft = (c: Config) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(c));
  } catch {
    /* stockage indisponible : on ignore */
  }
};

const cloneColumn = (col: Column): Column => ({
  ...col,
  id: uid(),
  zones: col.zones.map((z) => ({ ...z, id: uid() })),
});

const swap = <T,>(arr: T[], i: number, j: number) => {
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

const mapCol = (c: Config, ci: number, fn: (col: Column) => Column): Config => ({
  ...c,
  columns: c.columns.map((col, i) => (i === ci ? fn(col) : col)),
});

export const useStore = create<State>((set, get) => ({
  config: loadDraft() ?? defaultConfig('dressing'),
  past: [],
  future: [],
  step: 'espace',
  selected: { column: 0, zone: null },
  doorView: 'fermees',
  showDims: true,

  setStep: (step) =>
    set({ step, doorView: step === 'agencement' ? 'ouvertes' : step === 'visuel' ? 'fermees' : get().doorView }),
  select: (column, zone = null) => set({ selected: { column, zone } }),
  setDoorView: (doorView) => set({ doorView }),
  toggleDims: () => set({ showDims: !get().showDims }),

  update: (fn) => {
    const prev = get().config;
    const next = normalize(fn(prev));
    saveDraft(next);
    const { column, zone } = get().selected;
    const col = Math.min(column, next.columns.length - 1);
    const z = zone !== null && zone < next.columns[col].zones.length ? zone : null;
    set({ config: next, past: [...get().past.slice(-50), prev], future: [], selected: { column: col, zone: z } });
  },

  updateColumn: (ci, patch) => get().update((c) => mapCol(c, ci, (col) => ({ ...col, ...patch }))),
  updateZone: (ci, zi, patch) =>
    get().update((c) => mapCol(c, ci, (col) => ({ ...col, zones: col.zones.map((z, j) => (j === zi ? { ...z, ...patch } : z)) }))),

  addColumn: () => {
    get().update((c) => ({ ...c, columns: [...c.columns.map((col) => ({ ...col, locked: false })), makeColumn('etageres')] }));
    set({ selected: { column: get().config.columns.length - 1, zone: null } });
  },
  removeColumn: (ci) => {
    if (get().config.columns.length <= 1) return;
    get().update((c) => ({ ...c, columns: c.columns.filter((_, i) => i !== ci).map((col) => ({ ...col, locked: false })) }));
  },
  duplicateColumn: (ci) => {
    get().update((c) => {
      const cols = c.columns.map((col) => ({ ...col, locked: false }));
      cols.splice(ci + 1, 0, cloneColumn(cols[ci]));
      return { ...c, columns: cols };
    });
    set({ selected: { column: ci + 1, zone: null } });
  },
  moveColumn: (ci, dir) => {
    get().update((c) => ({ ...c, columns: swap(c.columns, ci, ci + dir) }));
    set({ selected: { column: Math.max(0, Math.min(get().config.columns.length - 1, ci + dir)), zone: null } });
  },
  applyPreset: (ci, presetId) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    get().update((c) => mapCol(c, ci, (col) => ({ ...col, zones: preset.zones() })));
    set({ selected: { column: ci, zone: null } });
  },
  applyToAll: (ci) =>
    get().update((c) => ({
      ...c,
      columns: c.columns.map((col, i) => (i === ci ? col : { ...cloneColumn(c.columns[ci]), width: col.width, locked: col.locked })),
    })),
  addZone: (ci) => {
    get().update((c) => mapCol(c, ci, (col) => ({ ...col, zones: [...col.zones.map((z) => ({ ...z, locked: false })), makeZone('etageres', 0, false, { shelves: 1 })] })));
    set({ selected: { column: ci, zone: get().config.columns[ci].zones.length - 1 } });
  },
  removeZone: (ci, zi) => {
    if (get().config.columns[ci].zones.length <= 1) return;
    get().update((c) => mapCol(c, ci, (col) => ({ ...col, zones: col.zones.filter((_, j) => j !== zi).map((z) => ({ ...z, locked: false })) })));
    set({ selected: { column: ci, zone: null } });
  },
  moveZone: (ci, zi, dir) => {
    get().update((c) => mapCol(c, ci, (col) => ({ ...col, zones: swap(col.zones, zi, zi + dir) })));
    const len = get().config.columns[ci].zones.length;
    set({ selected: { column: ci, zone: Math.max(0, Math.min(len - 1, zi + dir)) } });
  },

  reset: (type) => {
    get().update(() => defaultConfig(type));
    set({ selected: { column: 0, zone: null } });
  },
  load: (c) => {
    get().update(() => c);
    set({ selected: { column: 0, zone: null } });
  },
  undo: () => {
    const { past, config, future } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    saveDraft(prev);
    set({ config: prev, past: past.slice(0, -1), future: [config, ...future], selected: { column: 0, zone: null } });
  },
  redo: () => {
    const { past, config, future } = get();
    if (!future.length) return;
    const next = future[0];
    saveDraft(next);
    set({ config: next, past: [...past, config], future: future.slice(1), selected: { column: 0, zone: null } });
  },
}));
