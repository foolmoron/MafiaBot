import { z } from 'zod';
import type { FeedbackReceipt, FeedbackSubmission } from '@mafiabot/platform-core';

export interface LinearCreateIssueInput {
  readonly title: string;
  readonly description: string;
  readonly teamId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly projectName: string;
  readonly labelId?: string | undefined;
  readonly labelName: string;
}

export interface LinearCreateIssueResult {
  readonly id: string;
  readonly identifier: string;
  readonly url: string;
}

export interface LinearTransport {
  createIssue(input: LinearCreateIssueInput): Promise<LinearCreateIssueResult>;
}

export interface LinearConfig {
  readonly apiKey?: string | undefined;
  readonly teamId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly projectName?: string | undefined;
  readonly labelId?: string | undefined;
  readonly labelName?: string | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

const DEFAULT_PROJECT_NAME = 'MafiaBot';
const DEFAULT_LABEL_NAME = 'feedback';
const MAX_STATE_JSON_CHARS = 12_000;

export function formatFeedbackIssue(submission: FeedbackSubmission): {
  readonly title: string;
  readonly description: string;
} {
  const summary = submission.description.split('\n')[0]?.trim() ?? 'User feedback';
  const truncatedSummary = summary.length > 80 ? `${summary.slice(0, 77)}...` : summary;
  const title = `[Feedback][${submission.context.platform}] ${truncatedSummary}`;

  const lines: string[] = [
    '## Description',
    submission.description,
    '',
    '## Metadata',
    `- **Platform:** ${submission.context.platform}`,
    `- **Version:** \`${submission.version}\``,
    `- **Timestamp:** ${new Date(submission.context.timestampMs).toISOString()}`,
  ];

  if (submission.context.roomId) {
    lines.push(`- **Room ID:** \`${submission.context.roomId}\``);
  }
  if (submission.context.channelId) {
    lines.push(`- **Channel ID:** \`${submission.context.channelId}\``);
  }
  if (submission.context.userName || submission.context.userId) {
    lines.push(
      `- **User:** ${submission.context.userName ?? 'unknown'} (\`${submission.context.userId ?? 'unknown'}\`)`,
    );
  }
  if (submission.context.url) {
    lines.push(`- **URL:** ${submission.context.url}`);
  }
  if (submission.context.userAgent) {
    lines.push(`- **User-Agent:** ${submission.context.userAgent}`);
  }

  if (submission.screenshot) {
    lines.push('', '## Screenshot');
    lines.push(`- **Filename:** ${submission.screenshot.filename}`);
    lines.push(`- **Content-Type:** ${submission.screenshot.contentType}`);
    if (submission.screenshot.sizeBytes !== undefined) {
      lines.push(`- **Size:** ${String(submission.screenshot.sizeBytes)} bytes`);
    }
    if (submission.screenshot.url) {
      lines.push(`- **URL:** ${submission.screenshot.url}`);
    } else if (submission.screenshot.dataUrl) {
      lines.push(
        `- **Data URL attached:** yes (${String(submission.screenshot.dataUrl.length)} chars)`,
      );
    }
  }

  if (submission.gameState !== undefined) {
    let serialized = '';
    try {
      serialized = JSON.stringify(submission.gameState, null, 2);
    } catch {
      serialized = '"[unserializable game state]"';
    }
    if (serialized.length > MAX_STATE_JSON_CHARS) {
      serialized = `${serialized.slice(0, MAX_STATE_JSON_CHARS)}\n... (truncated)`;
    }
    lines.push('', '## Game State', '```json', serialized, '```');
  }

  return {
    title,
    description: lines.join('\n'),
  };
}

const linearGraphqlErrorSchema = z.object({
  message: z.string().optional(),
});

const linearIssueCreateResponseSchema = z.object({
  data: z
    .object({
      issueCreate: z
        .object({
          success: z.boolean().optional(),
          issue: z
            .object({
              id: z.string(),
              identifier: z.string(),
              url: z.string(),
            })
            .optional(),
        })
        .optional(),
    })
    .optional(),
  errors: z.array(linearGraphqlErrorSchema).optional(),
});

const linearNodeIdLookupSchema = z.object({
  data: z
    .object({
      issueLabels: z.object({ nodes: z.array(z.object({ id: z.string() })) }).optional(),
      projects: z.object({ nodes: z.array(z.object({ id: z.string() })) }).optional(),
    })
    .optional(),
  errors: z.array(linearGraphqlErrorSchema).optional(),
});

async function executeLinearGraphql(
  fetchImpl: typeof fetch,
  apiKey: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetchImpl('https://api.linear.app/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: apiKey,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`Linear API returned HTTP ${String(response.status)}`);
  }

  return response.json();
}

export function createLinearGraphqlTransport(config: {
  readonly apiKey: string;
  readonly fetchFn?: typeof fetch | undefined;
}): LinearTransport {
  const fetchImpl = config.fetchFn ?? fetch;

  return {
    async createIssue(input: LinearCreateIssueInput): Promise<LinearCreateIssueResult> {
      let resolvedLabelId = input.labelId;
      let resolvedProjectId = input.projectId;

      if (!resolvedLabelId || !resolvedProjectId) {
        const lookupQuery = `
          query ResolveMetadata($labelName: String!, $projectName: String!) {
            issueLabels(filter: { name: { eqIgnoreCase: $labelName } }, first: 1) {
              nodes { id }
            }
            projects(filter: { name: { eqIgnoreCase: $projectName } }, first: 1) {
              nodes { id }
            }
          }
        `;
        try {
          const lookupRaw = await executeLinearGraphql(fetchImpl, config.apiKey, lookupQuery, {
            labelName: input.labelName,
            projectName: input.projectName,
          });
          const lookupParsed = linearNodeIdLookupSchema.safeParse(lookupRaw);
          if (lookupParsed.success) {
            resolvedLabelId ??= lookupParsed.data.data?.issueLabels?.nodes[0]?.id;
            resolvedProjectId ??= lookupParsed.data.data?.projects?.nodes[0]?.id;
          }
        } catch {
          // Proceed with issue creation even if metadata lookup fails.
        }
      }

      const mutation = `
        mutation IssueCreate($input: IssueCreateInput!) {
          issueCreate(input: $input) {
            success
            issue {
              id
              identifier
              url
            }
          }
        }
      `;

      const variables: Record<string, unknown> = {
        input: {
          title: input.title,
          description: input.description,
          ...(input.teamId ? { teamId: input.teamId } : {}),
          ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
          ...(resolvedLabelId ? { labelIds: [resolvedLabelId] } : {}),
        },
      };

      const raw = await executeLinearGraphql(fetchImpl, config.apiKey, mutation, variables);
      const parsed = linearIssueCreateResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error('Linear API returned an unexpected response payload');
      }

      const body = parsed.data;
      if (body.errors && body.errors.length > 0) {
        const msg = body.errors.map((e) => e.message ?? 'Unknown error').join('; ');
        throw new Error(`Linear GraphQL error: ${msg}`);
      }

      const issue = body.data?.issueCreate?.issue;
      if (!body.data?.issueCreate?.success || !issue) {
        throw new Error('Linear issueCreate did not return a created issue');
      }

      return {
        id: issue.id,
        identifier: issue.identifier,
        url: issue.url,
      };
    },
  };
}

export async function submitFeedbackToLinear(
  submission: FeedbackSubmission,
  config: LinearConfig,
  transport?: LinearTransport,
): Promise<FeedbackReceipt> {
  const projectName = config.projectName ?? DEFAULT_PROJECT_NAME;
  const labelName = config.labelName ?? DEFAULT_LABEL_NAME;
  const formatted = formatFeedbackIssue(submission);

  const activeTransport =
    transport ??
    (config.apiKey
      ? createLinearGraphqlTransport({
          apiKey: config.apiKey,
          fetchFn: config.fetchFn,
        })
      : null);

  if (!activeTransport) {
    const localId = `LOCAL-FB-${String(submission.context.timestampMs)}`;
    return {
      accepted: true,
      ticketId: localId,
      message: `Feedback recorded locally (${localId}; Linear API key not configured).`,
    };
  }

  const created = await activeTransport.createIssue({
    title: formatted.title,
    description: formatted.description,
    teamId: config.teamId,
    projectId: config.projectId,
    projectName,
    labelId: config.labelId,
    labelName,
  });

  return {
    accepted: true,
    ticketId: created.identifier,
    ticketUrl: created.url,
    message: `Feedback submitted as Linear ticket ${created.identifier}.`,
  };
}
