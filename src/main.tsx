import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPdfWorker } from './ui/pdfWorker';
import './index.css';
import App from './App';

initPdfWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
