import z from 'zod';

/**
 * The request body for `POST /api/v1/chat`.
 *
 * 500 characters is the PRD's cap and it is enforced here, server-side, so the
 * widget's own counter is a convenience rather than the control. `.strict()`
 * rejects extra keys, so a client cannot smuggle in fields hoping a future
 * version reads them.
 */
export const SAskDto = z
  .object({
    question: z
      .string()
      .trim()
      .min(1, 'Ask a question.')
      .max(500, 'Questions are limited to 500 characters.'),
  })
  .strict();

export type TAskDto = z.infer<typeof SAskDto>;

/** The response body. `sources` is empty whenever the answer is a refusal. */
export interface AskResponse {
  answer: string;
  /** Display labels of the files the answer came from, e.g. ["Resume"]. */
  sources: string[];
}
