import type { MiddlewareHandler } from 'hono';
import { extractClientIp } from './allowlist.js';

export interface RateLimitRule {
  readonly maxRequests: number;
  readonly windowMs: number;
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterMs: number;
}

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

/**
 * In-memory fixed-window rate limiter designed to protect Cloudflare free-tier
 * request and Durable Object quotas.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly now: () => number;
  private readonly maxBuckets: number;

  constructor(options?: { readonly now?: () => number; readonly maxBuckets?: number }) {
    this.now = options?.now ?? (() => Date.now());
    this.maxBuckets = options?.maxBuckets ?? 2_000;
  }

  check(key: string, rule: RateLimitRule): RateLimitDecision {
    const nowMs = this.now();
    const existing = this.buckets.get(key);

    if (!existing || nowMs >= existing.resetAtMs) {
      if (this.buckets.size >= this.maxBuckets) {
        this.pruneExpired(nowMs);
      }
      this.buckets.set(key, {
        count: 1,
        resetAtMs: nowMs + rule.windowMs,
      });
      return {
        allowed: true,
        remaining: Math.max(0, rule.maxRequests - 1),
        retryAfterMs: 0,
      };
    }

    if (existing.count >= rule.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(1, existing.resetAtMs - nowMs),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, rule.maxRequests - existing.count),
      retryAfterMs: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }

  private pruneExpired(nowMs: number): void {
    for (const [key, entry] of this.buckets) {
      if (nowMs >= entry.resetAtMs) {
        this.buckets.delete(key);
      }
    }
  }
}

export const FREE_TIER_LIMITS = {
  httpCreateRoom: { maxRequests: 5, windowMs: 60_000 },
  httpWsUpgrade: { maxRequests: 20, windowMs: 60_000 },
  httpDiscordInteraction: { maxRequests: 60, windowMs: 60_000 },
  httpDefault: { maxRequests: 120, windowMs: 60_000 },
  wsMessage: { maxRequests: 20, windowMs: 10_000 },
  wsFeedback: { maxRequests: 10, windowMs: 300_000 },
  maxWsConnectionsPerRoom: 50,
  maxWsPayloadBytes: 64 * 1024,
  maxWsFeedbackPayloadBytes: 2_500_000,
} as const;

export function selectHttpRateLimitRule(method: string, path: string): RateLimitRule | null {
  if (path === '/health') {
    return null;
  }
  if (method === 'POST' && path === '/rooms') {
    return FREE_TIER_LIMITS.httpCreateRoom;
  }
  if (path.startsWith('/ws/')) {
    return FREE_TIER_LIMITS.httpWsUpgrade;
  }
  if (path.startsWith('/interactions/')) {
    return FREE_TIER_LIMITS.httpDiscordInteraction;
  }
  return FREE_TIER_LIMITS.httpDefault;
}

export function httpRateLimitMiddleware(limiter: FixedWindowRateLimiter): MiddlewareHandler {
  return async (c, next) => {
    const rule = selectHttpRateLimitRule(c.req.method, c.req.path);
    if (!rule) {
      await next();
      return;
    }

    const clientIp = extractClientIp(c.req.raw);
    const key = `${clientIp}:${c.req.method}:${c.req.path.startsWith('/ws/') ? '/ws/*' : c.req.path}`;
    const decision = limiter.check(key, rule);

    if (!decision.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
      c.header('Retry-After', String(retryAfterSec));
      return c.json(
        {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.',
          retryAfterMs: decision.retryAfterMs,
        },
        429,
      );
    }

    await next();
  };
}
