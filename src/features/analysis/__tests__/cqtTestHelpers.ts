// Shared by every CQT-adjacent test (offline, live, worklet, worker paths)
// that asserts a synthetic tone lands at the expected bin — the 12-TET
// guard pattern (kb/verification.md).
export function findPeakBin(frame: Float32Array): number {
  return frame.indexOf(Math.max(...frame));
}

export function sine(
  frequencyHz: number,
  seconds: number,
  sampleRate: number,
): Float32Array {
  return Float32Array.from(
    { length: Math.ceil(seconds * sampleRate) },
    (_, i) => Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate),
  );
}
