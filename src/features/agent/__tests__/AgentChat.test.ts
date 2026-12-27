import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessCode, setAccessCode } from '../accessCode';
import AgentChat from '../AgentChat';
import AgentError from '../AgentError';
import { type AgentAnswer, type AgentTransport } from '../AgentTransport';
import { createProject } from './testProject';

const say = (text: string) =>
  ({
    stop_reason: 'end_turn',
    content: [{ type: 'text', text, citations: null }],
  }) as unknown as AgentAnswer;

const callTool = (...edits: object[]) =>
  ({
    stop_reason: 'tool_use',
    content: [
      { type: 'tool_use', id: 'call', name: 'edit_project', input: { edits } },
    ],
  }) as unknown as AgentAnswer;

const GUITAR_DOWN = { type: 'set_volume', track: 't2', volume: 30 };

function setUp(...script: (AgentAnswer | Error)[]) {
  const project = createProject();
  const send = vi.fn<AgentTransport['send']>(async () => {
    const next = script.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return { project, send, chat: new AgentChat(project, { send }) };
}

describe('AgentChat', () => {
  beforeEach(() => setAccessCode('code'));

  it('shows the request while it is carried out, and then the reply', async () => {
    const { chat, project } = setUp(callTool(GUITAR_DOWN), say('Quieter.'));
    chat.setDraft('  Guitar down ');

    const sending = chat.send();

    expect(chat.getState()).toMatchObject({ isBusy: true, draft: '' });
    expect(chat.getState().exchanges).toMatchObject([
      { text: 'Guitar down', reply: null, failure: null },
    ]);

    await sending;
    const [exchange] = chat.getState().exchanges;
    expect(chat.getState().isBusy).toBe(false);
    expect(exchange).toMatchObject({
      reply: 'Quieter.',
      changes: [{ trackId: 'guitar', from: 50, to: 30 }],
    });

    project.undo();
    expect(project.getRequestStatus(exchange.requestId).isUndone).toBe(true);
  });

  it('shows no change that the agent only claims', async () => {
    const { chat } = setUp(say('I turned the guitar down.'));

    await chat.send('Guitar down');

    expect(chat.getState().exchanges[0].changes).toEqual([]);
  });

  it('puts the text back if the request failed', async () => {
    const { chat } = setUp(new AgentError('offline'));

    await chat.send('Guitar down');

    expect(chat.getState()).toMatchObject({
      draft: 'Guitar down',
      exchanges: [{ failure: 'offline' }],
    });
  });

  it('does not put it over a text that was written since', async () => {
    const { chat } = setUp(new AgentError('offline'));

    const sending = chat.send('Guitar down');
    chat.setDraft('Drums up');
    await sending;

    expect(chat.getState().draft).toBe('Drums up');
  });

  it('does not offer a request again that was carried out in part', async () => {
    const { chat } = setUp(callTool(GUITAR_DOWN), new AgentError('timeout'));

    await chat.send('Guitar down');

    expect(chat.getState()).toMatchObject({ draft: '' });
    expect(chat.getState().exchanges[0]).toMatchObject({ failure: 'timeout' });
    expect(chat.getState().exchanges[0].changes).toHaveLength(1);
  });

  it('asks for the access code again if it was wrong', async () => {
    const { chat } = setUp(new AgentError('wrongCode'));

    await chat.send('Guitar down');

    expect(chat.getState().hasAccessCode).toBe(false);
    expect(getAccessCode()).toBe('');

    chat.setAccessCode(' other ');
    expect(chat.getState().hasAccessCode).toBe(true);
    expect(getAccessCode()).toBe('other');
  });

  it('sends nothing without a text, and one request at a time', async () => {
    const { chat, send } = setUp(say('Yes.'));

    await chat.send('  ');
    const sending = chat.send('One');
    await chat.send('Two');
    await sending;

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('can be stopped', async () => {
    const { chat, project, send } = setUp(callTool(GUITAR_DOWN));
    const before = project.getState();

    const sending = chat.send('Guitar down');
    chat.cancel();
    await sending;

    expect(send.mock.calls[0][1].aborted).toBe(true);
    expect(project.getState()).toBe(before);
    expect(chat.getState().exchanges[0].failure).toBe('cancelled');
  });
});
