import { describe, expect, it, vi } from 'vitest';
import {
  SET_TRACK_VOLUME,
  type ProjectState,
} from '../../project/projectPageReducer';
import AgentSession from '../AgentSession';
import {
  type AgentAnswer,
  type AgentMessage,
  type AgentTransport,
} from '../AgentTransport';
import { createKnowledge, createProject } from './testProject';

const DRUMS = 't1';
const GUITAR = 't2';

type Answer = Pick<AgentAnswer, 'content' | 'stop_reason'>;
type Script = Answer | Error | (() => Answer | Promise<Answer>);

const say = (text: string): Answer => ({
  stop_reason: 'end_turn',
  content: [
    { type: 'thinking', thinking: '', signature: `for ${text}` },
    { type: 'text', text, citations: null },
  ],
});

const setVolume = (track: string, volume: number) => ({
  type: 'set_volume',
  track,
  volume,
});

const callTool = (
  edits: unknown[],
  stop_reason: Answer['stop_reason'] = 'tool_use',
): Answer => ({
  stop_reason,
  content: [
    { type: 'thinking', thinking: '', signature: 'for the call' },
    { type: 'tool_use', id: 'call', name: 'edit_project', input: { edits } },
  ],
});

function setUp(...scripts: Script[]) {
  const project = createProject();
  const sent: AgentMessage[][] = [];
  const send = vi.fn(async (messages: AgentMessage[]) => {
    sent.push(structuredClone(messages));
    const script = scripts.shift();
    if (!script) throw new Error('The script is over');
    if (script instanceof Error) throw script;
    const answer = typeof script === 'function' ? await script() : script;
    return answer as AgentAnswer;
  });
  const transport: AgentTransport = { send };
  return {
    project,
    sent,
    session: new AgentSession(project, createKnowledge(), transport),
  };
}

const getVolume = ({ tracks }: ProjectState, trackId: string) =>
  tracks.find((track) => track.trackId === trackId)!.volume;

