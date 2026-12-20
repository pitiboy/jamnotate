/**
 * Thread operations on top of the GitHub issue API, implementing the issue mapping (docs/issue-format.md).
 * Only issues carrying the configured jamnotate label are ever read or modified.
 */
import {
  issueTitle,
  pageLabel,
  parseIssueBody,
  parseReplyBody,
  serializeIssueBody,
  serializeReplyBody,
} from '../../shared/issue-format';
import type { Author, CreateThreadInput, Reply, TextAnchor, Thread } from '../../shared/types';
import { GatewayError } from './errors';
import type { GitHubClient, GitHubComment, GitHubIssue } from './github';

export const SYSTEM_MARKER = '<!-- jamnotate:system -->';

const labelNames = (issue: GitHubIssue): string[] =>
  issue.labels.map((l) => (typeof l === 'string' ? l : (l.name ?? '')));

export function issueToThread(issue: GitHubIssue, fallbackPage: string): Thread {
  const parsed = parseIssueBody(issue.body);
  const meta = parsed.meta;
  const closed = issue.state === 'closed';
  const thread: Thread = {
    id: issue.number,
    page: meta?.page ?? fallbackPage,
    anchor: meta?.anchor ?? null,
    body: parsed.text,
    author: { name: meta?.author.name ?? issue.user?.login ?? 'unknown' },
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    state: closed ? 'resolved' : 'open',
    replyCount: issue.comments,
  };
  if (meta?.variant) thread.variant = meta.variant;
  if (closed) thread.resolvedReason = issue.state_reason === 'not_planned' ? 'orphaned' : 'completed';
  return thread;
}

export function commentToReply(c: GitHubComment): Reply | null {
  if ((c.body ?? '').startsWith(SYSTEM_MARKER)) return null;
  const parsed = parseReplyBody(c.body, c.user?.login ?? 'unknown');
  return { id: c.id, body: parsed.text, author: { name: parsed.author.name }, createdAt: c.created_at };
}

export interface ServiceOptions {
  label: string;
  autocloseOrphaned: boolean;
}

export class ThreadService {
  constructor(
    private readonly gh: GitHubClient,
    private readonly opts: ServiceOptions,
  ) {}

  /** Threads of one page: one label-filtered list call (per 100 issues). */
  async listThreads(page: string): Promise<Thread[]> {
    const issues = await this.gh.listIssues([this.opts.label, pageLabel(this.opts.label, page)]);
    return issues.map((i) => issueToThread(i, page)).filter((t) => t.page === page);
  }

  /** Fetch an issue and make sure it is a jamnotate thread (authorisation boundary). */
  private async threadIssue(id: number): Promise<GitHubIssue> {
    const issue = await this.gh.getIssue(id);
    if (issue.pull_request || !labelNames(issue).includes(this.opts.label)) {
      throw new GatewayError('not_found', `issue ${id} is not a jamnotate thread`);
    }
    return issue;
  }

  async getThread(id: number): Promise<Thread> {
    const issue = await this.threadIssue(id);
    const thread = issueToThread(issue, '');
    const comments = issue.comments > 0 ? await this.gh.listComments(id) : [];
    thread.replies = comments.map(commentToReply).filter((r): r is Reply => r !== null);
    return thread;
  }

  async createThread(input: CreateThreadInput, user: Author): Promise<Thread> {
    const page = pageLabel(this.opts.label, input.page);
    await this.gh.ensureLabel(this.opts.label, '5319e7', 'jamnotate comment thread');
    await this.gh.ensureLabel(page, 'c5def5', `jamnotate threads on ${input.page}`.slice(0, 100));
    const body = serializeIssueBody(input.body, {
      page: input.page,
      anchor: input.anchor,
      author: user,
      ...(input.variant ? { variant: input.variant } : {}),
    });
    const issue = await this.gh.createIssue({
      title: issueTitle(input.anchor.exact, input.page),
      body,
      labels: [this.opts.label, page],
    });
    return issueToThread(issue, input.page);
  }

  async reply(id: number, text: string, user: Author): Promise<{ reply: Reply; thread: Thread }> {
    const issue = await this.threadIssue(id);
    const comment = await this.gh.createComment(id, serializeReplyBody(text, user));
    const reply = commentToReply(comment);
    if (!reply) throw new GatewayError('upstream_error', 'created comment could not be read back');
    return { reply, thread: issueToThread(issue, '') };
  }

  async resolve(id: number, reason: 'completed' | 'orphaned'): Promise<Thread> {
    const issue = await this.threadIssue(id);
    if (reason === 'orphaned') {
      if (!this.opts.autocloseOrphaned) throw new GatewayError('forbidden', 'orphan auto-close is disabled');
      if (issue.state === 'closed') return issueToThread(issue, '');
      await this.gh.createComment(
        id,
        `${SYSTEM_MARKER}\nClosed automatically by jamnotate: the commented text can no longer be found on the page.`,
      );
    }
    const updated = await this.gh.updateIssue(id, {
      state: 'closed',
      state_reason: reason === 'orphaned' ? 'not_planned' : 'completed',
    });
    return issueToThread(updated, '');
  }

  async reopen(id: number): Promise<Thread> {
    await this.threadIssue(id);
    return issueToThread(await this.gh.updateIssue(id, { state: 'open', state_reason: 'reopened' }), '');
  }

  /** Attach an (orphaned) thread to new text; reopens a thread that was auto-closed as orphaned. */
  async reanchor(id: number, anchor: TextAnchor): Promise<Thread> {
    const issue = await this.threadIssue(id);
    const parsed = parseIssueBody(issue.body);
    if (!parsed.meta) throw new GatewayError('bad_request', `issue ${id} has no jamnotate metadata`);
    const { schema: _schema, ...meta } = parsed.meta;
    const body = serializeIssueBody(parsed.text, { ...meta, anchor });
    const reopen = issue.state === 'closed' && issue.state_reason === 'not_planned';
    const updated = await this.gh.updateIssue(id, {
      body,
      ...(reopen ? { state: 'open' as const, state_reason: 'reopened' as const } : {}),
    });
    return issueToThread(updated, parsed.meta.page);
  }
}
