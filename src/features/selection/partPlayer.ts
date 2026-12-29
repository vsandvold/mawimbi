// What Play does while Edit or Effects is open: they know which part is
// selected. Otherwise nobody answers, and the song plays on from the beam.

export type PartPlayer = {
  /** Whether it did. If not, the song plays on as it does otherwise. */
  play: () => boolean;
  /** The user has paused. */
  onPause: () => void;
};

let partPlayer: PartPlayer | null = null;

export function getPartPlayer(): PartPlayer | null {
  return partPlayer;
}

/** Returns how to take it back. */
export function registerPartPlayer(player: PartPlayer): () => void {
  partPlayer = player;
  return () => {
    if (partPlayer === player) partPlayer = null;
  };
}
