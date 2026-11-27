import { createDiscordAdapter } from '@mafiabot/platform-discord';
import type { GameRoom } from './game-room.js';
import { withTelemetry, type TelemetryEnv } from './telemetry/index.js';

export { GameRoom } from './game-room.js';

export interface Env extends TelemetryEnv {
  readonly GAME_ROOM: DurableObjectNamespace<GameRoom>;
  readonly DISCORD_PUBLIC_KEY?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    return withTelemetry(request, env, ctx, async () => {
      const url = new URL(request.url);

      if (url.pathname === '/health') {
        return Response.json({ ok: true });
      }

      if (url.pathname === '/interactions/discord') {
        if (!env.DISCORD_PUBLIC_KEY) {
          return new Response('DISCORD_PUBLIC_KEY is not configured', { status: 500 });
        }
        const adapter = createDiscordAdapter({ publicKey: env.DISCORD_PUBLIC_KEY });
        return adapter.handleRequest(request);
      }

      const roomMatch = /^\/rooms\/([^/]+)\/state$/.exec(url.pathname);
      if (roomMatch?.[1]) {
        const id = env.GAME_ROOM.idFromName(roomMatch[1]);
        const stub = env.GAME_ROOM.get(id);
        const state = await stub.getState();
        return Response.json(state);
      }

      return new Response('Not Found', { status: 404 });
    });
  },
} satisfies ExportedHandler<Env>;
