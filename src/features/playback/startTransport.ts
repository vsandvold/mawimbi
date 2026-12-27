/** The part of Tone's transport that a start needs. */
export type StartableTransport = {
  start(time?: number): void;
  now(): number;
  getSecondsAtTime(time: number): number;
  emit(event: 'start', time: number, position: number): void;
};

/**
 * Tone tells of a start only the next time that its timer runs. A page that is
 * busy with drawing the press of play lets that take longer than the lookahead,
 * and the first notes would be missing. So this tells of it at once. The later
 * one, for the same time, is ignored by `TrackPlayer`.
 */
export function startTransport(transport: StartableTransport): void {
  const time = transport.now();
  transport.start(time);
  transport.emit('start', time, transport.getSecondsAtTime(time));
}
