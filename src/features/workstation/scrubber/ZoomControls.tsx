import { Minus, Plus } from 'lucide-react';
import { Button } from '../../../shared/ui/button';
import { type CSSProperties } from 'react';
import { useIsServiceRecording } from '../../recording/useRecordingService';
import { usePixelsPerSecond } from '../useWorkstation';
import {
  MAX_PIXELS_PER_SECOND,
  MIN_PIXELS_PER_SECOND,
  zoomIn,
  zoomOut,
} from '../workstationSignals';
import './ZoomControls.css';

type ZoomControlsProps = {
  style?: CSSProperties;
};

const ZoomControls = ({ style }: ZoomControlsProps) => {
  const isRecording = useIsServiceRecording();
  const zoom = usePixelsPerSecond();

  return (
    <div className="zoom-controls" style={style}>
      <Button
        variant="ghost"
        size="icon-sm"
        className="button zoom-controls__button"
        title="Zoom in"
        onClick={zoomIn}
        disabled={zoom >= MAX_PIXELS_PER_SECOND || isRecording}
      >
        <Plus />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="button zoom-controls__button"
        title="Zoom out"
        onClick={zoomOut}
        disabled={zoom <= MIN_PIXELS_PER_SECOND || isRecording}
      >
        <Minus />
      </Button>
    </div>
  );
};

export default ZoomControls;
