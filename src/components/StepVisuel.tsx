import { useRef, useState } from 'react';
import { useStore } from '../store';
import { downloadMontage, generateRender, loadPhoto, useVisual } from '../visual';
import { Icon } from './icons';

export function StepVisuel() {
  const config = useStore((s) => s.config);
  const v = useVisual();
  const input = useRef<HTMLInputElement>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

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
      <p className="hint">Photographiez la pièce, placez le meuble dessus, puis obtenez un rendu réaliste.</p>

      <ol className="howto">
        <li className={v.photo ? 'done' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">1</span>
            <span>Photo de la pièce</span>
          </div>
          <p className="hint">Prenez la photo de face, à hauteur d’yeux, en incluant le sol et le plafond si possible.</p>
          <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="btn small ghost" onClick={() => input.current?.click()}>
            <Icon name="plus" size={16} /> {v.photo ? 'Changer de photo' : 'Ajouter une photo'}
          </button>
          {error && <p className="error">{error}</p>}
        </li>

        <li className={!v.photo ? 'todo' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">2</span>
            <span>Aligner le meuble</span>
          </div>
          <ul className="tips">
            <li><b>Glisser</b> pour pivoter le meuble</li>
            <li><b>Clic droit</b> ou <b>deux doigts</b> pour le déplacer</li>
            <li><b>Molette</b> ou <b>pincer</b> pour l’agrandir ou le réduire</li>
          </ul>
          <div className="row">
            <button className="btn small ghost" disabled={!v.photo} onClick={v.requestRecenter}>Recentrer</button>
            <button className="btn small ghost" disabled={!v.photo} onClick={() => downloadMontage(slug)}>
              <Icon name="download" size={16} /> Photomontage
            </button>
          </div>
        </li>

        <li className={!v.photo ? 'todo' : 'current'}>
          <div className="howto-head">
            <span className="howto-num">3</span>
            <span>Rendu réaliste <span className="badge">IA</span></span>
          </div>
          <p className="hint">
            L’intelligence artificielle transforme le montage en photo réaliste. Le nombre de rendus est limité chaque jour.
          </p>
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>J’accepte que ce montage soit envoyé à notre service de rendu. Il est conservé 24 h au maximum.</span>
          </label>
          <button
            className="btn full"
            disabled={!v.photo || !consent || v.status === 'pending'}
            onClick={() => generateRender(config)}
          >
            {v.status === 'pending' ? (
              <>
                <span className="spinner" /> Rendu en cours…
              </>
            ) : (
              'Générer le rendu réaliste'
            )}
          </button>
          {v.status === 'pending' && <p className="hint center">Comptez de 10 à 40 secondes.</p>}
          {v.remaining !== null && <p className="hint center">{v.remaining > 0 ? `${v.remaining} rendu${v.remaining > 1 ? 's' : ''} restant${v.remaining > 1 ? 's' : ''} aujourd’hui` : 'Plus de rendu disponible aujourd’hui'}</p>}
          {v.message && <p className={v.status === 'error' ? 'error' : 'hint'}>{v.message}</p>}
        </li>
      </ol>
    </div>
  );
}

/** Résultat affiché par-dessus la vue 3D, avec comparaison avant / après. */
export function RenderResult() {
  const { before, after, set } = useVisual();
  const [split, setSplit] = useState(50);
  const name = useStore((s) => s.config.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  if (!before || !after) return null;
  return (
    <div className="result" role="dialog" aria-label="Rendu réaliste">
      <div className="compare">
        <img src={after} alt="Rendu réaliste" />
        <img src={before} alt="Photomontage" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
        <div className="compare-line" style={{ left: `${split}%` }} />
        <span className="compare-tag left">Montage</span>
        <span className="compare-tag right">Rendu IA</span>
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
        <a className="btn small" href={after} download={`${name}-rendu.jpg`}>
          <Icon name="download" size={16} /> Télécharger
        </a>
        <button className="btn small ghost light" onClick={() => set({ before: null, after: null, status: 'idle' })}>
          Fermer
        </button>
      </div>
    </div>
  );
}
