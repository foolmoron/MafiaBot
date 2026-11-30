import { describe, expect, it, vi } from 'vitest';
import type { FeedbackSubmission } from '@mafiabot/platform-core';
import {
  IP_ALLOWLIST,
  extractClientIp,
  isAllowlistEnabled,
  isIpAllowed,
  parseAllowlist,
} from './allowlist.js';
import { deriveIpUsernamePlayerId } from './identity.js';
import {
  createLinearGraphqlTransport,
  formatFeedbackIssue,
  submitFeedbackToLinear,
  type LinearCreateIssueInput,
  type LinearTransport,
} from './linear.js';
import { FixedWindowRateLimiter, FREE_TIER_LIMITS, selectHttpRateLimitRule } from './rate-limit.js';

describe('IP allowlist', () => {
  it('includes loopback addresses in the hardcoded default allowlist', () => {
    expect(IP_ALLOWLIST).toContain('127.0.0.1');
    expect(IP_ALLOWLIST).toContain('::1');
  });

  it('extracts client IP from CF-Connecting-IP, then X-Forwarded-For, then fallback', () => {
    const cfReq = new Request('http://example.com', {
      headers: { 'CF-Connecting-IP': '203.0.113.10', 'X-Forwarded-For': '198.51.100.5' },
    });
    expect(extractClientIp(cfReq)).toBe('203.0.113.10');

    const xffReq = new Request('http://example.com', {
      headers: { 'X-Forwarded-For': '198.51.100.5, 10.0.0.1' },
    });
    expect(extractClientIp(xffReq)).toBe('198.51.100.5');

    const plainReq = new Request('http://example.com');
    expect(extractClientIp(plainReq)).toBe('127.0.0.1');
  });

  it('permits allowlisted IPs and rejects others', () => {
    const allowlist = parseAllowlist('203.0.113.42, 198.51.100.9');
    expect(isIpAllowed('127.0.0.1', allowlist)).toBe(true);
    expect(isIpAllowed('203.0.113.42', allowlist)).toBe(true);
    expect(isIpAllowed('192.0.2.99', allowlist)).toBe(false);
  });

  it('enables allowlist only when ALLOWLIST_ENABLED is true', () => {
    expect(isAllowlistEnabled({ ALLOWLIST_ENABLED: 'true' })).toBe(true);
    expect(isAllowlistEnabled({ ALLOWLIST_ENABLED: 'false' })).toBe(false);
    expect(isAllowlistEnabled({})).toBe(false);
  });
});

describe('IP+username identity', () => {
  it('derives deterministic opaque player IDs from IP + username without leaking raw IP', async () => {
    const id1 = await deriveIpUsernamePlayerId('203.0.113.10', 'Alice');
    const id2 = await deriveIpUsernamePlayerId('203.0.113.10', '  alice  ');
    const diffUser = await deriveIpUsernamePlayerId('203.0.113.10', 'Bob');
    const diffIp = await deriveIpUsernamePlayerId('203.0.113.11', 'Alice');

    expect(id1).toBe(id2);
    expect(id1).toMatch(/^u_[0-9a-f]{16}$/);
    expect(id1).not.toContain('203.0.113.10');
    expect(id1).not.toBe(diffUser);
    expect(id1).not.toBe(diffIp);
  });
});

describe('free-tier rate limiter', () => {
  it('enforces maxRequests within window and resets after window expires', () => {
    let nowMs = 1_000;
    const limiter = new FixedWindowRateLimiter({ now: () => nowMs });
    const rule = { maxRequests: 2, windowMs: 10_000 };

    expect(limiter.check('ip:route', rule)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterMs: 0,
    });
    expect(limiter.check('ip:route', rule)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterMs: 0,
    });

    const blocked = limiter.check('ip:route', rule);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(10_000);

    nowMs += 10_000;
    expect(limiter.check('ip:route', rule).allowed).toBe(true);
  });

  it('selects appropriate free-tier rules per route', () => {
    expect(selectHttpRateLimitRule('GET', '/health')).toBeNull();
    expect(selectHttpRateLimitRule('POST', '/rooms')).toEqual(FREE_TIER_LIMITS.httpCreateRoom);
    expect(selectHttpRateLimitRule('GET', '/ws/ABCD')).toEqual(FREE_TIER_LIMITS.httpWsUpgrade);
    expect(selectHttpRateLimitRule('POST', '/interactions/discord')).toEqual(
      FREE_TIER_LIMITS.httpDiscordInteraction,
    );
  });
});

