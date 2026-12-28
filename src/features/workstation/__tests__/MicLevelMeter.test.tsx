import { render, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import MicLevelMeter from '../MicLevelMeter';

vi.mock('../../recording/useRecordingService', () => ({
  useRecordingService: () => ({
    getLoudness: () => 0.5,
  }),
}));

it('renders a level bar', () => {
  const { getByTestId } = render(<MicLevelMeter active={false} />);

  expect(getByTestId('mic-level-meter')).toBeInTheDocument();
});

it('does not crash when active', () => {
  const { getByTestId, unmount } = render(<MicLevelMeter active={true} />);

  expect(getByTestId('mic-level-meter')).toBeInTheDocument();
  unmount();
});

it('shows the level while active, and is empty afterwards', async () => {
  const { getByTestId, rerender } = render(<MicLevelMeter active={true} />);
  const bar = getByTestId('mic-level-meter').firstElementChild;
  await waitFor(() => expect(bar).toHaveStyle({ transform: 'scaleX(0.5)' }));

  rerender(<MicLevelMeter active={false} />);

  expect(bar).toHaveStyle({ transform: 'scaleX(0)' });
});
