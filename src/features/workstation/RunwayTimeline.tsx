import { forwardRef } from 'react';
import Scrubber from './scrubber/Scrubber';
import Timeline from './Timeline';
import {
  type TimelineViewHandle,
  type TimelineViewProps,
} from './timelineViewTypes';

/** The runway with its spectrograms: the view without WebGL2 (spec 010). */
const RunwayTimeline = forwardRef<TimelineViewHandle, TimelineViewProps>(
  ({ drawerHeight, onStopRecording, recordingColor, ...props }, ref) => (
    <Scrubber
      ref={ref}
      drawerHeight={drawerHeight}
      onStopRecording={onStopRecording}
      {...props}
    >
      <Timeline recordingColor={recordingColor} {...props} />
    </Scrubber>
  ),
);

RunwayTimeline.displayName = 'RunwayTimeline';

export default RunwayTimeline;
