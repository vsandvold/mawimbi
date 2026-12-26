import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLOW_KNOB_GROUPS, FLOW_KNOBS } from '../flowKnobs';
import { type FlowParamKey, STRING_MODE } from '../flowParams';
import {
  getFlowTuning,
  closeFlowTuning,
  setFlowTuningValue,
  toggleFlowTuning,
} from '../flowTuningSignals';
import FlowTuningOverlay from '../FlowTuningOverlay';

const KEYS = Object.keys(STRING_MODE) as FlowParamKey[];

describe('FlowTuningOverlay', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockResolvedValue();
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    toggleFlowTuning();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    act(closeFlowTuning);
  });

  it('has every slider, in its group, at its value', () => {
    render(<FlowTuningOverlay />);

    for (const { title } of FLOW_KNOB_GROUPS) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    for (const key of KEYS) {
      const slider = screen.getByLabelText(FLOW_KNOBS[key].label);
      expect(slider).toHaveAttribute('aria-valuenow', `${STRING_MODE[key]}`);
    }
  });

  it('copies every parameter with its current value', async () => {
    render(<FlowTuningOverlay />);
    KEYS.forEach((key) =>
      act(() => setFlowTuningValue(key, FLOW_KNOBS[key].max)),
    );
    fireEvent.click(screen.getByText('Copy settings'));

    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    const [snippet] = writeText.mock.calls[0];
    expect(snippet).toMatch(/^export const STRING_MODE: FlowParams = \{\n/);
    expect(snippet).toMatch(/\n\};$/);
    const lines = snippet.split('\n').slice(1, -1);
    expect(lines).toEqual(
      KEYS.map((key) => `  ${key}: ${FLOW_KNOBS[key].max},`),
    );
  });

  it('keeps the values while it is minimised', () => {
    render(<FlowTuningOverlay />);
    act(() => setFlowTuningValue('travel', 1.5));
    fireEvent.click(screen.getByTitle('Minimise tuning overlay'));
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
    expect(getFlowTuning()?.travel).toBe(1.5);

    fireEvent.click(screen.getByTitle('Restore tuning overlay'));
    expect(screen.getByLabelText('Pulse travel')).toHaveAttribute(
      'aria-valuenow',
      '1.5',
    );
  });

  it('closes back to the settings', () => {
    render(<FlowTuningOverlay />);
    act(() => setFlowTuningValue('travel', 1.5));
    fireEvent.click(screen.getByTitle('Close tuning overlay'));
    expect(getFlowTuning()).toBeNull();
  });
});
