import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type ProjectHistory from '../project/ProjectHistory';
import { useAudioService } from '../audio/useAudioService';
import AgentChat from './AgentChat';
import { useKeptSelection } from '../workstation/useKeptSelection';
import { createAppSongKnowledge } from './appSongKnowledge';
import { nameSelection } from './nameSelection';
import SongDraft from './SongDraft';
import { type SongKnowledge } from './SongKnowledge';

type AgentChatContextValue = {
  chat: AgentChat;
  history: ProjectHistory;
  knowledge: SongKnowledge;
};

export const AgentChatContext = createContext<AgentChatContextValue | null>(
  null,
);

/** The chat of the open project. Leaving the project stops a request. */
export function useCreateAgentChat(
  history: ProjectHistory,
): AgentChatContextValue {
  const audioService = useAudioService();
  const [value] = useState(() => {
    const knowledge = createAppSongKnowledge(audioService);
    return { chat: new AgentChat(history, knowledge), history, knowledge };
  });
  useEffect(() => () => value.chat.cancel(), [value]);
  return value;
}

/** Without a rerender when something is said. */
export function useCancelAgentRequest(): () => void {
  return useAgentChatContext().chat.cancel;
}

export function useIsAfterSignIn(): boolean {
  return useAgentChatContext().chat.isAfterSignIn;
}

export function useAgentChat() {
  const { chat, history } = useAgentChatContext();
  const chatState = useSyncExternalStore(chat.subscribe, chat.getState);
  const project = useSyncExternalStore(history.subscribe, history.getState);
  return {
    ...chatState,
    project,
    send: chat.send,
    setDraft: chat.setDraft,
    signIn: chat.signIn,
    // Every undo changes the project, so this is never stale.
    getRequestStatus: history.getRequestStatus,
    undo: history.undo,
    redo: history.redo,
  };
}

/** What "this note" is, such as "Guitar, note 3", or `null`. */
export function useAgentSelection(isShown: boolean) {
  const { history, knowledge } = useAgentChatContext();
  const { tracks } = useSyncExternalStore(history.subscribe, history.getState);
  const { selection, forget } = useKeptSelection();
  const name = useMemo(
    // While the edit sheet is open, the selection changes with every note that
    // is played, and finding its number takes a while.
    () =>
      isShown && selection
        ? nameSelection(new SongDraft(tracks, knowledge))
        : null,
    [isShown, selection, tracks, knowledge],
  );
  return { name, forget };
}

function useAgentChatContext(): AgentChatContextValue {
  const value = useContext(AgentChatContext);
  if (!value) throw new Error('There is no chat outside a project');
  return value;
}