describe('AgentSession', () => {
  it('carries out a request, and says what changed', async () => {
    const { project, sent, session } = setUp(
      callTool([setVolume(GUITAR, 30)]),
      say('The guitar is quieter now.'),
    );
    const before = project.getState();

    const outcome = await session.request('Guitar down');

    expect(outcome).toEqual({
      status: 'answered',
      reply: 'The guitar is quieter now.',
      changes: [{ trackId: 'guitar', setting: 'volume', from: 50, to: 30 }],
      isNewConversation: false,
    });
    expect(getVolume(project.getState(), 'guitar')).toBe(30);
    expect(JSON.stringify(sent[0])).toContain('guitar.wav');
    expect(JSON.stringify(sent[0])).toContain('Guitar down');
    expect(sent[1].at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'call',
          content: 'Done.',
          is_error: false,
        },
      ],
    });

    project.undo();
    expect(project.getState()).toEqual(before);
  });

  it('gives the model the reason for a refusal, and one undo for all', async () => {
    const { project, sent, session } = setUp(
      callTool([setVolume(GUITAR, 130)]),
      callTool([setVolume(GUITAR, 100)]),
      callTool([setVolume(DRUMS, 40), setVolume(GUITAR, 90)]),
      say('Done'),
    );
    const before = project.getState();

    const { changes } = await session.request('Guitar way up');

    expect(sent[1].at(-1)).toMatchObject({
      content: [
        { is_error: true, content: expect.stringContaining('0 to 100') },
      ],
    });
    expect(changes).toEqual([
      { trackId: 'guitar', setting: 'volume', from: 50, to: 90 },
      { trackId: 'drums', setting: 'volume', from: 50, to: 40 },
    ]);
    project.undo();
    expect(project.getState()).toEqual(before);
    expect(project.canUndo).toBe(false);
  });

  it('answers every call of one answer in one message', async () => {
    const twoCalls: Answer = {
      stop_reason: 'tool_use',
      content: [
        {
          type: 'tool_use',
          id: 'first',
          name: 'edit_project',
          input: { edits: [setVolume(DRUMS, 10)] },
        },
        { type: 'tool_use', id: 'second', name: 'delete_all', input: {} },
      ],
    };
    const { project, sent, session } = setUp(twoCalls, say('Done'));

    await session.request('Two things');

    expect(sent[1].at(-1)!.content).toMatchObject([
      { tool_use_id: 'first', is_error: false },
      { tool_use_id: 'second', is_error: true },
    ]);
    expect(getVolume(project.getState(), 'drums')).toBe(10);
  });

  it('shows no change when the model claims one it did not make', async () => {
    const { project, session } = setUp(say('I turned the guitar down.'));
    const before = project.getState();

    const outcome = await session.request('Guitar down');

    expect(outcome.changes).toEqual([]);
    expect(project.getState()).toBe(before);
  });

  it('leaves edits of the user out of the changes, and keeps them', async () => {
    const { project, session } = setUp(
      callTool([setVolume(GUITAR, 30)]),
      () => {
        project.edit([[SET_TRACK_VOLUME, { trackId: 'drums', volume: 5 }]]);
        return say('Done');
      },
    );

    const { changes } = await session.request('Guitar down');

    expect(changes.map(({ trackId }) => trackId)).toEqual(['guitar']);
    expect(getVolume(project.getState(), 'drums')).toBe(5);
  });

  it('stops after five calls', async () => {
    const calls = [10, 20, 30, 40, 60, 70].map((volume) =>
      callTool([setVolume(GUITAR, volume)]),
    );
    const { project, sent, session } = setUp(...calls);

    const outcome = await session.request('Never stop');

    expect(sent).toHaveLength(5);
    expect(outcome.status).toBe('tooManyCalls');
    expect(getVolume(project.getState(), 'guitar')).toBe(40);
    expect(outcome.changes).toMatchObject([{ from: 50, to: 40 }]);
  });

  it.each([
    ['refusal', 'refused'],
    ['max_tokens', 'unusable'],
    ['schema_enforcement_failed', 'unusable'],
    ['end_turn', 'unusable'],
    ['pause_turn', 'unusable'],
  ] as const)('runs no tool after the stop %s', async (stop, status) => {
    const { project, sent, session } = setUp(
      callTool([setVolume(GUITAR, 30)], stop),
    );
    const before = project.getState();

    const outcome = await session.request('Guitar down');

    expect(outcome).toMatchObject({ status, changes: [] });
    expect(sent).toHaveLength(1);
    expect(project.getState()).toBe(before);
  });

  it('only ever adds to the conversation, thinking included', async () => {
    const { sent, session } = setUp(
      callTool([setVolume(GUITAR, 30)]),
      say('Quieter'),
      say('Hello'),
      say('Bye'),
    );

    for (const text of ['Down', 'Hello?', 'Bye?']) await session.request(text);

    for (const [index, messages] of sent.slice(1).entries()) {
      expect(messages.slice(0, sent[index].length)).toEqual(sent[index]);
    }
    expect(JSON.stringify(sent.at(-1))).toContain('for the call');
    expect(sent.at(-1)!.map(({ role }) => role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
    ]);
  });

  it('shows the model what the user undid', async () => {
    const { project, sent, session } = setUp(
      callTool([setVolume(GUITAR, 31)]),
      say('Quieter'),
      say('Hello'),
    );
    await session.request('Down');
    project.undo();

    await session.request('And now?');

    expect(JSON.stringify(sent.at(-1)!.at(-1))).not.toContain('31');
  });

  it('carries on after a request that failed, as if it was not made', async () => {
    const error = new Error('offline');
    const { project, sent, session } = setUp(
      callTool([setVolume(GUITAR, 30)]),
      error,
      say('Hello'),
    );

    const outcome = await session.request('Down');
    expect(outcome).toMatchObject({ status: 'notSent', error });
    // The edit was made and heard, so it is reported and can be undone.
    expect(outcome.changes).toHaveLength(1);
    expect(project.canUndo).toBe(true);

    expect((await session.request('Again')).status).toBe('answered');
    expect(sent.at(-1)).toHaveLength(1);
  });

  it('changes nothing after it was cancelled', async () => {
    const answer = Promise.withResolvers<Answer>();
    const { project, sent, session } = setUp(
      () => answer.promise,
      say('Hello'),
    );
    const before = project.getState();

    const outcome = session.request('Down');
    expect(session.isBusy).toBe(true);
    session.cancel();
    answer.resolve(callTool([setVolume(GUITAR, 30)]));

    expect(await outcome).toMatchObject({ status: 'cancelled', changes: [] });
    expect(project.getState()).toBe(before);
    expect(project.canUndo).toBe(false);
    expect(session.isBusy).toBe(false);
    await session.request('Hello?');
    expect(sent.at(-1)).toHaveLength(1);
  });

  it('reports a cancelled request as such when the transport rejects', async () => {
    const { session } = setUp(() => {
      session.cancel();
      throw new DOMException('Aborted', 'AbortError');
    });
    expect((await session.request('Down')).status).toBe('cancelled');
  });

  it('takes one request at a time', async () => {
    const answer = Promise.withResolvers<Answer>();
    const { session } = setUp(() => answer.promise);
    const outcome = session.request('First');

    await expect(session.request('Second')).rejects.toThrow('under way');

    answer.resolve(say('Hello'));
    expect((await outcome).status).toBe('answered');
  });

  it('begins a new conversation after 20 requests, and says so', async () => {
    const { sent, session } = setUp(
      ...Array.from({ length: 21 }, () => say('Hello')),
    );

    for (let i = 0; i < 20; i++) {
      expect((await session.request('Hello?')).isNewConversation).toBe(false);
    }
    expect(sent.at(-1)).toHaveLength(39);

    expect((await session.request('Hello?')).isNewConversation).toBe(true);
    expect(sent.at(-1)).toHaveLength(1);
  });
});
