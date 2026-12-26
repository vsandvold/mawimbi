import { forwardRef, lazy, Suspense, useState } from 'react';
import { chooseTimelineView, giveUpStringMode } from './timelineView';
import {
  type TimelineViewHandle,
  type TimelineViewProps,
} from './timelineViewTypes';

// One view is mounted, and only its own code is loaded (spec 010, decision 12).
const StringTimeline = lazy(() => import('../stringmode/StringTimeline'));
const RunwayTimeline = lazy(() => import('./RunwayTimeline'));

const TimelineView = forwardRef<TimelineViewHandle, TimelineViewProps>(
  (props, ref) => {
    const [view, setView] = useState(chooseTimelineView);
    return (
      <Suspense fallback={null}>
        {view === 'string' ? (
          <StringTimeline
            ref={ref}
            {...props}
            onUnavailable={() => {
              giveUpStringMode();
              setView('runway');
            }}
          />
        ) : (
          <RunwayTimeline ref={ref} {...props} />
        )}
      </Suspense>
    );
  },
);

TimelineView.displayName = 'TimelineView';

export default TimelineView;
