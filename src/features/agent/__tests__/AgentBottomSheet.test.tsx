import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessCode } from '../accessCode';
import AgentBottomSheet from '../AgentBottomSheet';
import AgentChat from '../AgentChat';
import AgentError from '../AgentError';
import { type AgentAnswer } from '../AgentTransport';
import { AgentChatContext } from '../useAgentChat';
import { createProject } from './testProject';

let pitchStatus = 'ready';
vi.mock('../../tracks/useTrackService', () => ({
  useTrackService: () => ({ getPitchState: () => ({ status: pitchStatus }) }),
}));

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
const PITCH_DOWN = { type: 'set_pitch', track: 't2', semitones: -2 };

function setUp(...script: (AgentAnswer | Error)[]) {
  const history = createProject();
  const send = vi.fn(async () => {
    const next = script.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  const chat = new AgentChat(history, { send });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AgentChatContext.Provider value={{ chat, history }}>
      {children}
    </AgentChatContext.Provider>
  );
  render(
    <AgentBottomSheet isOpen onOpenChange={vi.fn()} onHeightChange={vi.fn()} />,
    { wrapper },
  );
  return { history, send };
}

const field = () => screen.getByRole('textbox', { name: 'Ask for a change' });
const button = (name: string) => screen.getByRole('button', { name });

async function ask(text: string) {
  await userEvent.type(field(), `${text}{Enter}`);
}

describe('AgentBottomSheet', () => {
  beforeEach(() => {
    setAccessCode('code');
    pitchStatus = 'ready';
  });

  it('says what is sent, and asks for the code, before anything else', async () => {
    setAccessCode('');
    setUp();

    expect(screen.getByText(/Your audio is never sent/)).toBeInTheDocument();
    expect(screen.queryByText(/bit of echo/)).toBeNull();

    await userEvent.type(
      screen.getByRole('textbox', { name: 'Access code' }),
      'anna{Enter}',
    );

    expect(field()).toBeInTheDocument();
    expect(button('Add a bit of echo to “guitar.wav”')).toBeInTheDocument();
  });

  it('sends an example', async () => {
    const { send } = setUp(say('Which one?'));

    await userEvent.click(button('Add a bit of echo to “guitar.wav”'));

    expect(JSON.stringify(send.mock.calls)).toContain('bit of echo');
    expect(screen.getByText('Which one?')).toBeInTheDocument();
  });

  it('lists what changed, and undoes and redoes it', async () => {
    const { history } = setUp(callTool(GUITAR_DOWN), say('Quieter.'));
    const before = history.getState();

    await ask('Guitar down');

    expect(screen.getByText('Quieter.')).toBeInTheDocument();
    expect(screen.getByText('guitar.wav · Volume')).toBeInTheDocument();
    expect(screen.getByText('50 → 30')).toBeInTheDocument();

    await userEvent.click(button('Undo'));
    expect(history.getState()).toEqual(before);
    expect(screen.getByText('Undone')).toBeInTheDocument();

    await userEvent.click(button('Redo'));
    expect(history.getState()).not.toEqual(before);
    expect(button('Undo')).toBeInTheDocument();
  });

  it('offers no undo that would take back something else', async () => {
    const { history } = setUp(callTool(GUITAR_DOWN), say('Quieter.'));
    await ask('Guitar down');

    act(() => {
      history.edit([['SET_TRACK_VOLUME', { trackId: 'drums', volume: 1 }]]);
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();

    act(() => history.undo());
    expect(button('Undo')).toBeInTheDocument();
  });

  it('shows no change that the agent only claims', async () => {
    setUp(say('I turned the guitar down.'));

    await ask('Guitar down');

    expect(screen.queryByText(/→/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('says when a new pitch is not heard yet', async () => {
    pitchStatus = 'rendering';
    setUp(callTool(PITCH_DOWN), say('Lower.'));

    await ask('Guitar lower');

    expect(screen.getByText('0 → −2')).toBeInTheDocument();
    expect(screen.getByText('Preparing the new pitch…')).toBeInTheDocument();
  });

  it('keeps the text when there is no connection', async () => {
    setUp(new AgentError('offline'));

    await ask('Guitar down');

    expect(screen.getByText(/No connection/)).toBeInTheDocument();
    expect(field()).toHaveValue('Guitar down');
  });

  it('asks for the code again after a wrong one, and keeps the text', async () => {
    setUp(new AgentError('wrongCode'));

    await ask('Guitar down');

    expect(screen.getByText(/code does not work/)).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Access code' }),
      'other{Enter}',
    );
    expect(field()).toHaveValue('Guitar down');
    expect(screen.queryByText(/code does not work/)).toBeNull();
  });
});
