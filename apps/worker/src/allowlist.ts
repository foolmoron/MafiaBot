import type { MiddlewareHandler } from 'hono';

/**
 * Easily editable hardcoded IP allowlist for restricted environments.
 * Add team/tester IPv4 or IPv6 addresses here.
 */
export const IP_ALLOWLIST: readonly string[] = ['127.0.0.1', '::1', '::ffff:127.0.0.1'] as const;

export function normalizeIp(ip: string): string {
  return ip.trim().toLowerCase();
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim().length > 0) {
    return normalizeIp(cfIp);
  }

  const forwardedFor = request.headers.get('X-Forwarded-For');
  if (forwardedFor && forwardedFor.trim().length > 0) {
    const first = forwardedFor.split(',')[0];
    if (first && first.trim().length > 0) {
      return normalizeIp(first);
    }
  }

  return '127.0.0.1';
}

export function parseAllowlist(extraCsv?: string): readonly string[] {
  const entries = new Set<string>(IP_ALLOWLIST.map(normalizeIp));
  if (extraCsv) {
    for (const part of extraCsv.split(',')) {
      const normalized = normalizeIp(part);
      if (normalized.length > 0) {
        entries.add(normalized);
      }
    }
  }
  return [...entries];
}

export function isIpAllowed(ip: string, allowlist: readonly string[]): boolean {
  const normalized = normalizeIp(ip);
  return allowlist.some((allowed) => normalizeIp(allowed) === normalized);
}

export interface AllowlistEnv {
  readonly ALLOWLIST_ENABLED?: string;
  readonly IP_ALLOWLIST?: string;
}

export function isAllowlistEnabled(env: AllowlistEnv): boolean {
  return env.ALLOWLIST_ENABLED === 'true';
}

export function ipAllowlistMiddleware(): MiddlewareHandler<{
  Bindings: AllowlistEnv;
}> {
  return async (c, next) => {
    if (!isAllowlistEnabled(c.env)) {
      await next();
      return;
    }

    if (c.req.path === '/health') {
      await next();
      return;
    }

    const clientIp = extractClientIp(c.req.raw);
    const allowlist = parseAllowlist(c.env.IP_ALLOWLIST);
    if (!isIpAllowed(clientIp, allowlist)) {
      return c.json(
        {
          code: 'FORBIDDEN',
          message: 'Access restricted to allowlisted IPs.',
        },
        403,
      );
    }

    await next();
  };
}
