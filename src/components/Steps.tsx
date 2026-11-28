import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { FINISHES, HANDLE_LABELS, LIMITS, ZONE_LABELS, getFinish } from '../model/catalog';
import { PRESETS, interiorHeight, interiorWidth, outer } from '../model/layout';
import type { DoorKind, HandleKind, ZoneKind } from '../model/types';
import { validate } from '../model/validate';
import { buildCutList, cutListToCsv } from '../model/cutlist';
import { firebaseEnabled, submitProject, type Contact } from '../lib/firebase';
import { Count, MmInput, Segmented } from './fields';
import { Elevation } from './Elevation';
import { Icon, type IconName } from './icons';

/* ---------------------------------------------------------------- Espace */

export function StepEspace() {
  const config = useStore((s) => s.config);
  const update = useStore((s) => s.update);
  const reset = useStore((s) => s.reset);
  const o = outer(config);
  return (
    <div className="step">
      <h2>Votre espace</h2>
      <p className="hint">Mesurez la niche ou le mur à aménager, au point le plus étroit.</p>

      <Segmented
        label="Je souhaite aménager"
        value={config.type}
        options={[
          { value: 'dressing', label: 'Un dressing' },
          { value: 'bibliotheque', label: 'Une bibliothèque' },
        ]}
        onChange={(t) => t !== config.type && reset(t)}
      />

      <div className="grid3">
        <MmInput label="Largeur" value={config.niche.width} {...LIMITS.nicheWidth} onChange={(v) => update((c) => ({ ...c, niche: { ...c.niche, width: v } }))} />
        <MmInput label="Hauteur" value={config.niche.height} {...LIMITS.nicheHeight} onChange={(v) => update((c) => ({ ...c, niche: { ...c.niche, height: v } }))} />
        <MmInput label="Profondeur" value={config.niche.depth} {...LIMITS.nicheDepth} onChange={(v) => update((c) => ({ ...c, niche: { ...c.niche, depth: v } }))} />
      </div>

      <h3>Le meuble</h3>
      <div className="grid2">
        <MmInput label="Profondeur du meuble" value={config.depth} min={250} max={config.niche.depth} onChange={(v) => update((c) => ({ ...c, depth: v }))} />
        <MmInput label="Hauteur de socle" value={config.plinth} min={0} max={200} step={10} onChange={(v) => update((c) => ({ ...c, plinth: v }))} />
      </div>
      <Segmented
        label="Fond de meuble"
        value={config.backPanel ? 'oui' : 'non'}
        options={[
          { value: 'oui', label: 'Avec fond' },
          { value: 'non', label: 'Sans fond (mur visible)' },
        ]}
        onChange={(v) => update((c) => ({ ...c, backPanel: v === 'oui' }))}
      />
      <p className="summary">
        Meuble hors-tout : <b>{o.width} × {o.height} × {o.depth} mm</b>
        <br />
        <small>Jeu de pose de {config.fitGap} mm comblé par des fileurs.</small>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ Agencement */

const KIND_ICONS: Record<ZoneKind, IconName> = { etageres: 'shelves', penderie: 'hanging', tiroirs: 'drawers', vide: 'empty' };

const DOOR_OPTIONS: { value: DoorKind; label: string }[] = [
  { value: 'aucune', label: 'Ouvert' },
  { value: 'gauche', label: 'Porte G.' },
  { value: 'droite', label: 'Porte D.' },
  { value: 'double', label: 'Double' },
];

export function StepAgencement() {
  const config = useStore((s) => s.config);
  const { column: ci, zone: zi } = useStore((s) => s.selected);
  const st = useStore.getState();
  const col = config.columns[ci];
  const issues = useMemo(() => validate(config).filter((i) => i.column === ci), [config, ci]);
  const maxZones = Math.floor(interiorHeight(config) / (LIMITS.zoneHeight.min + config.thickness));

  return (
    <div className="step">
      <h2>Agencement</h2>
      <p className="hint">Touchez une colonne ou une zone, sur le plan ou dans la vue 3D.</p>
      <Elevation />

      <div className="row between">
        <Count
          label="Colonnes"
          value={config.columns.length}
          min={1}
          max={Math.max(1, Math.floor(interiorWidth(config) / LIMITS.columnWidth.min))}
          onChange={(n) => (n > config.columns.length ? st.addColumn() : st.removeColumn(config.columns.length - 1))}
        />
        <div className="col-tabs" role="tablist" aria-label="Colonnes">
          {config.columns.map((c, i) => (
            <button key={c.id} role="tab" aria-selected={i === ci} className={i === ci ? 'on' : ''} onClick={() => st.select(i)}>
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      <section className="card">
        <header className="row between">
          <h3>Colonne {ci + 1}</h3>
          <div className="icon-actions">
            <button title="Déplacer à gauche" aria-label="Déplacer à gauche" disabled={ci === 0} onClick={() => st.moveColumn(ci, -1)}><Icon name="left" /></button>
            <button title="Déplacer à droite" aria-label="Déplacer à droite" disabled={ci === config.columns.length - 1} onClick={() => st.moveColumn(ci, 1)}><Icon name="right" /></button>
            <button title="Dupliquer" aria-label="Dupliquer" onClick={() => st.duplicateColumn(ci)}><Icon name="copy" /></button>
            <button title="Supprimer" aria-label="Supprimer la colonne" disabled={config.columns.length <= 1} onClick={() => st.removeColumn(ci)}><Icon name="trash" /></button>
          </div>
        </header>

        <div className="row">
          <MmInput label="Largeur intérieure" value={col.width} min={LIMITS.columnWidth.min} max={LIMITS.columnWidth.max} onChange={(v) => st.updateColumn(ci, { width: v, locked: true })} />
          <button className={`lock ${col.locked ? 'on' : ''}`} onClick={() => st.updateColumn(ci, { locked: !col.locked })} title={col.locked ? 'Largeur fixée — cliquer pour répartir automatiquement' : 'Largeur répartie automatiquement'}>
            <Icon name={col.locked ? 'lock' : 'unlock'} size={16} />
            {col.locked ? 'Fixée' : 'Auto'}
          </button>
        </div>

        <Segmented label="Façade" value={col.door} options={DOOR_OPTIONS} onChange={(door) => st.updateColumn(ci, { door })} />

        <div className="field">
          <span className="field-label">Modèles rapides</span>
          <div className="chips">
            {PRESETS.map((p) => (
              <button key={p.id} className="chip" onClick={() => st.applyPreset(ci, p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {config.columns.length > 1 && (
          <button className="link" onClick={() => st.applyToAll(ci)}>
            Copier cet aménagement sur toutes les colonnes
          </button>
        )}
      </section>

      <section className="card">
        <header className="row between">
          <h3>Zones <small>(du haut vers le bas)</small></h3>
          <button className="btn small ghost" disabled={col.zones.length >= maxZones} onClick={() => st.addZone(ci)}><Icon name="plus" size={16} /> Zone</button>
        </header>
        <ol className="zones">
          {[...col.zones.keys()].reverse().map((j) => {
            const z = col.zones[j];
            const open = zi === j;
            return (
              <li key={z.id} className={`zone ${open ? 'open' : ''}`}>
                <button className="zone-head" onClick={() => st.select(ci, open ? null : j)} aria-expanded={open}>
                  <span className={`zone-dot k-${z.kind}`}><Icon name={KIND_ICONS[z.kind]} size={16} /></span>
                  <span className="zone-name">
                    {ZONE_LABELS[z.kind]}
                    {z.kind === 'etageres' && ` · ${z.shelves}`}
                    {z.kind === 'tiroirs' && ` · ${z.drawers}`}
                  </span>
                  <span className="zone-h">{z.locked && <Icon name="lock" size={13} />}{z.height} mm</span>
                </button>
                {open && (
                  <div className="zone-body">
                    <Segmented
                      value={z.kind}
                      options={(Object.keys(ZONE_LABELS) as ZoneKind[]).map((k) => ({ value: k, label: ZONE_LABELS[k], icon: <Icon name={KIND_ICONS[k]} size={16} /> }))}
                      onChange={(kind) =>
                        st.updateZone(ci, j, {
                          kind,
                          shelves: kind === 'etageres' ? Math.max(1, z.shelves) : z.shelves,
                          drawers: kind === 'tiroirs' ? Math.max(1, Math.min(z.drawers || 3, Math.floor(z.height / LIMITS.drawerHeight.min))) : z.drawers,
                        })
                      }
                    />
                    <div className="row">
                      <MmInput label="Hauteur" value={z.height} min={LIMITS.zoneHeight.min} onChange={(v) => st.updateZone(ci, j, { height: v, locked: true })} />
                      <button className={`lock ${z.locked ? 'on' : ''}`} onClick={() => st.updateZone(ci, j, { locked: !z.locked })}>
                        <Icon name={z.locked ? 'lock' : 'unlock'} size={16} />
                        {z.locked ? 'Fixée' : 'Auto'}
                      </button>
                    </div>
                    {z.kind === 'etageres' && <Count label="Étagères réglables" value={z.shelves} min={0} max={12} onChange={(v) => st.updateZone(ci, j, { shelves: v })} />}
                    {z.kind === 'tiroirs' && <Count label="Tiroirs" value={z.drawers} min={1} max={8} onChange={(v) => st.updateZone(ci, j, { drawers: v })} />}
                    <div className="icon-actions">
                      <button title="Monter" aria-label="Monter la zone" disabled={j === col.zones.length - 1} onClick={() => st.moveZone(ci, j, 1)}><Icon name="up" /></button>
                      <button title="Descendre" aria-label="Descendre la zone" disabled={j === 0} onClick={() => st.moveZone(ci, j, -1)}><Icon name="down" /></button>
                      <button title="Supprimer la zone" aria-label="Supprimer la zone" disabled={col.zones.length <= 1} onClick={() => st.removeZone(ci, j)}><Icon name="trash" /></button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>
      <Issues issues={issues} />
    </div>
  );
}

function Issues({ issues }: { issues: ReturnType<typeof validate> }) {
  if (!issues.length) return null;
  return (
    <ul className="issues">
      {issues.map((i, k) => (
        <li key={k} className={i.level}>
          <Icon name={i.level === 'erreur' ? 'alert' : 'info'} size={16} />
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------- Finitions */

function Swatches({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const families = [...new Set(FINISHES.map((f) => f.family))];
  return (
    <>
      {families.map((fam) => (
        <div key={fam} className="swatch-group">
          <span className="field-label">{fam}</span>
          <div className="swatches">
            {FINISHES.filter((f) => f.family === fam).map((f) => (
              <button
                key={f.id}
                className={`swatch ${f.id === value ? 'on' : ''} ${f.grain ? 'grain' : ''}`}
                style={{ '--c': f.color } as React.CSSProperties}
                onClick={() => onChange(f.id)}
                title={f.name}
                aria-label={f.name}
                aria-pressed={f.id === value}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function StepFinitions() {
  const config = useStore((s) => s.config);
  const update = useStore((s) => s.update);
  const setF = (patch: Partial<typeof config.finishes>) => update((c) => ({ ...c, finishes: { ...c.finishes, ...patch } }));
  const [same, setSame] = useState(config.finishes.carcass === config.finishes.fronts);
  return (
    <div className="step">
      <h2>Finitions</h2>
      <h3>
        Caisson <small>— {getFinish(config.finishes.carcass).name}</small>
      </h3>
      <Swatches value={config.finishes.carcass} onChange={(id) => setF(same ? { carcass: id, fronts: id } : { carcass: id })} />
      <label className="check">
        <input type="checkbox" checked={same} onChange={(e) => { setSame(e.target.checked); if (e.target.checked) setF({ fronts: config.finishes.carcass }); }} />
        Façades identiques au caisson
      </label>
      {!same && (
        <>
          <h3>
            Façades <small>— {getFinish(config.finishes.fronts).name}</small>
          </h3>
          <Swatches value={config.finishes.fronts} onChange={(id) => setF({ fronts: id })} />
        </>
      )}
      <Segmented
        label="Poignées"
        value={config.finishes.handle}
        options={(Object.keys(HANDLE_LABELS) as HandleKind[]).map((k) => ({ value: k, label: HANDLE_LABELS[k] }))}
        onChange={(handle) => setF({ handle })}
      />
    </div>
  );
}

/* ----------------------------------------------------------- Récapitulatif */

const download = (name: string, content: string, type: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function StepRecap() {
  const config = useStore((s) => s.config);
  const update = useStore((s) => s.update);
  const issues = useMemo(() => validate(config), [config]);
  const cut = useMemo(() => buildCutList(config), [config]);
  const errors = issues.filter((i) => i.level === 'erreur');
  const [contact, setContact] = useState<Contact>({ name: '', email: '', phone: '', city: '', message: '' });
  const [state, setState] = useState<{ status: 'idle' | 'sending' | 'ok' | 'error'; info?: string }>({ status: 'idle' });
  const o = outer(config);
  const counts = config.columns.reduce(
    (acc, c) => {
      c.zones.forEach((z) => {
        if (z.kind === 'tiroirs') acc.drawers += z.drawers;
        if (z.kind === 'etageres') acc.shelves += z.shelves;
        if (z.kind === 'penderie') acc.rods++;
      });
      acc.doors += c.door === 'double' ? 2 : c.door === 'aucune' ? 0 : 1;
      return acc;
    },
    { drawers: 0, shelves: 0, rods: 0, doors: 0 },
  );
  const slug = config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ status: 'sending' });
    try {
      const r = await submitProject(config, contact);
      setState({ status: 'ok', info: r.remote ? `Votre référence : ${r.reference}.` : `Mode démo : enregistré localement (${r.reference}).` });
    } catch (err) {
      setState({ status: 'error', info: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="step">
      <h2>Récapitulatif</h2>
      <label className="field">
        <span className="field-label">Nom du projet</span>
        <input className="text" value={config.name} onChange={(e) => update((c) => ({ ...c, name: e.target.value }))} />
      </label>
      <dl className="recap">
        <dt>Dimensions</dt>
        <dd>{o.width} × {o.height} × {o.depth} mm</dd>
        <dt>Colonnes</dt>
        <dd>{config.columns.length}</dd>
        <dt>Contenu</dt>
        <dd>{counts.shelves} étagères · {counts.drawers} tiroirs · {counts.rods} penderies · {counts.doors} portes</dd>
        <dt>Caisson</dt>
        <dd>{getFinish(config.finishes.carcass).name}</dd>
        <dt>Façades</dt>
        <dd>{getFinish(config.finishes.fronts).name} · {HANDLE_LABELS[config.finishes.handle]}</dd>
        <dt>Panneaux</dt>
        <dd>{cut.areas.map((a) => `${a.m2} m² ${a.material}`).join(' · ')}</dd>
      </dl>

      <Issues issues={issues} />

      <details className="card">
        <summary>Fiche de débit (aperçu atelier) — {cut.rows.reduce((a, r) => a + r.qty, 0)} pièces</summary>
        <div className="table-wrap">
          <table className="cut">
            <thead>
              <tr><th>Réf</th><th>Pièce</th><th>L</th><th>l</th><th>ép.</th><th>Qté</th></tr>
            </thead>
            <tbody>
              {cut.rows.map((r) => (
                <tr key={r.ref} title={r.material}>
                  <td>{r.ref}</td><td>{r.designation}</td><td>{r.length}</td><td>{r.width}</td><td>{r.thickness}</td><td>{r.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h4>Quincaillerie</h4>
        <ul className="hw">
          {cut.hardware.map((h) => (
            <li key={h.ref}><span>{h.label}</span><b>× {h.qty}</b></li>
          ))}
        </ul>
        <div className="row">
          <button className="btn small ghost" onClick={() => download(`${slug}-debit.csv`, cutListToCsv(config, cut), 'text/csv;charset=utf-8')}><Icon name="download" size={16} /> Fiche CSV</button>
          <button className="btn small ghost" onClick={() => download(`${slug}.json`, JSON.stringify(config, null, 2), 'application/json')}><Icon name="download" size={16} /> Projet JSON</button>
        </div>
      </details>

      <form className="card contact" onSubmit={send}>
        <h3>Recevoir mon devis</h3>
        <div className="grid2">
          <input className="text" required placeholder="Nom" autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
          <input className="text" required type="email" placeholder="E-mail" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          <input className="text" type="tel" placeholder="Téléphone" autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          <input className="text" placeholder="Ville" autoComplete="address-level2" value={contact.city} onChange={(e) => setContact({ ...contact, city: e.target.value })} />
        </div>
        <textarea className="text" rows={3} placeholder="Précisions (accès, délais, prise de cotes…)" value={contact.message} onChange={(e) => setContact({ ...contact, message: e.target.value })} />
        <button className="btn" disabled={errors.length > 0 || state.status === 'sending'}>
          {state.status === 'sending' ? 'Envoi…' : 'Envoyer mon projet à l’atelier'}
        </button>
        {errors.length > 0 && <p className="error">Corrigez les points signalés avant l’envoi.</p>}
        {state.status === 'ok' && <p className="ok">Merci ! Votre projet a bien été transmis. {state.info}</p>}
        {state.status === 'error' && <p className="error">Échec de l’envoi : {state.info}</p>}
        {!firebaseEnabled && <p className="hint">Firebase non configuré : les envois sont stockés dans ce navigateur.</p>}
      </form>
    </div>
  );
}
