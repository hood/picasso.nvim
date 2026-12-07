import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

// No StrictMode: its double-invoked effects would boot nvim.wasm twice.
createRoot(document.getElementById('root')!).render(<App />);
