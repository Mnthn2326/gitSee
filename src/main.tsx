import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import '@fontsource/shantell-sans/600.css';
import '@fontsource/shantell-sans/700.css';
import '@fontsource/shantell-sans/800.css';
import '@fontsource-variable/recursive/full.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
