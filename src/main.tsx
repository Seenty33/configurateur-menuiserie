import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// L'espace atelier est chargé à part : il n'alourdit pas le configurateur client.
const AtelierApp = lazy(() => import('./atelier/AtelierApp'));
const isAtelier = window.location.pathname.replace(/\/+$/, '').startsWith('/atelier');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAtelier ? (
      <Suspense fallback={null}>
        <AtelierApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
