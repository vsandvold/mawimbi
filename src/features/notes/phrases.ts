// Where one phrase ends and the next begins: at a pause, or after a long note
// (spec 013, decision 0). A rule of thumb, which is why the user can make the
// selection wider or narrower.

type Sounding = { start: number; end: number };

/** From the end of one note to the beginning of the next. */
const PAUSE_S = 0.35;
/** A note this many times as long as those around it is a long one... */
const LONG = 2.5;
/** ...but in fast music, this is still short. */
const MIN_LONG_S = 0.6;
/** How many notes on each side say what is usual. */
const NEIGHBOURS = 6;
/** A single long note in the middle of others is no phrase of its own. */
const MIN_PHRASE_EVENTS = 2;

/** The phrase of each event, from 0. */
export function numberPhrases(events: readonly Sounding[]): number[] {
  const steps = events
    .slice(1)
    .map((event, i) => event.start - events[i].start);
  let phrase = 0;
  let size = 0;
  return events.map((event, i) => {
    const step = steps[i - 1];
    const isPause = i > 0 && event.start - events[i - 1].end >= PAUSE_S;
    const isAfterLong =
      i > 0 && step >= MIN_LONG_S && step >= LONG * usualStep(steps, i - 1);
    if ((isPause || isAfterLong) && size >= MIN_PHRASE_EVENTS) {
      phrase++;
      size = 0;
    }
    size++;
    return phrase;
  });
}

function usualStep(steps: readonly number[], at: number): number {
  const around = steps
    .slice(Math.max(0, at - NEIGHBOURS), at + NEIGHBOURS + 1)
    .sort((a, b) => a - b);
  return around[around.length >> 1];
}
