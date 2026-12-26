// Which view the timeline shows (spec 010, decision 12). Not a setting: there
// is one view, and the runway stands in for it where it cannot be drawn.

export type TimelineViewName = 'string' | 'runway';

const STRING_QUERY_PARAM = 'string';

let canDrawStringMode: boolean | null = null;

/** Read once per mount, like `useTuningAvailable`. */
export function chooseTimelineView(): TimelineViewName {
  const query = new URLSearchParams(window.location.search);
  if (!query.has(STRING_QUERY_PARAM)) return 'runway';
  canDrawStringMode ??= hasWebGL2();
  return canDrawStringMode ? 'string' : 'runway';
}

function hasWebGL2(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  // Browsers allow few contexts at a time. This one was only a question.
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(context);
}
