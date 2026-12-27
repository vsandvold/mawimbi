// AgentSession — the conversation with the agent, and the loop that carries
// out a request (spec 012, decision 2). It knows neither React nor Tone, so
// that tests and the evaluation run the same code as the app.

import type { Beta } from '@anthropic-ai/sdk/resources';
import { v4 as uuid } from 'uuid';
import {
  type AgentAnswer,
  type AgentMessage,
  type AgentTransport,
} from './AgentTransport';
import { describeProject } from './describeProject';
import {
  EDIT_TOOL_NAME,
  runEditTool,
  type EditableProject,
  type EditToolResult,
} from './editTool';
import { joinChanges, type ProjectChange } from './projectChanges';
import { type SongKnowledge } from './SongKnowledge';
import TrackNames from './TrackNames';

const MAX_CALLS_PER_REQUEST = 5;
const MAX_REQUESTS_PER_CONVERSATION = 20;

type RequestEnd =
  | { status: 'answered'; reply: string }
  | { status: 'cancelled' }
  // The model declined, for reasons of safety
  | { status: 'refused' }
  // The answer was cut off, or was no answer
  | { status: 'unusable' }
  | { status: 'tooManyCalls' }
  | { status: 'notSent'; error: unknown };

/**
 * How a request ended, and what it changed. Edits made before a request fails
 * or is cancelled stay: they are heard already, and one undo reverses them.
 */
export type AgentOutcome = RequestEnd & {
  changes: ProjectChange[];
  /** The agent no longer knew what was said before this request. */
  isNewConversation: boolean;
};

class AgentSession {
  private readonly trackNames = new TrackNames();
  private conversation: AgentMessage[] = [];
  private requestCount = 0;
  private abortController: AbortController | null = null;

  constructor(
    private readonly project: EditableProject,
    private readonly knowledge: SongKnowledge,
    private readonly transport: AgentTransport,
  ) {}

  get isBusy(): boolean {
    return this.abortController !== null;
  }

  /** `requestId` also names the undo step of what the request changes. */
  async request(text: string, requestId = uuid()): Promise<AgentOutcome> {
    if (this.isBusy) throw new Error('A request is already under way');
    const abortController = new AbortController();
    this.abortController = abortController;

    const isNewConversation =
      this.requestCount === MAX_REQUESTS_PER_CONVERSATION;
    if (isNewConversation) {
      this.conversation = [];
      this.requestCount = 0;
    }

    try {
      const outcome = await this.carryOut(
        text,
        requestId,
        abortController.signal,
      );
      return { ...outcome, isNewConversation };
    } finally {
      this.abortController = null;
    }
  }

  /** Nothing is changed after this, whatever the model still answers. */
  cancel(): void {
    this.abortController?.abort();
  }

  // Only an answered request becomes part of the conversation. What was there
  // is never changed, since the model refuses its own earlier thinking if
  // anything before it is different.
  private async carryOut(text: string, requestId: string, signal: AbortSignal) {
    const messages = [...this.conversation, this.createRequest(text)];
    let changes: ProjectChange[] = [];

    for (let call = 1; call <= MAX_CALLS_PER_REQUEST; call++) {
      let answer: AgentAnswer;
      try {
        answer = await this.transport.send([...messages], signal);
      } catch (error) {
        return signal.aborted
          ? { status: 'cancelled' as const, changes }
          : { status: 'notSent' as const, error, changes };
      }
      if (signal.aborted) return { status: 'cancelled' as const, changes };

      messages.push({ role: 'assistant', content: answer.content });
      const end = readEnd(answer);
      if (end !== null) {
        if (end.status === 'answered') {
          this.conversation = messages;
          this.requestCount++;
        }
        return { ...end, changes };
      }

      // Without another call, the model could not say what it did.
      if (call === MAX_CALLS_PER_REQUEST) break;
      const { message, results } = this.runTools(answer, requestId);
      messages.push(message);
      for (const result of results) {
        changes = joinChanges(changes, result.changes);
      }
    }
    return { status: 'tooManyCalls' as const, changes };
  }

  private createRequest(text: string): AgentMessage {
    const project = describeProject(
      this.project.getState(),
      this.trackNames,
      this.knowledge,
    );
    return {
      role: 'user',
      content: [
        { type: 'text', text: project },
        { type: 'text', text },
      ],
    };
  }

  private runTools(answer: AgentAnswer, requestId: string) {
    const results: EditToolResult[] = [];
    const content: Beta.BetaToolResultBlockParam[] = [];
    for (const toolUse of getToolUses(answer)) {
      const result = this.runTool(toolUse, requestId);
      results.push(result);
      content.push({
        type: 'tool_result',
        tool_use_id: toolUse.id,
        content: result.message,
        is_error: result.isError,
      });
    }
    const message: AgentMessage = { role: 'user', content };
    return { message, results };
  }

  private runTool(
    { name, input }: Beta.BetaToolUseBlock,
    requestId: string,
  ): EditToolResult {
    if (name !== EDIT_TOOL_NAME) {
      return {
        message: `There is no tool ${name}`,
        isError: true,
        changes: [],
      };
    }
    return runEditTool(
      this.project,
      input,
      this.trackNames,
      this.knowledge,
      requestId,
    );
  }
}

/** How the answer ends the request, or `null` if there are tools to run. */
function readEnd(answer: AgentAnswer): RequestEnd | null {
  // Any other stop can leave a call cut short, so a list of the bad ones would
  // not be safe.
  if (answer.stop_reason === 'tool_use' && getToolUses(answer).length > 0) {
    return null;
  }
  if (answer.stop_reason === 'refusal') return { status: 'refused' };

  const reply = answer.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
  return answer.stop_reason === 'end_turn' && reply !== ''
    ? { status: 'answered', reply }
    : { status: 'unusable' };
}

function getToolUses({ content }: AgentAnswer): Beta.BetaToolUseBlock[] {
  return content.filter((block) => block.type === 'tool_use');
}

export default AgentSession;
