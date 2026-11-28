import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { STATUS, STATUS_ORDER, TRANSITIONS, type Project, type Status } from '../model/project';
import { euro, type Tarifs } from '../model/quote';
import { validate } from '../model/validate';
import { buildCutList, cutListToCsv } from '../model/cutlist';
import { ZONE_LABELS } from '../model/catalog';
import { Icon } from '../components/icons';
import { addNote, setStatus, watchProjects } from './api';
import { QuoteEditor } from './QuoteEditor';
import { CutListDocument, describe, PrintPortal } from './Print';

const Scene = lazy(() => import('../three/Scene').then((m) => ({ default: m.Scene })));

const dateTime = (d: Date) =>
  d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateShort = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status tone-${STATUS[status].tone}`}>{STATUS[status].label}</span>;
}

type Filter = Status | 'actifs' | 'tous';
const ACTIVE: Status[] = ['nouveau', 'etude', 'devis', 'accepte', 'fabrication'];

export function ProjectsView({ tarifs }: { tarifs: Tarifs }) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('actifs');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let alive = true;
    watchProjects(setProjects, (e) => setError(e.message)).then((u) => (alive ? (unsub = u) : u()));
    return () => {
      alive = false;
      unsub?.();
    };
  }, []);

  const counts = useMemo(() => {
    const c = new Map<Status, number>();
    projects?.forEach((p) => c.set(p.status, (c.get(p.status) ?? 0) + 1));
    return c;
  }, [projects]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (projects ?? []).filter((p) => {
      if (filter === 'actifs' && !ACTIVE.includes(p.status)) return false;
      if (filter !== 'actifs' && filter !== 'tous' && p.status !== filter) return false;
      if (!q) return true;
      return [p.reference, p.contact.name, p.contact.email, p.contact.city, p.config.name].some((v) => v?.toLowerCase().includes(q));
    });
  }, [projects, filter, search]);

  const selected = projects?.find((p) => p.id === selectedId) ?? null;

  if (error) return <div className="empty"><p className="error">Lecture impossible : {error}</p></div>;
  if (!projects) return <div className="empty"><span className="spinner dark" /> Chargement des projets…</div>;

  return (
    <div className={`projects ${selected ? 'has-detail' : ''}`}>
      <aside className="plist">
        <div className="plist-tools">
          <input className="text" type="search" placeholder="Rechercher (réf., client, ville…)" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="filters">
            <button className={filter === 'actifs' ? 'on' : ''} onClick={() => setFilter('actifs')}>
              En cours <span>{ACTIVE.reduce((a, s) => a + (counts.get(s) ?? 0), 0)}</span>
            </button>
            {STATUS_ORDER.map((s) => (
              <button key={s} className={filter === s ? 'on' : ''} onClick={() => setFilter(s)}>
                {STATUS[s].label} <span>{counts.get(s) ?? 0}</span>
              </button>
            ))}
            <button className={filter === 'tous' ? 'on' : ''} onClick={() => setFilter('tous')}>
              Tous <span>{projects.length}</span>
            </button>
          </div>
        </div>
        {visible.length === 0 ? (
          <p className="hint pad">Aucun projet {projects.length ? 'pour ce filtre' : 'reçu pour le moment'}.</p>
        ) : (
          <ul>
            {visible.map((p) => {
              const d = describe(p);
              return (
                <li key={p.id}>
                  <button className={`pitem ${p.id === selectedId ? 'on' : ''}`} onClick={() => setSelectedId(p.id)}>
                    <div className="pitem-top">
                      <b>{p.contact.name}</b>
                      <StatusBadge status={p.status} />
                    </div>
                    <div className="pitem-sub">{d.title.replace(' sur mesure', '')}</div>
                    <div className="pitem-meta">
                      <span>{p.reference}</span>
                      {p.contact.city && <span>{p.contact.city}</span>}
                      <span>{dateShort(p.createdAt)}</span>
                      {p.quote && <span className="money">{euro(p.quote.totals.ttc)}</span>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
      <section className="pdetail">
        {selected ? (
          <ProjectDetail key={selected.id} project={selected} tarifs={tarifs} onBack={() => setSelectedId(null)} />
        ) : (
          <div className="empty"><p>Sélectionnez un projet dans la liste.</p></div>
        )}
      </section>
    </div>
  );
}

type Tab = 'synthese' | 'fabrication' | 'devis' | 'suivi';

function ProjectDetail({ project, tarifs, onBack }: { project: Project; tarifs: Tarifs; onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('synthese');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = describe(project);
  const errors = useMemo(() => validate(project.config).filter((i) => i.level === 'erreur'), [project.config]);

  const move = async (to: Status) => {
    const note = to === 'refuse' || to === 'annule' ? prompt('Motif (facultatif) :') ?? undefined : undefined;
    setBusy(true);
    setError(null);
    try {
      await setStatus(project.id, to, note || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="detail">
      <header className="detail-head">
        <button className="icon-btn back" onClick={onBack} aria-label="Retour à la liste"><Icon name="left" /></button>
        <div className="detail-title">
          <div className="row-inline">
            <h2>{project.contact.name}</h2>
            <StatusBadge status={project.status} />
          </div>
          <div className="hint">{project.reference} · reçu le {dateTime(project.createdAt)}</div>
        </div>
        <div className="detail-actions">
          {TRANSITIONS[project.status].map((t, i) => {
            const needsQuote = t.to === 'devis' && !project.quote;
            return (
              <button
                key={t.to}
                className={`btn small ${i === 0 ? '' : 'ghost'}`}
                disabled={busy || needsQuote}
                title={needsQuote ? 'Enregistrez d’abord un devis' : undefined}
                onClick={() => move(t.to)}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>
      {error && <p className="error">{error}</p>}

      <nav className="tabs" role="tablist">
        {([
          ['synthese', 'Synthèse'],
          ['fabrication', `Fabrication${errors.length ? ` (${errors.length} ⚠)` : ''}`],
          ['devis', project.quote ? `Devis · ${euro(project.quote.totals.ttc)}` : 'Devis'],
          ['suivi', `Suivi${project.notes.length ? ` · ${project.notes.length}` : ''}`],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      <div className="tab-body">
        {tab === 'synthese' && <Synthese project={project} title={d.title} finishes={d.finishes} />}
        {tab === 'fabrication' && <Fabrication project={project} />}
        {tab === 'devis' && <QuoteEditor project={project} tarifs={tarifs} />}
        {tab === 'suivi' && <Suivi project={project} />}
      </div>
    </div>
  );
}

function Synthese({ project, title, finishes }: { project: Project; title: string; finishes: string }) {
  const c = project.config;
  const doorView = useStore((s) => s.doorView);
  // La vue 3D lit la configuration dans le store partagé avec le configurateur.
  useEffect(() => {
    useStore.setState({ config: c, step: 'recap', doorView: 'fermees', selected: { column: 0, zone: null } });
  }, [c]);
  return (
    <div className="synthese">
      <div className="viewer">
        <Suspense fallback={<div className="loading">Chargement de la vue 3D…</div>}>
          <Scene />
        </Suspense>
        <div className="view-tools">
          <div className="segmented compact">
            {(['fermees', 'ouvertes', 'masquees'] as const).map((v) => (
              <button key={v} className={doorView === v ? 'on' : ''} onClick={() => useStore.setState({ doorView: v })}>
                {v === 'fermees' ? 'Fermé' : v === 'ouvertes' ? 'Ouvert' : 'Sans portes'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="facts">
        <section>
          <h3>Client</h3>
          <dl className="recap">
            <dt>Nom</dt><dd>{project.contact.name}</dd>
            <dt>E-mail</dt><dd><a href={`mailto:${project.contact.email}?subject=${encodeURIComponent(`Votre projet ${project.reference}`)}`}>{project.contact.email}</a></dd>
            {project.contact.phone && (<><dt>Téléphone</dt><dd><a href={`tel:${project.contact.phone}`}>{project.contact.phone}</a></dd></>)}
            {project.contact.city && (<><dt>Ville</dt><dd>{project.contact.city}</dd></>)}
          </dl>
          {project.contact.message && <blockquote className="message">{project.contact.message}</blockquote>}
        </section>
        <section>
          <h3>Projet « {c.name} »</h3>
          <dl className="recap">
            <dt>Meuble</dt><dd>{title}</dd>
            <dt>Niche</dt><dd>{c.niche.width} × {c.niche.height} × {c.niche.depth} mm</dd>
            <dt>Finitions</dt><dd>{finishes}</dd>
            <dt>Socle / fond</dt><dd>{c.plinth} mm · {c.backPanel ? 'avec fond' : 'sans fond'}</dd>
          </dl>
          <ol className="columns-list">
            {c.columns.map((col, i) => (
              <li key={col.id}>
                <b>Col. {i + 1}</b> · {col.width} mm · {col.door === 'aucune' ? 'ouverte' : col.door === 'double' ? 'double porte' : `porte ${col.door}`}
                <div className="hint">
                  {[...col.zones].reverse().map((z) => `${ZONE_LABELS[z.kind]}${z.kind === 'etageres' ? ` ×${z.shelves}` : z.kind === 'tiroirs' ? ` ×${z.drawers}` : ''} (${z.height})`).join(' / ')}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function Fabrication({ project }: { project: Project }) {
  const issues = useMemo(() => validate(project.config), [project.config]);
  const cut = useMemo(() => buildCutList(project.config), [project.config]);
  const [printing, setPrinting] = useState(false);
  const csv = () => {
    const url = URL.createObjectURL(new Blob([cutListToCsv(project.config, cut)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.reference}-debit.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div>
      <div className="quote-toolbar">
        <span className="hint">{cut.rows.reduce((a, r) => a + r.qty, 0)} pièces · {cut.areas.reduce((a, r) => a + r.m2, 0).toFixed(2)} m² de panneaux</span>
        <span className="grow" />
        <button className="btn small ghost" onClick={csv}><Icon name="download" size={16} /> CSV</button>
        <button className="btn small" onClick={() => setPrinting(true)}>Imprimer la fiche de débit</button>
      </div>
      {issues.length > 0 ? (
        <ul className="issues">
          {issues.map((i, k) => (
            <li key={k} className={i.level}>
              <Icon name={i.level === 'erreur' ? 'alert' : 'info'} size={16} />
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ok-line"><Icon name="check" size={16} /> Aucune anomalie de fabrication détectée.</p>
      )}
      <div className="table-wrap">
        <table className="cut">
          <thead><tr><th>Réf</th><th>Pièce</th><th>Matière</th><th>L</th><th>l</th><th>ép.</th><th>Qté</th></tr></thead>
          <tbody>
            {cut.rows.map((r) => (
              <tr key={r.ref}><td>{r.ref}</td><td>{r.designation}</td><td className="left">{r.material}</td><td>{r.length}</td><td>{r.width}</td><td>{r.thickness}</td><td>{r.qty}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>Quincaillerie</h4>
      <ul className="hw">
        {cut.hardware.map((h) => (<li key={h.ref}><span>{h.label}</span><b>× {h.qty}</b></li>))}
      </ul>
      {printing && (
        <PrintPortal onDone={() => setPrinting(false)}>
          <CutListDocument project={project} />
        </PrintPortal>
      )}
    </div>
  );
}

function Suivi({ project }: { project: Project }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const events = [
    ...project.history.map((h) => ({ at: h.at, kind: 'status' as const, h })),
    ...project.notes.map((n) => ({ at: n.at, kind: 'note' as const, n })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addNote(project.id, text.trim());
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="suivi">
      <form onSubmit={submit} className="note-form">
        <textarea className="text" rows={2} placeholder="Note interne (non visible par le client)…" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn small" disabled={busy || !text.trim()}>Ajouter la note</button>
        {error && <p className="error">{error}</p>}
      </form>
      <ol className="timeline">
        {events.map((ev, i) => (
          <li key={i} className={ev.kind}>
            <div className="tl-date">{dateTime(ev.at)} · {ev.kind === 'status' ? ev.h.by : ev.n.by}</div>
            {ev.kind === 'status' ? (
              <div>
                Statut : <StatusBadge status={ev.h.status} />
                {ev.h.note && <div className="hint">{ev.h.note}</div>}
              </div>
            ) : (
              <div className="pre">{ev.n.text}</div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
