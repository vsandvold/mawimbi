/**
 * How long one part of the app keeps the main thread busy at a stretch. Long
 * tasks alone do not tell: while a project loads, most of them are React's
 * development build.
 */
import type { CDPSession } from '@playwright/test';

const SAMPLING_INTERVAL_US = 500;
const GARBAGE_COLLECTOR = '(garbage collector)';

export async function startScriptProfile(cdp: CDPSession): Promise<void> {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', {
    interval: SAMPLING_INTERVAL_US,
  });
  await cdp.send('Profiler.start');
}

/** Counts the time in which a script with a matching URL is on the stack. */
export async function stopScriptProfile(
  cdp: CDPSession,
  url: RegExp,
): Promise<{ longestMs: number; totalMs: number }> {
  const { profile } = await cdp.send('Profiler.stop');
  const matching = new Set<number>();
  const collecting = new Set<number>();
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const visit = (id: number, isInside: boolean) => {
    const { callFrame, children = [] } = nodes.get(id)!;
    const matches = isInside || url.test(callFrame.url);
    if (matches) matching.add(id);
    if (callFrame.functionName === GARBAGE_COLLECTOR) collecting.add(id);
    children.forEach((child) => visit(child, matches));
  };
  visit(profile.nodes[0].id, false);

  let stretch = 0;
  let longest = 0;
  let total = 0;
  profile.samples!.forEach((id, i) => {
    // A sample lasts until the next one.
    const duration = profile.timeDeltas![i + 1] ?? 0;
    const isCollecting = collecting.has(id) && stretch > 0;
    if (!matching.has(id) && !isCollecting) {
      stretch = 0;
      return;
    }
    stretch += duration;
    total += duration;
    longest = Math.max(longest, stretch);
  });
  return { longestMs: longest / 1000, totalMs: total / 1000 };
}
