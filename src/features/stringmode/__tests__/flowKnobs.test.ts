import { describe, expect, it } from 'vitest';
import { FLOW_KNOB_GROUPS, FLOW_KNOBS } from '../flowKnobs';
import { STRING_MODE, type FlowParamKey } from '../flowParams';

describe('flowKnobs', () => {
  it('offers every String mode parameter exactly once', () => {
    const keys = FLOW_KNOB_GROUPS.flatMap((group) => group.keys);

    expect([...keys].sort()).toEqual(Object.keys(STRING_MODE).sort());
  });

  it.each(Object.keys(STRING_MODE) as FlowParamKey[])(
    'can show and return to the settled value of %s',
    (key) => {
      const { min, max, step } = FLOW_KNOBS[key];
      const steps = (STRING_MODE[key] - min) / step;

      expect(STRING_MODE[key]).toBeGreaterThanOrEqual(min);
      expect(STRING_MODE[key]).toBeLessThanOrEqual(max);
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
    },
  );
});
