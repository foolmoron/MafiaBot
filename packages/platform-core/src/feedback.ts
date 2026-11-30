import { z } from 'zod';
import type { PlatformId } from './types.js';

export const feedbackAttachmentSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(128),
  dataUrl: z.string().min(1).max(2_000_000).optional(),
  url: z.string().trim().min(1).max(2048).optional(),
  sizeBytes: z.number().int().nonnegative().max(10_000_000).optional(),
});

export interface FeedbackAttachment {
  readonly filename: string;
  readonly contentType: string;
  readonly dataUrl?: string | undefined;
  readonly url?: string | undefined;
  readonly sizeBytes?: number | undefined;
}

export const feedbackContextSchema = z.object({
  platform: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .transform((value): PlatformId => value),
  roomId: z.string().trim().min(1).max(128).optional(),
  channelId: z.string().trim().min(1).max(128).optional(),
  userId: z.string().trim().min(1).max(128).optional(),
  userName: z.string().trim().min(1).max(128).optional(),
  url: z.string().trim().min(1).max(2048).optional(),
  userAgent: z.string().trim().min(1).max(512).optional(),
  timestampMs: z.number().nonnegative(),
  extra: z.record(z.string().max(64), z.string().max(512)).optional(),
});

export interface FeedbackContext {
  readonly platform: PlatformId;
  readonly roomId?: string | undefined;
  readonly channelId?: string | undefined;
  readonly userId?: string | undefined;
  readonly userName?: string | undefined;
  readonly url?: string | undefined;
  readonly userAgent?: string | undefined;
  readonly timestampMs: number;
  readonly extra?: Readonly<Record<string, string>> | undefined;
}

export const feedbackSubmissionSchema = z.object({
  description: z.string().trim().min(1).max(4000),
  screenshot: feedbackAttachmentSchema.nullable(),
  gameState: z.unknown().optional(),
  version: z.string().trim().min(1).max(128),
  context: feedbackContextSchema,
});

export interface FeedbackSubmission {
  readonly description: string;
  readonly screenshot: FeedbackAttachment | null;
  readonly gameState?: unknown;
  readonly version: string;
  readonly context: FeedbackContext;
}

export const feedbackReceiptSchema = z.object({
  accepted: z.boolean(),
  ticketId: z.string().min(1).optional(),
  ticketUrl: z.string().min(1).optional(),
  message: z.string().min(1),
});

export interface FeedbackReceipt {
  readonly accepted: boolean;
  readonly ticketId?: string | undefined;
  readonly ticketUrl?: string | undefined;
  readonly message: string;
}

export interface PlatformFeedbackTool<TInput = FeedbackSubmission> {
  collectFeedback(input: TInput): Promise<FeedbackSubmission>;
  submitFeedback(submission: FeedbackSubmission): Promise<FeedbackReceipt>;
}

export interface PlatformClientAdapter<TFeedbackInput = FeedbackSubmission> {
  readonly platform: PlatformId;
  readonly feedback: PlatformFeedbackTool<TFeedbackInput>;
}
