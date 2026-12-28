import { expect, it, vi } from 'vitest';
import JobQueue from '../JobQueue';

it('starts the first job at once and the next when it is done', async () => {
  const queue = new JobQueue();
  let finishFirst!: (value: string) => void;
  const first = queue.run(
    () => new Promise<string>((resolve) => (finishFirst = resolve)),
  );
  const job = vi.fn(async () => 'second');
  const second = queue.run(job);
  await Promise.resolve();
  expect(job).not.toHaveBeenCalled();

  finishFirst('first');
  await expect(first).resolves.toBe('first');
  await expect(second).resolves.toBe('second');
});

it('goes on after a job that fails', async () => {
  const queue = new JobQueue();
  const failed = queue.run(() => Promise.reject(new Error('no')));
  const next = queue.run(async () => 'yes');
  await expect(failed).rejects.toThrow('no');
  await expect(next).resolves.toBe('yes');
  await expect(queue.run(async () => 'later')).resolves.toBe('later');
});

it('holds jobs back, except those that must not wait', async () => {
  const queue = new JobQueue();
  const started: string[] = [];
  const job = (name: string) => async () => void started.push(name);
  queue.hold();
  const patient = queue.run(job('patient'));
  await queue.runWhileHeld(job('urgent'));
  expect(started).toEqual(['urgent']);

  queue.release();
  await patient;
  await queue.run(job('next'));
  expect(started).toEqual(['urgent', 'patient', 'next']);
});
