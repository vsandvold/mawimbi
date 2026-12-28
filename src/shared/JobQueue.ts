type Job = { start: () => Promise<void>; canWait: boolean };

/**
 * Runs jobs one after the other, in the order they came. A job that needs a
 * copy of a recording makes it when it starts, so only one copy exists however
 * many jobs wait.
 */
class JobQueue {
  private waiting: Job[] = [];
  private isBusy = false;
  private isHeld = false;

  /** Settles as the job does. A job that fails does not stop the next. */
  run<T>(job: () => Promise<T>): Promise<T> {
    return this.add(job, true);
  }

  /** For a job that must not wait for `release`. */
  runWhileHeld<T>(job: () => Promise<T>): Promise<T> {
    return this.add(job, false);
  }

  /** Starts no more jobs until `release`. One that runs is not stopped. */
  hold(): void {
    this.isHeld = true;
  }

  release(): void {
    this.isHeld = false;
    this.startWaiting();
  }

  private add<T>(job: () => Promise<T>, canWait: boolean): Promise<T> {
    return new Promise((resolve, reject) => {
      const start = () => job().then(resolve, reject);
      this.waiting.push({ start, canWait });
      this.startWaiting();
    });
  }

  private startWaiting(): void {
    if (!this.isBusy) void this.runWaiting();
  }

  private async runWaiting(): Promise<void> {
    this.isBusy = true;
    for (let job = this.takeNext(); job; job = this.takeNext()) {
      await job.start();
    }
    this.isBusy = false;
  }

  private takeNext(): Job | undefined {
    if (!this.isHeld) return this.waiting.shift();
    const index = this.waiting.findIndex(({ canWait }) => !canWait);
    return index < 0 ? undefined : this.waiting.splice(index, 1)[0];
  }
}

export default JobQueue;
