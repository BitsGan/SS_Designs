import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';
import {MobileShowcase} from './components/MobileShowcase.tsx';
import {isPhone} from './utils/isPhone.ts';

// Phones get the guide only; the studio itself is never started there
const phone = isPhone();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {phone ? <MobileShowcase /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
);
