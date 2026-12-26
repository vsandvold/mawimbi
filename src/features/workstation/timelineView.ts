// Which view the timeline shows (spec 010, decision 12). Not a setting: there
// is one view, and the runway stands in for it where it cannot be drawn.

export type TimelineViewName = 'string' | 'runway';

/** For comparing the two while the runway still exists. */
const RUNWAY_QUERY_PARAM = 'runway';

let canDrawStringMode: boolean | null = null;

export function chooseTimelineView(): TimelineViewName {
  const query = new URLSearchParams(window.location.search);
  if (query.has(RUNWAY_QUERY_PARAM)) return 'runway';
  canDrawStringMode ??= hasWebGL2();
  return canDrawStringMode ? 'string' : 'runway';
}

/** The browser promised a context and then could not draw. Until a reload. */
export function giveUpStringMode(): void {
  canDrawStringMode = false;
}

function hasWebGL2(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  // Browsers allow few contexts at a time. This one was only a question.
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(context);
}
