import type {
  FeedbackAttachment,
  FeedbackReceipt,
  FeedbackSubmission,
  PlatformClientAdapter,
  PublicGameView,
  SelfPlayerView,
} from '@mafiabot/platform-core';

export interface WebFeedbackInput {
  readonly description: string;
  readonly screenshot?: FeedbackAttachment | null | undefined;
  readonly roomId?: string | undefined;
  readonly channelId?: string | undefined;
  readonly game?: PublicGameView | null | undefined;
  readonly self?: SelfPlayerView | null | undefined;
}

export function createWebClientAdapter(deps: {
  readonly submitFeedback: (submission: FeedbackSubmission) => Promise<FeedbackReceipt>;
}): PlatformClientAdapter<WebFeedbackInput> {
  return {
    platform: 'web',
    feedback: {
      collectFeedback(input: WebFeedbackInput): Promise<FeedbackSubmission> {
        const version = input.game?.version ?? 'dev';
        const url = typeof window !== 'undefined' ? window.location.href : undefined;
        const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : undefined;

        return Promise.resolve({
          description: input.description.trim(),
          screenshot: input.screenshot ?? null,
          gameState: input.game ?? undefined,
          version,
          context: {
            platform: 'web',
            roomId: input.roomId,
            channelId: input.channelId,
            userId: input.self?.id,
            userName: input.self?.name,
            url,
            userAgent,
            timestampMs: Date.now(),
          },
        });
      },
      submitFeedback(submission: FeedbackSubmission): Promise<FeedbackReceipt> {
        return deps.submitFeedback(submission);
      },
    },
  };
}
