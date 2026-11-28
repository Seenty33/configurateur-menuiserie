import { useRef, useState } from 'react';
import { useStore } from '../store';
import { generateRender, loadPhoto, PLACEMENT_LABELS, useVisual, type Placement } from '../visual';
import { Icon } from './icons';
import { Segmented } from './fields';

export function StepVisuel() {
  const config = useStore((s) => s.config);
  const v = useVisual();
  const input = useRef<HTMLInputElement>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file?: File) => {
    if (!file) return;
    setError(null);
    try {
      v.setPhoto(await loadPhoto(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Photo illisible.');
    }
  };

  return (
    <div className="step">
      <h2>Chez vous</h2>
      <p className="hint">
        Envoyez une photo de votre pièce : l’intelligence artificielle (Gemini) y installe votre meuble pour vous aider à vous projeter.
      </p>

      <ol className="howto">
        <li className={v.photo ? 'done' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">1</span>
            <span>Photo de la pièce</span>
          </div>
          <p className="hint">De face, à hauteur d’yeux, en cadrant tout le mur qui recevra le meuble, du sol au plafond.</p>
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          {v.photo ? (
            <button className="photo-thumb" onClick={() => input.current?.click()} title="Changer de photo">
              <img src={v.photo} alt="Votre pièce" />
              <span>Changer de photo</span>
            </button>
          ) : (
            <button className="btn small ghost" onClick={() => input.current?.click()}>
              <Icon name="plus" size={16} /> Ajouter une photo
            </button>
          )}
          {error && <p className="error">{error}</p>}
        </li>

        <li className={!v.photo ? 'todo' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">2</span>
            <span>Emplacement du meuble</span>
          </div>
          <Segmented<Placement>
            value={v.placement}
            options={(Object.keys(PLACEMENT_LABELS) as Placement[]).map((p) => ({ value: p, label: PLACEMENT_LABELS[p] }))}
            onChange={(placement) => v.set({ placement })}
          />
          <p className="hint">
            Votre photo est envoyée avec le rendu 3D du meuble, son plan coté, ses dimensions et ses finitions, et la consigne : « Aide-moi à me projeter avec ce meuble dans cette pièce. »
          </p>
        </li>

        <li className={!v.photo ? 'todo' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">3</span>
            <span>Projection réaliste <span className="badge">IA</span></span>
          </div>
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>J’accepte que ma photo soit envoyée à notre service de rendu. Elle est conservée 24 h au maximum.</span>
          </label>
          <button className="btn full" disabled={!v.photo || !consent || v.status === 'pending'} onClick={() => generateRender(config)}>
            {v.status === 'pending' ? (
              <>
                <span className="spinner" /> Projection en cours…
              </>
            ) : (
              'Voir le meuble chez moi'
            )}
          </button>
          {v.status === 'pending' && <p className="hint center">Comptez de 10 à 60 secondes.</p>}
          {v.remaining !== null && (
            <p className="hint center">
              {v.remaining > 0
                ? `${v.remaining} projection${v.remaining > 1 ? 's' : ''} restante${v.remaining > 1 ? 's' : ''} aujourd’hui`
                : 'Plus de projection disponible aujourd’hui'}
            </p>
          )}
          {v.message && v.status !== 'pending' && <p className={v.status === 'error' ? 'error' : 'hint'}>{v.message}</p>}
          {v.after && v.status !== 'pending' && (
            <button className="link" onClick={() => v.set({ status: 'done' })}>Revoir la dernière projection</button>
          )}
        </li>
      </ol>
      <p className="hint small-print">
        Image indicative générée par intelligence artificielle : les cotes exactes sont relevées sur place avant fabrication.
      </p>
    </div>
  );
}

/** Résultat affiché par-dessus la vue 3D, avec comparaison avant / après. */
export function RenderResult() {
  const { before, after, furniture, plan, status, message, set } = useVisual();
  const [split, setSplit] = useState(50);
  const name = useStore((s) => s.config.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // Toujours un retour visible au centre de la vue, quelle que soit la position du panneau.
  if (status === 'pending' || status === 'error') {
    return (
      <div className={`render-status ${status}`} role="status" aria-live="polite">
        {status === 'pending' ? <span className="spinner" /> : <Icon name="alert" size={18} />}
        <span>{status === 'pending' ? message ?? 'Projection en cours…' : message}</span>
        {status === 'error' && (
          <button className="icon-btn" aria-label="Fermer" onClick={() => set({ status: 'idle', message: null })}>
            ✕
          </button>
        )}
      </div>
    );
  }
  if (!before || !after || status !== 'done') return null;
  return (
    <div className="result" role="dialog" aria-label="Projection réaliste">
      <div className="compare">
        <img src={after} alt="Projection du meuble dans la pièce" />
        <img src={before} alt="Votre pièce" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
        <div className="compare-line" style={{ left: `${split}%` }} />
        <span className="compare-tag left">Votre pièce</span>
        <span className="compare-tag right">Projection IA</span>
        <div className="compare-refs">
          {furniture && (
            <figure className="compare-ref">
              <img src={furniture} alt="Meuble envoyé" />
              <figcaption>Meuble envoyé</figcaption>
            </figure>
          )}
          {plan && (
            <figure className="compare-ref">
              <img src={plan} alt="Plan envoyé" />
              <figcaption>Plan envoyé</figcaption>
            </figure>
          )}
        </div>
        <input
          className="compare-range"
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label="Comparer avant et après"
        />
      </div>
      <div className="result-actions">
        <a className="btn small" href={after} download={`${name}-projection.jpg`}>
          <Icon name="download" size={16} /> Télécharger
        </a>
        <button className="btn small ghost light" onClick={() => set({ status: 'idle' })}>
          Fermer
        </button>
      </div>
    </div>
  );
}
