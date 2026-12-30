import { Minus, Plus } from 'lucide-react';
import { Button } from '../../shared/ui/button';
import { type CSSProperties, useRef } from 'react';
import { usePanelDrag } from '../../shared/bottomSheet/panelMotion';
import { useRecordingService } from '../recording/useRecordingService';
import { useZoom } from './useZoom';
import './ZoomControls.css';

type ZoomControlsProps = {
  style?: CSSProperties;
};

const ZoomControls = ({ style }: ZoomControlsProps) => {
  const { isRecording } = useRecordingService();
  const { isMaxZoom, isMinZoom, zoomIn, zoomOut } = useZoom();

  const ref = useRef<HTMLDivElement>(null);
  usePanelDrag(ref);

  return (
    <div ref={ref} className="zoom-controls" style={style}>
      <Button
        variant="ghost"
        size="icon"
        title="Zoom in"
        onClick={zoomIn}
        disabled={isMaxZoom || isRecording}
      >
        <Plus />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        title="Zoom out"
        onClick={zoomOut}
        disabled={isMinZoom || isRecording}
      >
        <Minus />
      </Button>
    </div>
  );
};

export default ZoomControls;