describe('Linear feedback submission', () => {
  const sampleSubmission: FeedbackSubmission = {
    description: 'Vote tally did not update after /unvote',
    screenshot: {
      filename: 'screenshot.png',
      contentType: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      sizeBytes: 128,
    },
    gameState: { id: 'ABCD', version: 'abc1234', phase: 'day', day: 1 },
    version: 'abc1234',
    context: {
      platform: 'web',
      roomId: 'ABCD',
      userId: 'u_1234567890abcdef',
      userName: 'Alice',
      timestampMs: 1_700_000_000_000,
    },
  };

  it('formats feedback issue with description, metadata, screenshot, and game state', () => {
    const formatted = formatFeedbackIssue(sampleSubmission);
    expect(formatted.title).toBe('[Feedback][web] Vote tally did not update after /unvote');
    expect(formatted.description).toContain('abc1234');
    expect(formatted.description).toContain('screenshot.png');
    expect(formatted.description).toContain('"phase": "day"');
  });

  it('submits feedback via injected Linear transport with MafiaBot project and label', async () => {
    const calls: LinearCreateIssueInput[] = [];
    const mockTransport: LinearTransport = {
      createIssue(input) {
        calls.push(input);
        return Promise.resolve({
          id: 'issue-uuid-1',
          identifier: 'ME-999',
          url: 'https://linear.app/foolmoron/issue/ME-999',
        });
      },
    };

    const receipt = await submitFeedbackToLinear(
      sampleSubmission,
      { labelName: 'player-feedback', projectName: 'MafiaBot' },
      mockTransport,
    );

    expect(receipt).toEqual({
      accepted: true,
      ticketId: 'ME-999',
      ticketUrl: 'https://linear.app/foolmoron/issue/ME-999',
      message: 'Feedback submitted as Linear ticket ME-999.',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.projectName).toBe('MafiaBot');
    expect(calls[0]?.labelName).toBe('player-feedback');
  });

  it('falls back to local receipt when LINEAR_API_KEY is not configured', async () => {
    const receipt = await submitFeedbackToLinear(sampleSubmission, {});
    expect(receipt.accepted).toBe(true);
    expect(receipt.ticketId).toMatch(/^LOCAL-FB-/);
  });

  it('sends GraphQL metadata lookup and issueCreate mutation via createLinearGraphqlTransport', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              issueLabels: { nodes: [{ id: 'label-uuid-1' }] },
              projects: { nodes: [{ id: 'project-uuid-1' }] },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              issueCreate: {
                success: true,
                issue: {
                  id: 'uuid-1',
                  identifier: 'ME-1000',
                  url: 'https://linear.app/foolmoron/issue/ME-1000',
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const transport = createLinearGraphqlTransport({
      apiKey: 'lin_api_test',
      fetchFn: mockFetch,
    });
    const created = await transport.createIssue({
      title: 'Test',
      description: 'Desc',
      projectName: 'MafiaBot',
      labelName: 'feedback',
    });

    expect(created.identifier).toBe('ME-1000');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const rawBody = mockFetch.mock.calls[1]?.[1]?.body;
    const secondCallBody = typeof rawBody === 'string' ? rawBody : '';
    expect(secondCallBody).toContain('label-uuid-1');
    expect(secondCallBody).toContain('project-uuid-1');
  });
});
