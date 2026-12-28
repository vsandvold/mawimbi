/** Long enough for a user who does the next thing of the same kind. */
export const IDLE_MS = 30_000;

/**
 * Closes a worker that has nothing to do. Its models, and the memory that
 * WebAssembly has once claimed, are only given back with the worker itself.
 */
class IdleTimer {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onIdle: () => void) {}

  start(): void {
    this.stop();
    this.timer = setTimeout(this.onIdle, IDLE_MS);
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}

export default IdleTimer;
