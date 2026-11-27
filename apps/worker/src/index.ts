import { Hono } from 'hono';
import { createDiscordAdapter } from '@mafiabot/platform-discord';
import type { GameRoom } from './game-room.js';
import {
  telemetryMiddleware,
  type TelemetryEnv,
  type TelemetryVariables,
} from './telemetry/index.js';

export { GameRoom } from './game-room.js';

export interface Env extends TelemetryEnv {
  readonly GAME_ROOM: DurableObjectNamespace<GameRoom>;
  readonly DISCORD_PUBLIC_KEY?: string;
}

const app = new Hono<{ Bindings: Env; Variables: TelemetryVariables }>();

app.use('*', telemetryMiddleware());

app.get('/health', (c) => c.json({ ok: true }));

app.post('/interactions/discord', async (c) => {
  if (!c.env.DISCORD_PUBLIC_KEY) {
    return c.text('DISCORD_PUBLIC_KEY is not configured', 500);
  }
  const adapter = createDiscordAdapter({ publicKey: c.env.DISCORD_PUBLIC_KEY });
  return adapter.handleRequest(c.req.raw);
});

app.get('/rooms/:roomId/state', async (c) => {
  const id = c.env.GAME_ROOM.idFromName(c.req.param('roomId'));
  const stub = c.env.GAME_ROOM.get(id);
  const state = await stub.getState();
  return c.json(state);
});

export default app;
