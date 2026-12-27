import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import type ProjectHistory from '../project/ProjectHistory';
import AgentChat from './AgentChat';

type AgentChatContextValue = { chat: AgentChat; history: ProjectHistory };

export const AgentChatContext = createContext<AgentChatContextValue | null>(
  null,
);

/** The chat of the open project. Leaving the project stops a request. */
export function useCreateAgentChat(
  history: ProjectHistory,
): AgentChatContextValue {
  const [value] = useState(() => ({ chat: new AgentChat(history), history }));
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

function useAgentChatContext(): AgentChatContextValue {
  const value = useContext(AgentChatContext);
  if (!value) throw new Error('There is no chat outside a project');
  return value;
}
