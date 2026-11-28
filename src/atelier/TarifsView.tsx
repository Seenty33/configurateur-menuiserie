import { useState } from 'react';
import { FINISHES } from '../model/catalog';
import { HARDWARE_LABELS, type Tarifs } from '../model/quote';
import { saveTarifs } from './api';

function Num({ label, value, onChange, unit }: { label: string; value: number; onChange: (v: number) => void; unit: string }) {
  const [draft, setDraft] = useState(String(value));
  return (
    <label className="tarif">
      <span>{label}</span>
      <span className="tarif-input">
        <input
          inputMode="decimal"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(n)) onChange(n);
          }}
        />
        <em>{unit}</em>
      </span>
    </label>
  );
}

export function TarifsView({ tarifs, onSaved }: { tarifs: Tarifs; onSaved: (t: Tarifs) => void }) {
  const [t, setT] = useState(tarifs);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const set = (patch: Partial<Tarifs>) => {
    setT({ ...t, ...patch });
    setState('idle');
  };
  const save = async () => {
    setState('saving');
    try {
      await saveTarifs(t);
      onSaved(t);
      setState('saved');
    } catch {
      setState('error');
    }
  };
  const co = t.company;
  return (
    <div className="tarifs">
      <header className="tarifs-head">
        <div>
          <h2>Tarifs</h2>
          <p className="hint">Prix HT utilisés pour calculer les devis. Les devis déjà enregistrés ne changent pas.</p>
        </div>
        <button className="btn" onClick={save} disabled={state === 'saving'}>
          {state === 'saving' ? 'Enregistrement…' : state === 'saved' ? 'Enregistré ✓' : 'Enregistrer'}
        </button>
      </header>
      {state === 'error' && <p className="error">Enregistrement impossible.</p>}

      <section className="tgroup">
        <h3>Entreprise <small>(en-tête des devis)</small></h3>
        <div className="grid2">
          {(
            [
              ['name', 'Raison sociale'],
              ['siret', 'SIRET'],
              ['address', 'Adresse'],
              ['phone', 'Téléphone'],
              ['email', 'E-mail'],
            ] as [keyof Tarifs['company'], string][]
          ).map(([k, label]) => (
            <label key={k} className="mini">
              {label}
              <input className="text" value={co[k]} onChange={(e) => set({ company: { ...co, [k]: e.target.value } })} />
            </label>
          ))}
        </div>
      </section>

      <section className="tgroup">
        <h3>Panneaux <small>(fourniture + usinage, au m²)</small></h3>
        <div className="tgrid">
          {FINISHES.map((f) => (
            <Num key={f.id} label={`${f.name} · ${f.family}`} unit="€/m²" value={t.materials[f.id] ?? 0} onChange={(v) => set({ materials: { ...t.materials, [f.id]: v } })} />
          ))}
          <Num label="Fond 8 mm" unit="€/m²" value={t.back} onChange={(v) => set({ back: v })} />
          <Num label="Caisson de tiroir 16 mm" unit="€/m²" value={t.drawerBox} onChange={(v) => set({ drawerBox: v })} />
          <Num label="Chutes ajoutées" unit="%" value={t.waste} onChange={(v) => set({ waste: v })} />
        </div>
      </section>

      <section className="tgroup">
        <h3>Quincaillerie <small>(prix unitaire)</small></h3>
        <div className="tgrid">
          {Object.entries(HARDWARE_LABELS).map(([k, label]) => (
            <Num key={k} label={label} unit="€" value={t.hardware[k] ?? 0} onChange={(v) => set({ hardware: { ...t.hardware, [k]: v } })} />
          ))}
        </div>
      </section>

      <section className="tgroup">
        <h3>Main-d’œuvre</h3>
        <div className="tgrid">
          <Num label="Taux horaire" unit="€/h" value={t.hourlyRate} onChange={(v) => set({ hourlyRate: v })} />
          <Num label="Temps par pièce" unit="min" value={t.minutesPerPart} onChange={(v) => set({ minutesPerPart: v })} />
          <Num label="Temps par tiroir" unit="min" value={t.minutesPerDrawer} onChange={(v) => set({ minutesPerDrawer: v })} />
          <Num label="Temps par porte" unit="min" value={t.minutesPerDoor} onChange={(v) => set({ minutesPerDoor: v })} />
        </div>
      </section>

      <section className="tgroup">
        <h3>Livraison, pose et conditions</h3>
        <div className="tgrid">
          <Num label="Livraison" unit="€" value={t.delivery} onChange={(v) => set({ delivery: v })} />
          <Num label="Pose : forfait de base" unit="€" value={t.installBase} onChange={(v) => set({ installBase: v })} />
          <Num label="Pose : par mètre linéaire" unit="€/m" value={t.installPerMeter} onChange={(v) => set({ installPerMeter: v })} />
          <Num label="TVA" unit="%" value={t.vatRate} onChange={(v) => set({ vatRate: v })} />
          <Num label="Validité du devis" unit="jours" value={t.validityDays} onChange={(v) => set({ validityDays: v })} />
          <Num label="Acompte à la commande" unit="%" value={t.depositPct} onChange={(v) => set({ depositPct: v })} />
        </div>
      </section>
    </div>
  );
}
