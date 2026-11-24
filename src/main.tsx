import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './data/sync'; // 서버를 연결하면 바뀐 자료를 올리는 고리(지금은 연결된 서버가 없어 쉬고 있다)
import { setupServices } from './services/setup';
import './ui/styles.css';

setupServices();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 배포판에서만 오프라인 지원을 켠다(개발 중에는 바뀐 코드가 바로 보여야 해서 끈다).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
}
