import { Hono } from 'hono';
import { createDiscordAdapter } from '@mafiabot/platform-discord';
import { ipAllowlistMiddleware, isAllowlistEnabled, type AllowlistEnv } from './allowlist.js';
import type { GameRoom } from './game-room.js';
import { FixedWindowRateLimiter, httpRateLimitMiddleware } from './rate-limit.js';
import {
  telemetryMiddleware,
  type TelemetryEnv,
  type TelemetryVariables,
} from './telemetry/index.js';

export { GameRoom } from './game-room.js';
export { IP_ALLOWLIST, extractClientIp, isIpAllowed } from './allowlist.js';
export { deriveIpUsernamePlayerId } from './identity.js';
export { FixedWindowRateLimiter, FREE_TIER_LIMITS } from './rate-limit.js';
export {
  createLinearGraphqlTransport,
  formatFeedbackIssue,
  submitFeedbackToLinear,
  type LinearConfig,
  type LinearCreateIssueInput,
  type LinearCreateIssueResult,
  type LinearTransport,
} from './linear.js';

export interface Env extends TelemetryEnv, AllowlistEnv {
  readonly GAME_ROOM: DurableObjectNamespace<GameRoom>;
  readonly ASSETS?: Fetcher;
  readonly DISCORD_PUBLIC_KEY?: string;
  readonly DISCORD_BOT_TOKEN?: string;
  readonly GAME_VERSION?: string;
  readonly IDENTITY_SALT?: string;
  readonly LINEAR_API_KEY?: string;
  readonly LINEAR_TEAM_ID?: string;
  readonly LINEAR_PROJECT_ID?: string;
  readonly LINEAR_FEEDBACK_LABEL?: string;
  readonly LINEAR_FEEDBACK_LABEL_ID?: string;
}

export const httpRateLimiter = new FixedWindowRateLimiter();

const SHORTCODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(length = 4): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < length; i++) {
    const b = bytes[i] ?? 0;
    code += SHORTCODE_ALPHABET[b % SHORTCODE_ALPHABET.length] ?? 'A';
  }
  return code;
}

const app = new Hono<{ Bindings: Env; Variables: TelemetryVariables }>();

app.use('*', telemetryMiddleware());
app.use('*', ipAllowlistMiddleware());
app.use('*', httpRateLimitMiddleware(httpRateLimiter));

app.onError((err, c) => {
  const telemetry = c.get('telemetry');
  telemetry.logger.error('Unhandled worker error', { error: err.message });
  return c.json(
    {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred.',
    },
    500,
  );
});

app.get('/health', (c) => c.json({ ok: true }));

app.post('/rooms', (c) => {
  const roomId = generateRoomCode(4);
  return c.json({ roomId }, 201);
});

app.get('/ws/:roomId', async (c) => {
  const roomId = c.req.param('roomId').toUpperCase();
  const id = c.env.GAME_ROOM.idFromName(roomId);
  const stub = c.env.GAME_ROOM.get(id);
  const forwardUrl = new URL(c.req.url);
  forwardUrl.searchParams.set('roomId', roomId);
  return stub.fetch(new Request(forwardUrl.toString(), c.req.raw));
});

app.post('/interactions/discord', async (c) => {
  if (!c.env.DISCORD_PUBLIC_KEY) {
    return c.text('DISCORD_PUBLIC_KEY is not configured', 500);
  }
  const adapter = createDiscordAdapter({
    publicKey: c.env.DISCORD_PUBLIC_KEY,
    ...(c.env.DISCORD_BOT_TOKEN ? { botToken: c.env.DISCORD_BOT_TOKEN } : {}),
  });
  return adapter.handleIncoming(c.req.raw, async (event) => {
    const id = c.env.GAME_ROOM.idFromName(event.channelId);
    const stub = c.env.GAME_ROOM.get(id);
    const result = await stub.dispatchInput(event);
    return {
      reply: result.reply ?? `Processed ${event.type}`,
      ephemeral: result.ephemeral ?? true,
    };
  });
});

app.all('*', async (c) => {
  if (isAllowlistEnabled(c.env) && c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.notFound();
});

export default app;
