import { X } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { useKeyboardInset } from '../../shared/hooks/useKeyboardInset';
import { Button } from '../../shared/ui/button';
import BottomSheet from '../../shared/bottomSheet/BottomSheet';
import './AgentBottomSheet.css';
import AgentAnswer from './AgentAnswer';
import AgentForm from './AgentForm';
import { createExamples } from './examples';
import { useAgentChat, useAgentSelection } from './useAgentChat';

const SNAP_POINT_PX = 216;
const SMALL_SNAP_POINT_PX = 160;
/** The line with the selection. Undo has to stay in view above it. */
const SELECTION_PX = 45;

type AgentBottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
};

/** Shows the latest request only, which leaves most of the picture visible. */
const AgentBottomSheet = (props: AgentBottomSheetProps) => {
  const { isOpen, onOpenChange, onHeightChange } = props;
  const { isSignedIn } = useAgentChat();
  const { name } = useAgentSelection(isOpen);
  const added = isSignedIn && name !== null ? SELECTION_PX : 0;
  const { keyboardInset, handleHeightChange } = useHeightWithKeyboard(
    isOpen,
    onHeightChange,
  );

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onHeightChange={handleHeightChange}
      showClose={false}
      snapPoint={SNAP_POINT_PX + added}
      smallSnapPoint={SMALL_SNAP_POINT_PX + added}
      bottomInset={keyboardInset}
    >
      <AgentSheetContent onClose={() => onOpenChange(false)} />
    </BottomSheet>
  );
};

const AgentSheetContent = ({ onClose }: { onClose: () => void }) => {
  const chat = useAgentChat();
  const { exchanges, project, isSignedIn, isBusy } = chat;
  const latest = exchanges.at(-1);

  return (
    <section className="agent-sheet" aria-label="Ask for a change">
      <div className="agent-sheet__header">
        <p className="agent-sheet__request">
          {latest?.text ??
            (isSignedIn
              ? 'Try one of these, or write your own'
              : 'Ask for a change, in your own words')}
        </p>
        <Button
          variant="ghost"
          size="icon-lg"
          className="agent-sheet__close"
          title="Close"
          onClick={onClose}
        >
          <X size={16} />
        </Button>
      </div>
      <div className="agent-sheet__content">
        {latest && (
          <AgentAnswer
            key={latest.requestId}
            exchange={latest}
            project={project}
            status={chat.getRequestStatus(latest.requestId)}
            onUndo={chat.undo}
            onRedo={chat.redo}
          />
        )}
        {!isSignedIn && !latest && (
          <p className="agent-sheet__notice">
            What you write is sent to Claude, made by Anthropic, with the names,
            settings, arrangement and notes of your tracks. Your audio is never
            sent. Anthropic keeps requests for 30 days. You need an invitation.
          </p>
        )}
        {isSignedIn && !latest && (
          <ul className="agent-sheet__examples">
            {createExamples(project.tracks).map((example) => (
              <li key={example}>
                <Button
                  variant="secondary"
                  className="agent-sheet__example"
                  onClick={() => void chat.send(example)}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {isSignedIn && <AgentSelection />}
      {isSignedIn ? (
        <AgentForm
          label="Ask for a change"
          value={chat.draft}
          onChange={chat.setDraft}
          onSubmit={() => void chat.send()}
          isDisabled={isBusy}
        />
      ) : (
        <Button className="agent-sheet__sign-in" onClick={chat.signIn}>
          Sign in with Google
        </Button>
      )}
    </section>
  );
};

/** What "this" is in a request, and a way to take it off. */
const AgentSelection = () => {
  const { name, forget } = useAgentSelection(true);
  if (name === null) return null;
  return (
    <div className="agent-selection">
      <span className="agent-selection__name">Selected: {name}</span>
      <Button
        variant="ghost"
        size="icon-lg"
        className="agent-sheet__close"
        title="Take the selection off"
        onClick={forget}
      >
        <X size={16} />
      </Button>
    </div>
  );
};

/** For the picture above, the keyboard is a part of the sheet. */
function useHeightWithKeyboard(
  isOpen: boolean,
  onHeightChange: (height: number) => void,
) {
  const keyboardInset = useKeyboardInset();
  const sheetHeightRef = useRef(0);
  const insetRef = useRef(0);

  const handleHeightChange = useCallback(
    (height: number) => {
      sheetHeightRef.current = height;
      onHeightChange(height > 0 ? height + insetRef.current : 0);
    },
    [onHeightChange],
  );

  useEffect(() => {
    insetRef.current = keyboardInset;
    // Every sheet is mounted all the time, and only the open one may report.
    if (isOpen) handleHeightChange(sheetHeightRef.current);
  }, [isOpen, keyboardInset, handleHeightChange]);

  return { keyboardInset, handleHeightChange };
}

export default AgentBottomSheet;
