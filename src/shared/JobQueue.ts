/**
 * Runs jobs one after the other, in the order they came. A job that needs a
 * copy of a recording makes it when it starts, so only one copy exists however
 * many jobs wait.
 */
class JobQueue {
  private waiting: (() => Promise<void>)[] = [];
  private isBusy = false;

  /** Settles as the job does. A job that fails does not stop the next. */
  run<T>(job: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.waiting.push(() => job().then(resolve, reject));
      if (!this.isBusy) void this.runWaiting();
    });
  }

  private async runWaiting(): Promise<void> {
    this.isBusy = true;
    for (let job = this.waiting.shift(); job; job = this.waiting.shift()) {
      await job();
    }
    this.isBusy = false;
  }
}

export default JobQueue;
