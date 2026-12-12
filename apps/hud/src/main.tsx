import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './styles/globals.css';
import { App } from './App';
import { isNativeCapacitor } from './config/defaults';

// Register Service Worker for Web/iPadOS PWA only (never inside Capacitor Android WebView)
if ('serviceWorker' in navigator) {
  if (isNativeCapacitor()) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  } else {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
