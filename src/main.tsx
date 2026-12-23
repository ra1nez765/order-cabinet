import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/sofia-sans';
import '@fontsource-variable/sofia-sans-extra-condensed';
import './styles.css';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);

// Первый показ синхронный: тогда браузер ждёт картинки первого экрана, прежде чем считать страницу загруженной.
flushSync(() =>
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
