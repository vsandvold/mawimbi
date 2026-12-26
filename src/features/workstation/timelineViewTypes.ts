import { type Track, type TrackColor } from '../tracks/types';

/** What the workstation asks of whichever view is mounted. */
export type TimelineViewHandle = {
  syncScrollToTime: (time: number) => void;
};

export type TimelineViewProps = {
  drawerHeight: number;
  onStopRecording: () => void;
  pixelsPerSecond: number;
  recordingColor: TrackColor;
  tracks: Track[];
};
