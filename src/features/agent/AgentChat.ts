// AgentChat — what the chat shows of the open project: the requests so far, the
// text being written, and whether the user is signed in. It outlives the
// sheet, so that closing the sheet neither stops a request nor loses a text.

import { v4 as uuid } from 'uuid';
import type ProjectHistory from '../project/ProjectHistory';
import AgentError, { type AgentErrorReason } from './AgentError';
import AgentSession, { type AgentOutcome } from './AgentSession';
import { type AgentTransport } from './AgentTransport';
import { type ProjectChange } from './projectChanges';
import { createServerTransport } from './serverTransport';
import { type SongKnowledge } from './SongKnowledge';
import {
  getAccessToken,
  isSignedIn,
  signIn,
  signOut,
  takeReturnedDraft,
} from './signIn';

/** Why there is no reply. */
export type AgentFailure =
  AgentErrorReason | Exclude<AgentOutcome['status'], 'answered' | 'notSent'>;

export type Exchange = {
  /** Also the id of its undo step */
  requestId: string;
  text: string;
  /** `null` while the agent works, and after a failure */
  reply: string | null;
  failure: AgentFailure | null;
  changes: ProjectChange[];
  isNewConversation: boolean;
};

export type AgentChatState = {
  exchanges: Exchange[];
  draft: string;
  isBusy: boolean;
  isSignedIn: boolean;
};

class AgentChat {
  /** The user has just come back from signing in, and wants to go on. */
  readonly isAfterSignIn: boolean;
  private readonly session: AgentSession;
  private readonly listeners = new Set<() => void>();
  private state: AgentChatState = {
    exchanges: [],
    draft: '',
    isBusy: false,
    isSignedIn: isSignedIn(),
  };

  constructor(
    history: ProjectHistory,
    knowledge: SongKnowledge,
    transport: AgentTransport = createServerTransport(getAccessToken),
  ) {
    this.session = new AgentSession(history, knowledge, transport);
    const draft = takeReturnedDraft();
    this.isAfterSignIn = draft !== null;
    if (draft) this.state = { ...this.state, draft };
  }

  // Arrow functions, because React gets them on their own.

  readonly getState = (): AgentChatState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly setDraft = (draft: string): void => this.update({ draft });

  readonly signIn = (): void => signIn(this.state.draft);

  /** Without a text, what is in the field is sent. */
  readonly send = async (text = this.state.draft): Promise<void> => {
    const request = text.trim();
    if (request === '' || this.state.isBusy) return;

    const requestId = uuid();
    const exchange: Exchange = {
      requestId,
      text: request,
      reply: null,
      failure: null,
      changes: [],
      isNewConversation: false,
    };
    const { exchanges } = this.state;
    this.update({
      exchanges: [...exchanges, exchange],
      draft: '',
      isBusy: true,
    });

    const outcome = await this.session.request(request, requestId);
    this.finish(exchange, outcome);
  };

  /** What was changed so far stays, and can be undone. */
  readonly cancel = (): void => this.session.cancel();

  private finish(exchange: Exchange, outcome: AgentOutcome): void {
    const { changes, isNewConversation } = outcome;
    const failure = getFailure(outcome);
    const reply = outcome.status === 'answered' ? outcome.reply : null;
    const finished = {
      ...exchange,
      reply,
      failure,
      changes,
      isNewConversation,
    };

    // Sending a half-done request again would do its first half twice.
    const isWorthKeeping = failure !== null && changes.length === 0;
    const { draft, exchanges } = this.state;
    if (failure === 'signedOut') signOut();
    this.update({
      exchanges: exchanges.with(-1, finished),
      draft: isWorthKeeping && draft === '' ? exchange.text : draft,
      isBusy: false,
      isSignedIn: isSignedIn(),
    });
  }

  private update(change: Partial<AgentChatState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of [...this.listeners]) listener();
  }
}

function getFailure(outcome: AgentOutcome): AgentFailure | null {
  if (outcome.status === 'answered') return null;
  if (outcome.status !== 'notSent') return outcome.status;
  if (outcome.error instanceof AgentError) return outcome.error.reason;
  console.error('[agent] A request failed', outcome.error);
  return 'failed';
}

export default AgentChat;
