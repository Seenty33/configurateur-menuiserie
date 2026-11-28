import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../model/project';
import { buildQuote, computeTotals, euro, type Quote, type QuoteLine, type Tarifs } from '../model/quote';
import { Icon } from '../components/icons';
import { saveQuote } from './api';
import { PrintPortal, QuoteDocument } from './Print';

const num = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export function QuoteEditor({ project, tarifs }: { project: Project; tarifs: Tarifs }) {
  const [draft, setDraft] = useState<Quote | null>(project.quote ?? null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  // Nouveau projet sélectionné : on repart du devis enregistré.
  useEffect(() => {
    setDraft(project.quote ?? null);
    setDirty(false);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = useMemo(
    () => (draft ? computeTotals(draft.lines, draft.discountPct, draft.vatRate, draft.depositPct) : null),
    [draft],
  );

  const change = (patch: Partial<Quote>) => {
    setDraft((q) => (q ? { ...q, ...patch } : q));
    setDirty(true);
  };
  const changeLine = (i: number, patch: Partial<QuoteLine>) =>
    change({ lines: draft!.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  const generate = () => {
    if (draft && !confirm('Remplacer les lignes actuelles par un calcul à partir des tarifs ?')) return;
    setDraft(buildQuote(project.config, tarifs));
    setDirty(true);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await saveQuote(project.id, draft);
      setDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (!draft) {
    return (
      <div className="empty">
        <p>Aucun devis pour ce projet.</p>
        <button className="btn" onClick={generate}>Calculer le devis à partir des tarifs</button>
      </div>
    );
  }

  return (
    <div className="quote">
      <div className="quote-toolbar">
        <button className="btn small ghost" onClick={generate}>Recalculer depuis les tarifs</button>
        <span className="grow" />
        {dirty && <span className="dirty">Modifications non enregistrées</span>}
        <button className="btn small ghost" onClick={() => setPrinting(true)}>
          <Icon name="download" size={16} /> Imprimer / PDF
        </button>
        <button className="btn small" disabled={!dirty || saving} onClick={save}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        <table className="quote-table">
          <thead>
            <tr><th>Désignation</th><th>Qté</th><th>Unité</th><th>PU HT</th><th>Total HT</th><th /></tr>
          </thead>
          <tbody>
            {draft.lines.map((l, i) => (
              <tr key={i}>
                <td><input className="cell wide" value={l.label} onChange={(e) => changeLine(i, { label: e.target.value })} /></td>
                <td><input className="cell num" inputMode="decimal" value={l.qty} onChange={(e) => changeLine(i, { qty: num(e.target.value) })} /></td>
                <td><input className="cell unit" value={l.unit} onChange={(e) => changeLine(i, { unit: e.target.value })} /></td>
                <td><input className="cell num" inputMode="decimal" value={l.unitPrice} onChange={(e) => changeLine(i, { unitPrice: num(e.target.value) })} /></td>
                <td className="amount">{euro(Math.round(l.qty * l.unitPrice * 100) / 100)}</td>
                <td>
                  <button className="icon-btn" title="Supprimer la ligne" aria-label="Supprimer la ligne" onClick={() => change({ lines: draft.lines.filter((_, j) => j !== i) })}>
                    <Icon name="trash" size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn small ghost" onClick={() => change({ lines: [...draft.lines, { label: 'Nouvelle ligne', qty: 1, unit: 'u', unitPrice: 0 }] })}>
        <Icon name="plus" size={16} /> Ajouter une ligne
      </button>

      <div className="quote-bottom">
        <div className="quote-params">
          <label className="mini">Remise (%)<input className="text" inputMode="decimal" value={draft.discountPct} onChange={(e) => change({ discountPct: num(e.target.value) })} /></label>
          <label className="mini">TVA (%)<input className="text" inputMode="decimal" value={draft.vatRate} onChange={(e) => change({ vatRate: num(e.target.value) })} /></label>
          <label className="mini">Acompte (%)<input className="text" inputMode="decimal" value={draft.depositPct} onChange={(e) => change({ depositPct: num(e.target.value) })} /></label>
          <label className="mini">Validité (jours)<input className="text" inputMode="numeric" value={draft.validityDays} onChange={(e) => change({ validityDays: Math.round(num(e.target.value)) })} /></label>
          <label className="mini span">Remarques imprimées sur le devis<textarea className="text" rows={3} value={draft.notes} onChange={(e) => change({ notes: e.target.value })} /></label>
        </div>
        {totals && (
          <dl className="totals">
            <dt>Total HT</dt><dd>{euro(totals.ht)}</dd>
            {totals.discount > 0 && (<><dt>Remise</dt><dd>− {euro(totals.discount)}</dd></>)}
            <dt>TVA {draft.vatRate} %</dt><dd>{euro(totals.vat)}</dd>
            <dt className="strong">Total TTC</dt><dd className="strong">{euro(totals.ttc)}</dd>
            {draft.depositPct > 0 && (<><dt>Acompte</dt><dd>{euro(totals.deposit)}</dd></>)}
          </dl>
        )}
      </div>

      {printing && totals && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <QuoteDocument project={project} quote={{ ...draft, totals }} tarifs={tarifs} />
        </PrintPortal>
      )}
    </div>
  );
}
