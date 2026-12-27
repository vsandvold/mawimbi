const PITCH_NAMES = [
  'C',
  'C♯',
  'D',
  'D♯',
  'E',
  'F',
  'F♯',
  'G',
  'G♯',
  'A',
  'A♯',
  'B',
];

/** Without its octave: `61` is a C♯. */
export function getPitchName(midi: number): string {
  const semitone = Math.round(midi) % PITCH_NAMES.length;
  return PITCH_NAMES[(semitone + PITCH_NAMES.length) % PITCH_NAMES.length];
}
