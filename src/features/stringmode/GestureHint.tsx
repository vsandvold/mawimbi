import { type FocusSheet } from '../timeline/timelineTrackTier';
import { useGestureHint } from '../timeline/useGestureHint';

/** Names the next gesture of the open drawer that was never used. */
const GestureHint = ({ sheet }: { sheet: FocusSheet }) => {
  const hint = useGestureHint(sheet);
  return hint && <p className="gesture-hint">{hint}</p>;
};

export default GestureHint;
