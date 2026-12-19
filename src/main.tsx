import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// 저장된 테마를 첫 화면 그리기 전에 적용 (깜빡임 방지)
try { document.documentElement.dataset.theme = localStorage.getItem('emotilab.theme') === 'dark' ? 'dark' : 'light'; } catch { document.documentElement.dataset.theme = 'light'; }

createRoot(document.getElementById('root')!).render(<App />);
