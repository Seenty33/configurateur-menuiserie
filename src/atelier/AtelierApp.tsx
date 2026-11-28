import { useEffect, useState } from 'react';
import { firebaseEnabled } from '../lib/firebase-config';
import { DEFAULT_TARIFS, type Tarifs } from '../model/quote';
import { loadTarifs, resetPassword, signIn, signOut, watchAuth, type AuthState } from './api';
import { ProjectsView } from './Projects';
import { TarifsView } from './TarifsView';
import './atelier.css';

function Mark() {
  return (
    <svg className="mark" width="22" height="22" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <path d="M10 8v16M16 8v16M22 8v16M16 16h6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="center-page">
      <div className="center-card">
        <div className="brand"><Mark /> <span>Atelier</span></div>
        {children}
      </div>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch {
      setError('E-mail ou mot de passe incorrect.');
    } finally {
      setBusy(false);
    }
  };
  const forgot = async () => {
    if (!email) return setError('Saisissez d’abord votre e-mail.');
    try {
      await resetPassword(email);
      setInfo('Si ce compte existe, un e-mail de réinitialisation vient d’être envoyé.');
    } catch {
      setError('Envoi impossible pour le moment.');
    }
  };
  return (
    <Centered>
      <h2>Connexion</h2>
      <p className="hint">Espace réservé à l’atelier.</p>
      <form onSubmit={submit} className="login">
        <input className="text" type="email" autoComplete="username" placeholder="E-mail" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="text" type="password" autoComplete="current-password" placeholder="Mot de passe" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn full" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        <button type="button" className="link" onClick={forgot}>Mot de passe oublié ?</button>
        {error && <p className="error">{error}</p>}
        {info && <p className="ok">{info}</p>}
      </form>
    </Centered>
  );
}

export default function AtelierApp() {
  const [auth, setAuth] = useState<AuthState>({ kind: firebaseEnabled ? 'loading' : 'signedOut' });
  const [view, setView] = useState<'projets' | 'tarifs'>('projets');
  const [tarifs, setTarifs] = useState<Tarifs>(DEFAULT_TARIFS);

  useEffect(() => {
    document.title = 'Atelier · Configurateur';
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    if (!firebaseEnabled) return;
    let unsub: (() => void) | undefined;
    let alive = true;
    watchAuth(setAuth).then((u) => (alive ? (unsub = u) : u()));
    return () => {
      alive = false;
      unsub?.();
      robots.remove();
    };
  }, []);

  useEffect(() => {
    if (auth.kind === 'admin') loadTarifs().then(setTarifs).catch(() => setTarifs(DEFAULT_TARIFS));
  }, [auth.kind]);

  if (!firebaseEnabled) {
    return (
      <Centered>
        <h2>Firebase n’est pas configuré</h2>
        <p className="hint">Renseignez la configuration web dans <code>src/lib/firebase-config.ts</code> puis redéployez.</p>
      </Centered>
    );
  }
  if (auth.kind === 'loading') return <Centered><p className="hint"><span className="spinner dark" /> Chargement…</p></Centered>;
  if (auth.kind === 'signedOut') return <Login />;
  if (auth.kind === 'forbidden') {
    return (
      <Centered>
        <h2>Accès non autorisé</h2>
        <p className="hint">Connecté en tant que <b>{auth.user.email}</b>.</p>
        {auth.reason === 'missing' && (
          <div className="diag">
            <p><b>Cause :</b> aucun document <code>admins/&lt;UID&gt;</code> ne correspond à ce compte.</p>
            <p className="hint">
              Dans Firestore, la collection doit s’appeler exactement <code>admins</code> et l’ID du document doit être
              exactement l’UID ci-dessous (sans espace, sans « ID automatique »).
            </p>
          </div>
        )}
        {auth.reason === 'rules' && (
          <div className="diag">
            <p><b>Cause :</b> les règles de sécurité Firestore refusent la lecture.</p>
            <p className="hint">
              Elles ne sont probablement pas publiées : Firestore Database → onglet <b>Règles</b> → remplacer tout le
              contenu par celui du fichier <code>firestore.rules</code> du dépôt → <b>Publier</b>, puis rechargez cette page.
            </p>
          </div>
        )}
        {auth.reason === 'error' && (
          <div className="diag">
            <p><b>Cause :</b> erreur inattendue.</p>
            <p className="hint"><code>{auth.detail}</code></p>
          </div>
        )}
        <p className="uid">UID de ce compte : <code>{auth.user.uid}</code></p>
        <div className="row">
          <button className="btn small" onClick={() => location.reload()}>Réessayer</button>
          <button className="btn small ghost" onClick={signOut}>Se déconnecter</button>
        </div>
      </Centered>
    );
  }

  return (
    <div className="atelier">
      <header className="topbar">
        <div className="brand"><Mark /> <span>Atelier</span></div>
        <nav className="steps">
          <button className={view === 'projets' ? 'on' : ''} onClick={() => setView('projets')}><span className="lbl">Projets</span></button>
          <button className={view === 'tarifs' ? 'on' : ''} onClick={() => setView('tarifs')}><span className="lbl">Tarifs</span></button>
        </nav>
        <div className="history user">
          <span className="who">{auth.user.email}</span>
          <button className="btn small ghost" onClick={signOut}>Déconnexion</button>
        </div>
      </header>
      <main className="atelier-main">
        {view === 'projets' ? <ProjectsView tarifs={tarifs} /> : <TarifsView tarifs={tarifs} onSaved={setTarifs} />}
      </main>
    </div>
  );
}
