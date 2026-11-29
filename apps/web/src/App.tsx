import { Route, Router } from '@solidjs/router';
import type { JSX } from 'solid-js';
import { Room } from './pages/Room.js';
import { SignOn } from './pages/SignOn.js';

export function App(): JSX.Element {
  return (
    <Router>
      <Route path="/" component={SignOn} />
      <Route path="/room/:code" component={Room} />
    </Router>
  );
}
