import '@fontsource/doto/latin-900.css';
import '@fontsource/geist/latin-400.css';
import '@fontsource/geist/latin-500.css';
import '@fontsource/geist/latin-600.css';
import '@fontsource/geist-mono/latin-400.css';
import '@fontsource/geist-mono/latin-500.css';
import '@fontsource/geist-mono/latin-600.css';
// tokens, page, primitives first: every other stylesheet builds on them, and a stylesheet loads in the order it is imported.
import './tokens.css';
import './base.css';
import './primitives.css';
import './shadcn.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { start } from './api.js';
import { startLivery } from './look.js';
import { startRoutes } from './route.js';

// The token is read (and its fragment removed) before anything renders, so that no later code sees it in the address bar.
start();
// the view of the address, before the first render: a reload never shows the room first
startRoutes();
// the look of the last visit is on the page before the first render, so that a dark livery never flashes light
startLivery();

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
