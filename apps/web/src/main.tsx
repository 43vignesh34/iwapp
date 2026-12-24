// Heading font (ADR 0014): Fontsource's latin subset plus our own ~3 KB Sanskrit-letters subset.
import '@fontsource/noto-serif/latin-500.css';
import './brand/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startFaro } from './telemetry/faro';

const root = document.getElementById('root');
if (!root) throw new Error('#root missing from index.html');
//If root element is missing fail with a proper error message
startFaro(); // browser telemetry, only where VITE_FARO_URL is set (spec §9)
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
