import JobQueue from '../../shared/JobQueue';

/**
 * One render at a time, over all tracks, so that a project with many shifted
 * tracks does not need the memory for all of them at once.
 */
export const renderQueue = new JobQueue();
