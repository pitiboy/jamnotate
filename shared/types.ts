/** Types shared by the browser bundle and the gateway (the gateway API contract). */

/** W3C Text Quote Selector style anchor. All strings are whitespace-normalised. */
export interface TextAnchor {
  exact: string;
  prefix: string;
  suffix: string;
  /** Id of the nearest preceding heading, a hint for humans and for re-anchoring. */
  headingId?: string;
}

/** Public view of a person. E-mail addresses are never sent to the browser. */
export interface PublicAuthor {
  name: string;
}

export interface Author extends PublicAuthor {
  email?: string;
}

export type ThreadState = 'open' | 'resolved';
/** Why a thread was resolved: `completed` (resolved by a user) or `orphaned` (its text disappeared). */
export type ResolvedReason = 'completed' | 'orphaned';

export interface Reply {
  id: number;
  body: string;
  author: PublicAuthor;
  createdAt: string;
}

export interface Thread {
  /** The GitHub issue number. */
  id: number;
  page: string;
  /** `null` when the issue has no readable anchor (hand-edited): shown in the orphaned list. */
  anchor: TextAnchor | null;
  variant?: string;
  body: string;
  author: PublicAuthor;
  createdAt: string;
  updatedAt: string;
  state: ThreadState;
  resolvedReason?: ResolvedReason;
  replyCount: number;
  /** Present when the thread was fetched individually. */
  replies?: Reply[];
}

export interface CreateThreadInput {
  page: string;
  anchor: TextAnchor;
  body: string;
  variant?: string;
}

export interface ApiError {
  error: { code: ErrorCode; message: string };
}

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'method_not_allowed'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'rate_limited'
  | 'upstream_error'
  | 'not_configured'
  | 'internal';
