/**
 * What one event of a track is: a note, all that is struck together, or a hit
 * (spec 013, decision 0).
 */
export const EVENT_UNITS = ['note', 'chord', 'hit'] as const;

export type EventUnit = (typeof EVENT_UNITS)[number];
