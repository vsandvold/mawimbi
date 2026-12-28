import { type ProjectState } from '../project/projectPageReducer';
import { type RequestStatus } from '../project/ProjectHistory';
import { Button } from '../../shared/ui/button';
import { useTrackService } from '../tracks/useTrackService';
import { type Exchange } from './AgentChat';
import { describeChanges } from './describeChange';
import { FAILURE_MESSAGES } from './failureMessages';
import { type ProjectChange } from './projectChanges';

type AgentAnswerProps = {
  exchange: Exchange;
  project: ProjectState;
  status: RequestStatus;
  onUndo: () => void;
  onRedo: () => void;
};

/** What came of a request: the reply, and what it changed. */
const AgentAnswer = (props: AgentAnswerProps) => {
  const { exchange } = props;
  const { reply, failure, changes, isNewConversation } = exchange;
  const text = failure ? FAILURE_MESSAGES[failure] : reply;

  return (
    <div className="agent-answer">
      {isNewConversation && (
        <p className="agent-answer__note">
          A new conversation began. Earlier requests are forgotten.
        </p>
      )}
      {/* Plain text only: file names can put words into the agent's mouth. */}
      <p
        role="status"
        className={text ? 'agent-answer__text' : 'agent-answer__note'}
      >
        {text ?? 'Working on it…'}
      </p>
      {changes.length > 0 && <AgentChanges {...props} />}
    </div>
  );
};

const AgentChanges = (props: AgentAnswerProps) => {
  const { exchange, project, status, onUndo, onRedo } = props;
  const { changes } = exchange;
  const soundNote = useSoundNote(changes);
  const note = status.isUndone ? 'Undone' : soundNote;

  return (
    <div className="agent-changes">
      <div className="agent-changes__list">
        <ul className={status.isUndone ? 'agent-changes__undone' : undefined}>
          {describeChanges(changes, project).map(
            ({ key, name, values, color }) => (
              <li key={key} className="agent-changes__change">
                {color && (
                  <span
                    className="agent-changes__color"
                    style={{
                      backgroundColor: `rgb(${color.r},${color.g},${color.b})`,
                    }}
                  />
                )}
                <span className="agent-changes__name">{name}</span>
                <span className="agent-changes__values">{values}</span>
              </li>
            ),
          )}
        </ul>
        {note && <p className="agent-changes__note">{note}</p>}
      </div>
      {status.canUndo && (
        <Button
          variant="ghost"
          className="agent-changes__undo"
          onClick={onUndo}
        >
          Undo
        </Button>
      )}
      {status.canRedo && (
        <Button
          variant="ghost"
          className="agent-changes__undo"
          onClick={onRedo}
        >
          Redo
        </Button>
      )}
    </div>
  );
};

/** A new pitch or length is heard only once it is rendered. */
function useSoundNote(changes: ProjectChange[]): string | null {
  const { getPitchState, getPiecesState } = useTrackService();
  const pieces = changes
    .filter(({ setting }) => setting === 'clips')
    .map(({ trackId }) => getPiecesState(trackId!)?.status);
  const states = changes
    .filter(({ setting }) => setting === 'semitones')
    .map(({ trackId }) => getPitchState(trackId!)?.status);
  if (states.includes('failed')) return 'The pitch could not be shifted';
  if (pieces.includes('failed')) return 'The notes could not be changed';
  if (states.includes('rendering')) return 'Preparing the new pitch…';
  return pieces.includes('rendering') ? 'Preparing the new notes…' : null;
}

export default AgentAnswer;
