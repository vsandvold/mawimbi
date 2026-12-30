import { Button } from '../../shared/ui/button';
import { selectConfidentTempo } from '../rhythm/tempo';
import {
  ECHO_DELAY_SECONDS,
  ECHO_SUBDIVISIONS,
  type EchoSubdivision,
} from '../tracks/echoSync';
import { SUBDIVISION_LABELS } from '../tracks/effectLabels';
import { type Track } from '../tracks/types';
import { useEffectControls } from './useEffectControls';
import './EchoSyncButton.css';

/** The fixed delay first, then the note lengths from long to short. */
const CHOICES: readonly (EchoSubdivision | null)[] = [
  null,
  ...ECHO_SUBDIVISIONS,
];

/**
 * How far apart the echoes of a track are, and those of its parts. Each tap goes
 * to the next choice. Not there without a tempo: there is nothing to sync to,
 * and a dead control would be a mystery rather than an explanation (spec 007,
 * goal 5).
 */
const EchoSyncButton = ({ track }: { track: Track }) => {
  const { trackId, tempo, echoSync } = track;
  const { setEchoSubdivision } = useEffectControls(trackId, tempo, echoSync);
  if (!selectConfidentTempo(tempo)) return null;
  const chosen = echoSync ?? null;
  const next = CHOICES[(CHOICES.indexOf(chosen) + 1) % CHOICES.length];
  const { glyph, name } = describe(chosen);
  return (
    <Button
      variant="secondary"
      className="echo-sync"
      aria-pressed={chosen !== null}
      aria-label={`Echo delay: ${name}`}
      title={`Echo delay: ${name}`}
      onClick={() => setEchoSubdivision(next)}
    >
      {glyph}
    </Button>
  );
};

function describe(choice: EchoSubdivision | null) {
  return choice === null
    ? {
        glyph: `${ECHO_DELAY_SECONDS} s`,
        name: `${ECHO_DELAY_SECONDS} seconds`,
      }
    : SUBDIVISION_LABELS[choice];
}

export default EchoSyncButton;
