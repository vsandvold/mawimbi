import { useEffect, useState } from 'react';
import { formatFrameSummary, frameStats } from './frameStats';

const REFRESH_MS = 1000;

/**
 * How String mode runs on this device, for the log overlay: a phone has no
 * devtools (spec 010, performance budget). Mounted only while that is open.
 */
const FrameStatsLine = () => {
  const [summary, setSummary] = useState(() => frameStats.read());
  useEffect(() => {
    const refresh = setInterval(
      () => setSummary(frameStats.read()),
      REFRESH_MS,
    );
    return () => clearInterval(refresh);
  }, []);
  if (!summary) return null;
  return (
    <div className="log-overlay-status">{formatFrameSummary(summary)}</div>
  );
};

export default FrameStatsLine;
