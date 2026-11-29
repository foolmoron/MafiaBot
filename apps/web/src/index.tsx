import { render } from 'solid-js/web';
import { App } from './App.js';
// oxlint-disable-next-line import/no-unassigned-import -- Vite CSS side-effect import
import './styles/xp-aim.css';

const root = document.getElementById('root');
if (root) {
  render(() => <App />, root);
}
