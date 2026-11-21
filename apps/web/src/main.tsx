import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/fonts';
import './theme/effects.css';
import '@xyflow/react/dist/style.css';
import { Root } from './Root';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Root pathname={window.location.pathname} />
    </StrictMode>,
  );
}
