import { render } from '@testing-library/react';

import { getInstrumentIcon } from '../instrumentIcons';
import type { InstrumentLabel } from '../InstrumentClassificationService';

const ALL_LABELS: InstrumentLabel[] = [
  'vocals',
  'guitar',
  'bass',
  'drums',
  'keyboard',
  'strings',
  'brass',
  'woodwind',
  'synth',
  'percussion',
  'unknown',
];

it.each(ALL_LABELS)('returns an icon for "%s"', (label) => {
  const icon = getInstrumentIcon(label);

  const { container } = render(<>{icon}</>);

  expect(container.querySelector('.custom-icon')).toBeInTheDocument();
});

it('returns fallback icon for undefined label', () => {
  const icon = getInstrumentIcon(undefined);

  const { container } = render(<>{icon}</>);

  expect(container.querySelector('.custom-icon')).toBeInTheDocument();
});

it('returns fallback icon for unknown label', () => {
  const icon = getInstrumentIcon('theremin');

  const { container } = render(<>{icon}</>);

  expect(container.querySelector('.custom-icon')).toBeInTheDocument();
});

it('gives each instrument a picture of its own', () => {
  const pictures = ALL_LABELS.map((label) => {
    const { container } = render(<>{getInstrumentIcon(label)}</>);
    return container.querySelector('svg')?.innerHTML;
  });

  expect(pictures).not.toContain(undefined);
  expect(new Set(pictures).size).toBe(ALL_LABELS.length);
});
