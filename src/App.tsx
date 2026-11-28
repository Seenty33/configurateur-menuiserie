import { lazy, Suspense, useEffect } from 'react';
import { useStore, type Step } from './store';
import { StepAgencement, StepEspace, StepFinitions, StepRecap } from './components/Steps';

const Scene = lazy(() => import('./three/Scene').then((m) => ({ default: m.Scene })));

const STEPS: { id: Step; label: string }[] = [
  { id: 'espace', label: 'Espace' },
  { id: 'agencement', label: 'Agencement' },
  { id: 'finitions', label: 'Finitions' },
  { id: 'recap', label: 'Devis' },
];

export default function App() {
  const step = useStore((s) => s.step);
  const setStep = useStore((s) => s.setStep);
  const doorView = useStore((s) => s.doorView);
  const setDoorView = useStore((s) => s.setDoorView);
  const showDims = useStore((s) => s.showDims);
  const toggleDims = useStore((s) => s.toggleDims);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { undo, redo } = useStore.getState();
  const idx = STEPS.findIndex((s) => s.id === step);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest('input, textarea')) return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>Atelier <b>sur mesure</b></span>
        </div>
        <nav className="stepper" aria-label="Étapes">
          {STEPS.map((s, i) => (
            <button key={s.id} className={`${s.id === step ? 'on' : ''} ${i < idx ? 'done' : ''}`} onClick={() => setStep(s.id)} aria-current={s.id === step ? 'step' : undefined}>
              <span className="num">{i + 1}</span>
              <span className="lbl">{s.label}</span>
            </button>
          ))}
        </nav>
        <div className="history">
          <button onClick={undo} disabled={!canUndo} title="Annuler (Ctrl+Z)" aria-label="Annuler">↶</button>
          <button onClick={redo} disabled={!canRedo} title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir">↷</button>
        </div>
      </header>

      <main className="workspace">
        <section className="viewport" aria-label="Vue 3D">
          <Suspense fallback={<div className="loading">Chargement de la vue 3D…</div>}>
            <Scene />
          </Suspense>
          <div className="view-tools">
            <div className="segmented compact">
              {(['fermees', 'ouvertes', 'masquees'] as const).map((v) => (
                <button key={v} className={doorView === v ? 'on' : ''} onClick={() => setDoorView(v)}>
                  {v === 'fermees' ? 'Portes fermées' : v === 'ouvertes' ? 'Ouvertes' : 'Sans portes'}
                </button>
              ))}
            </div>
            <button className={`toggle ${showDims ? 'on' : ''}`} onClick={toggleDims}>Cotes</button>
          </div>
          <p className="view-help">Glisser pour tourner · Molette / pincer pour zoomer · Clic sur un élément pour le modifier</p>
        </section>

        <aside className="panel">
          <div className="panel-body">
            {step === 'espace' && <StepEspace />}
            {step === 'agencement' && <StepAgencement />}
            {step === 'finitions' && <StepFinitions />}
            {step === 'recap' && <StepRecap />}
          </div>
          <footer className="panel-nav">
            <button className="btn ghost" disabled={idx === 0} onClick={() => setStep(STEPS[idx - 1].id)}>Précédent</button>
            {idx < STEPS.length - 1 && <button className="btn" onClick={() => setStep(STEPS[idx + 1].id)}>Suivant : {STEPS[idx + 1].label}</button>}
          </footer>
        </aside>
      </main>
    </div>
  );
}
