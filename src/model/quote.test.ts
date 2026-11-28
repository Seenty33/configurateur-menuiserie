import { describe, expect, it } from 'vitest';
import { buildQuote, computeTotals, DEFAULT_TARIFS } from './quote';
import { defaultConfig } from './layout';

describe('devis', () => {
  it('calcule les totaux HT, remise, TVA, TTC et acompte', () => {
    const t = computeTotals([{ label: 'a', qty: 2, unit: 'u', unitPrice: 100 }, { label: 'b', qty: 1.5, unit: 'h', unitPrice: 50 }], 10, 20, 40);
    expect(t).toEqual({ ht: 275, discount: 27.5, netHt: 247.5, vat: 49.5, ttc: 297, deposit: 118.8 });
  });

  it('chiffre un dressing par défaut avec toutes les rubriques', () => {
    const q = buildQuote(defaultConfig('dressing'), DEFAULT_TARIFS);
    const labels = q.lines.map((l) => l.label).join(' | ');
    expect(labels).toContain('Blanc perle');
    expect(labels).toContain('Chêne plaqué');
    expect(labels).toContain('Paires de coulisses');
    expect(labels).toContain('Fabrication');
    expect(labels).toContain('Pose');
    expect(q.lines.every((l) => l.unitPrice > 0 && l.qty > 0)).toBe(true);
    expect(q.totals.ttc).toBeGreaterThan(q.totals.netHt);
  });

  it('un bois plaqué coûte plus cher qu’un mélaminé', () => {
    const c = defaultConfig('dressing');
    const mela = buildQuote({ ...c, finishes: { ...c.finishes, fronts: 'mela-blanc' } }, DEFAULT_TARIFS);
    const noyer = buildQuote({ ...c, finishes: { ...c.finishes, fronts: 'plaque-noyer' } }, DEFAULT_TARIFS);
    expect(noyer.totals.ht).toBeGreaterThan(mela.totals.ht);
  });
});
