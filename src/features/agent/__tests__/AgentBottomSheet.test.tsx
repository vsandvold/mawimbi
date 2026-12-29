import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getKeptSelection, keepSelection } from '../../selection/keptSelection';
import AgentBottomSheet from '../AgentBottomSheet';
import AgentChat from '../AgentChat';
import AgentError from '../AgentError';
import { type AgentAnswer } from '../AgentTransport';
import { AgentChatContext } from '../useAgentChat';
import { signOut } from '../signIn';
import { storeSession } from './storeSession';
import { createKnowledge, createProject } from './testProject';

let pitchStatus = 'ready';
let piecesStatus = 'ready';
vi.mock('../../tracks/useTrackService', () => ({
  useTrackService: () => ({
    getPitchState: () => ({ status: pitchStatus }),
    getPiecesState: () => ({ status: piecesStatus }),
  }),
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
  const knowledge = createKnowledge();
  knowledge.getSelection = getKeptSelection;
  const chat = new AgentChat(history, knowledge, { send });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AgentChatContext.Provider value={{ chat, history, knowledge }}>
      {children}
    </AgentChatContext.Provider>
  );
  render(
    <AgentBottomSheet
      isOpen
      onOpenChange={vi.fn()}
      onHeightChange={vi.fn()}
      history={{ undo: vi.fn(), redo: vi.fn(), canUndo: false, canRedo: false }}
    />,
    { wrapper },
  );
  return { history, send };
}

const field = () => screen.getByRole('textbox', { name: 'Ask for a change' });
/** Those of the answer. The header has buttons for undo and redo as well. */
const findButton = (name: string) =>
  within(screen.getByRole('region')).queryByRole('button', { name });
const button = (name: string) => findButton(name)!;

async function ask(text: string) {
  await userEvent.type(field(), `${text}{Enter}`);
}

describe('AgentBottomSheet', () => {
  beforeEach(() => {
    storeSession();
    pitchStatus = 'ready';
    piecesStatus = 'ready';
    keepSelection(null);
  });

  it('says what is sent, and asks to sign in, before anything else', async () => {
    signOut();
    setUp();

    expect(screen.getByText(/Your audio is never sent/)).toBeInTheDocument();
    expect(screen.queryByText(/bit of echo/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(button('Sign in with Google')).toBeInTheDocument();
  });

  it('names the arrangement and the notes among what is sent', () => {
    signOut();
    setUp();
    expect(screen.getByText(/arrangement and notes/)).toBeInTheDocument();
  });

  it('shows what is selected, and takes it off', async () => {
    keepSelection({ kind: 'song', start: 32, end: 48 });
    const { send } = setUp(say('Done.'));
    expect(screen.getByText('Selected: 0:32.0 to 0:48.0')).toBeInTheDocument();

    await userEvent.click(button('Take the selection off'));
    expect(screen.queryByText(/Selected:/)).toBeNull();

    await ask('Repeat this');
    expect(JSON.stringify(send.mock.calls)).toContain('selection\\":null');
  });

  it('says that changed notes are being prepared', async () => {
    piecesStatus = 'rendering';
    const what = { type: 'seconds', from: 0, to: 2 };
    setUp(
      callTool({ type: 'change_pitch', track: 't2', what, semitones: 1 }),
      say('Higher.'),
    );
    await ask('Higher');
    expect(screen.getByText('Preparing the new notes…')).toBeInTheDocument();
  });

  it('sends an example', async () => {
    const { send } = setUp(say('Which one?'));

    expect(field()).toBeInTheDocument();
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
    expect(findButton('Undo')).toBeNull();

    act(() => history.undo());
    expect(button('Undo')).toBeInTheDocument();
  });

  it('shows no change that the agent only claims', async () => {
    setUp(say('I turned the guitar down.'));

    await ask('Guitar down');

    expect(screen.queryByText(/→/)).toBeNull();
    expect(findButton('Undo')).toBeNull();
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

  it('asks to sign in again when the server says so', async () => {
    setUp(new AgentError('signedOut'));

    await ask('Guitar down');

    expect(screen.getByText(/no longer signed in/)).toBeInTheDocument();
    expect(button('Sign in with Google')).toBeInTheDocument();
  });
});
