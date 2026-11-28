import { describe, expect, it } from 'vitest';
import { defaultConfig, distribute, interiorHeight, normalize, outer } from './layout';
import { buildModel } from './geometry';
import { buildCutList, cutListToCsv } from './cutlist';
import { validate } from './validate';

describe('répartition', () => {
  it('respecte les éléments fixés et tombe juste au millimètre', () => {
    const r = distribute([{ size: 500, locked: true }, { size: 0, locked: false }, { size: 0, locked: false }], 1501);
    expect(r).toEqual([500, 500, 501]);
  });
  it('le dernier absorbe si tout est fixé', () => {
    expect(distribute([{ size: 400, locked: true }, { size: 400, locked: true }], 1000)).toEqual([400, 600]);
  });
});

describe('modèle', () => {
  for (const type of ['dressing', 'bibliotheque'] as const) {
    it(`${type} : largeurs et hauteurs cohérentes`, () => {
      const c = defaultConfig(type);
      const o = outer(c);
      const sumW = c.columns.reduce((a, col) => a + col.width, 0) + (c.columns.length + 1) * c.thickness;
      expect(sumW).toBe(o.width);
      for (const col of c.columns) {
        const sumH = col.zones.reduce((a, z) => a + z.height, 0) + (col.zones.length - 1) * c.thickness;
        expect(sumH).toBe(interiorHeight(c));
      }
      expect(validate(c).filter((i) => i.level === 'erreur')).toEqual([]);
    });

    it(`${type} : aucune pièce ne sort du volume du meuble`, () => {
      const c = defaultConfig(type);
      const m = buildModel(c);
      for (const p of m.parts.filter((p) => p.role !== 'porte' && p.role !== 'fond')) {
        for (let a = 0; a < 3; a++) {
          const lim = [m.outer.width, m.outer.height, m.outer.depth][a];
          expect(p.pos[a] - p.size[a] / 2).toBeGreaterThanOrEqual(-0.01);
          expect(p.pos[a] + p.size[a] / 2).toBeLessThanOrEqual(lim + 0.01);
        }
      }
    });
  }

  it('fiche de débit : montants et quantités', () => {
    const c = defaultConfig('dressing');
    const cut = buildCutList(c);
    const montants = cut.rows.find((r) => r.designation === 'Montant')!;
    expect(montants.qty).toBe(c.columns.length + 1);
    expect(montants.length).toBe(outer(c).height);
    expect(montants.width).toBe(c.depth);
    expect(cut.hardware.some((h) => h.ref.startsWith('COUL'))).toBe(true);
    expect(cutListToCsv(c, cut)).toContain('Montant');
  });

  it('suit un changement de cotes de niche', () => {
    const c = normalize({ ...defaultConfig('dressing'), niche: { width: 3000, height: 2600, depth: 700 } });
    expect(c.columns.reduce((a, col) => a + col.width, 0) + 4 * 19).toBe(2980);
  });
});
