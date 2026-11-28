import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from '../model/project';
import { euro, type Quote, type Tarifs } from '../model/quote';
import { buildCutList } from '../model/cutlist';
import { getFinish, HANDLE_LABELS } from '../model/catalog';
import { outer } from '../model/layout';

const dateFr = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

/**
 * Rend un document dans un conteneur dédié à l'impression, puis ouvre la boîte
 * d'impression du navigateur (où l'on peut aussi « Enregistrer en PDF »).
 */
export function PrintPortal({ children, onDone }: { children: React.ReactNode; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const after = () => done.current();
    window.addEventListener('afterprint', after);
    const id = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return createPortal(<div className="print-root">{children}</div>, document.body);
}

export function describe(p: Project) {
  const c = p.config;
  const o = outer(c);
  const piece = c.type === 'dressing' ? 'Dressing' : 'Bibliothèque';
  return {
    title: `${piece} sur mesure ${o.width} × ${o.height} × ${o.depth} mm`,
    finishes: `Caisson ${getFinish(c.finishes.carcass).name}, façades ${getFinish(c.finishes.fronts).name}, ${HANDLE_LABELS[c.finishes.handle].toLowerCase()}`,
  };
}

export function QuoteDocument({ project, quote, tarifs }: { project: Project; quote: Quote; tarifs: Tarifs }) {
  const today = new Date();
  const until = new Date(today.getTime() + quote.validityDays * 86400000);
  const co = tarifs.company;
  const d = describe(project);
  const t = quote.totals;
  return (
    <article className="doc">
      <header className="doc-head">
        <div>
          <div className="doc-company">{co.name}</div>
          <div className="doc-small">
            {co.address && <div>{co.address}</div>}
            {co.phone && <div>{co.phone}</div>}
            {co.email && <div>{co.email}</div>}
            {co.siret && <div>SIRET {co.siret}</div>}
          </div>
        </div>
        <div className="doc-title">
          <h1>Devis</h1>
          <div>N° {project.reference}</div>
          <div className="doc-small">Établi le {dateFr(today)}</div>
          <div className="doc-small">Valable jusqu’au {dateFr(until)}</div>
        </div>
      </header>

      <section className="doc-client">
        <div className="doc-label">Client</div>
        <div><b>{project.contact.name}</b></div>
        {project.contact.city && <div>{project.contact.city}</div>}
        <div>{project.contact.email}</div>
        {project.contact.phone && <div>{project.contact.phone}</div>}
      </section>

      <section>
        <div className="doc-label">Objet</div>
        <p><b>{d.title}</b><br />{d.finishes}.</p>
      </section>

      <table className="doc-table">
        <thead>
          <tr><th>Désignation</th><th>Qté</th><th>Unité</th><th>PU HT</th><th>Total HT</th></tr>
        </thead>
        <tbody>
          {quote.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.label}</td>
              <td>{l.qty.toLocaleString('fr-FR')}</td>
              <td>{l.unit}</td>
              <td>{euro(l.unitPrice)}</td>
              <td>{euro(Math.round(l.qty * l.unitPrice * 100) / 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="doc-totals">
        <tbody>
          <tr><td>Total HT</td><td>{euro(t.ht)}</td></tr>
          {t.discount > 0 && <tr><td>Remise {quote.discountPct} %</td><td>− {euro(t.discount)}</td></tr>}
          {t.discount > 0 && <tr><td>Net HT</td><td>{euro(t.netHt)}</td></tr>}
          <tr><td>TVA {quote.vatRate} %</td><td>{euro(t.vat)}</td></tr>
          <tr className="strong"><td>Total TTC</td><td>{euro(t.ttc)}</td></tr>
          {quote.depositPct > 0 && <tr><td>Acompte à la commande ({quote.depositPct} %)</td><td>{euro(t.deposit)}</td></tr>}
        </tbody>
      </table>

      {quote.notes && (
        <section>
          <div className="doc-label">Remarques</div>
          <p className="pre">{quote.notes}</p>
        </section>
      )}

      <footer className="doc-sign">
        <div className="doc-small">Devis reçu avant l’exécution des travaux. Les cotes seront confirmées lors d’un relevé sur place.</div>
        <div className="doc-signbox">Bon pour accord — date et signature</div>
      </footer>
    </article>
  );
}

export function CutListDocument({ project }: { project: Project }) {
  const cut = buildCutList(project.config);
  const d = describe(project);
  return (
    <article className="doc">
      <header className="doc-head">
        <div>
          <h1>Fiche de débit</h1>
          <div>{project.reference} — {project.contact.name}</div>
        </div>
        <div className="doc-title doc-small">
          <div>{d.title}</div>
          <div>{d.finishes}</div>
          <div>Imprimée le {dateFr(new Date())}</div>
        </div>
      </header>
      <table className="doc-table">
        <thead>
          <tr><th>Réf</th><th>Pièce</th><th>Matière</th><th>L</th><th>l</th><th>ép.</th><th>Qté</th><th>✓</th></tr>
        </thead>
        <tbody>
          {cut.rows.map((r) => (
            <tr key={r.ref}>
              <td>{r.ref}</td><td>{r.designation}</td><td>{r.material}</td>
              <td>{r.length}</td><td>{r.width}</td><td>{r.thickness}</td><td>{r.qty}</td><td className="box" />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="doc-cols">
        <section>
          <div className="doc-label">Quincaillerie</div>
          <table className="doc-table">
            <tbody>
              {cut.hardware.map((h) => (
                <tr key={h.ref}><td>{h.label}</td><td>{h.qty}</td><td className="box" /></tr>
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <div className="doc-label">Surfaces (hors chutes)</div>
          <table className="doc-table">
            <tbody>
              {cut.areas.map((a) => (
                <tr key={a.material}><td>{a.material}</td><td>{a.m2.toLocaleString('fr-FR')} m²</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </article>
  );
}
