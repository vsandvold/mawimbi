import { selectConfidentTempo } from '../rhythm/tempo';
import { ECHO_SUBDIVISIONS } from '../tracks/echoSync';
import { SUBDIVISION_LABELS } from '../tracks/effectLabels';
import { type Track } from '../tracks/types';
import { useEffectControls } from './useEffectControls';
import './EchoSubdivisions.css';

/**
 * How far apart the echoes of a track are, and those of its parts. Not there
 * without a tempo: there is nothing to sync to, and a dead control would be a
 * mystery rather than an explanation (spec 007, goal 5).
 */
const EchoSubdivisions = ({ track }: { track: Track }) => {
  const { trackId, tempo, echoSync } = track;
  const { setEchoSubdivision } = useEffectControls(trackId, tempo, echoSync);
  if (!selectConfidentTempo(tempo)) return null;
  return (
    <div className="effects-drawer__sync" role="group" aria-label="Echo sync">
      <span className="effects-drawer__sync-label">Echo</span>
      {ECHO_SUBDIVISIONS.map((subdivision) => {
        const isSelected = subdivision === echoSync;
        return (
          <button
            key={subdivision}
            type="button"
            className="part-drawer__button part-drawer__button--icon"
            aria-pressed={isSelected}
            title={`Echo in ${SUBDIVISION_LABELS[subdivision].name}`}
            // Tapping the selected one turns sync off — the control is its own
            // on/off, so there is no separate toggle to keep in step with it.
            onClick={() => setEchoSubdivision(isSelected ? null : subdivision)}
          >
            {SUBDIVISION_LABELS[subdivision].glyph}
          </button>
        );
      })}
    </div>
  );
};

export default EchoSubdivisions;
