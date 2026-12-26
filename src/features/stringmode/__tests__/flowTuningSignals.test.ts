import { afterEach, describe, expect, it } from 'vitest';
import { STRING_MODE } from '../flowParams';
import {
  getFlowTuning,
  closeFlowTuning,
  setFlowTuningValue,
  signals,
  toggleFlowTuning,
} from '../flowTuningSignals';

describe('flowTuningSignals', () => {
  afterEach(closeFlowTuning);

  it('starts from the settings, and changes a copy of them', () => {
    const shipped = { ...STRING_MODE };
    toggleFlowTuning();
    expect(getFlowTuning()).toEqual(STRING_MODE);

    setFlowTuningValue('travel', 1.5);
    expect(getFlowTuning()).toEqual({ ...STRING_MODE, travel: 1.5 });
    expect(STRING_MODE).toEqual(shipped);
  });

  it('gives a new object for every change, so that a frame sees it', () => {
    toggleFlowTuning();
    const before = getFlowTuning();
    setFlowTuningValue('glow', 1);
    expect(getFlowTuning()).not.toBe(before);
  });

  it('returns to the settings when closed', () => {
    toggleFlowTuning();
    setFlowTuningValue('echoTime', 3);
    expect(signals.echoTime.value).toBe(3);

    closeFlowTuning();
    expect(getFlowTuning()).toBeNull();
    expect(signals.isOpen.value).toBe(false);
    expect(signals.echoTime.value).toBe(STRING_MODE.echoTime);
  });

  it('ignores a slider that outlives the panel', () => {
    setFlowTuningValue('travel', 1.5);
    expect(getFlowTuning()).toBeNull();
  });
});
