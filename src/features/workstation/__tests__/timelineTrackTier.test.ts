import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIER_OPACITY } from '../timelineTrackTier';

const css = readFileSync(join(__dirname, '..', 'Timeline.css'), 'utf8');

/** The opacity that the runway's stylesheet declares for a selector. */
function cssOpacity(selector: string): number | undefined {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const matching = rules
    .filter(([, selectors]) => selectors.split(/[,\s]+/).includes(selector))
    .flatMap(([, , body]) => body.match(/(?<![-\w])opacity:\s*([\d.]+)/) ?? []);
  return matching.length > 0 ? Number(matching[1]) : undefined;
}

describe('TIER_OPACITY', () => {
  it.each(Object.entries(TIER_OPACITY))(
    'of %s is what the runway shows',
    (tier, opacity) => {
      const base = cssOpacity('.timeline__track');
      expect(cssOpacity(`.timeline__track--${tier}`) ?? base).toBe(opacity);
    },
  );
});
