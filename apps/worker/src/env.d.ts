import type * as WorkerModule from './index.js';

declare global {
  namespace Cloudflare {
    interface Env extends WorkerModule.Env {}
    interface GlobalProps {
      mainModule: typeof WorkerModule;
      durableNamespaces: 'GameRoom';
    }
  }
}
