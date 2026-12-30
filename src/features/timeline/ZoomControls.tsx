import { Minus, Plus } from 'lucide-react';
import { Button } from '../../shared/ui/button';
import { useRef } from 'react';
import { useMoveWithPanel } from '../../shared/bottomSheet/panelMotion';
import { useRecordingService } from '../recording/useRecordingService';
import { useZoom } from './useZoom';
import { getDrawerBottomStyle } from './drawerStyles';
import './ZoomControls.css';

type ZoomControlsProps = {
  drawerHeight: number;
};

const ZoomControls = ({ drawerHeight }: ZoomControlsProps) => {
  const { isRecording } = useRecordingService();
  const { isMaxZoom, isMinZoom, zoomIn, zoomOut } = useZoom();

  const ref = useRef<HTMLDivElement>(null);
  useMoveWithPanel(ref, drawerHeight);

  return (
    <div
      ref={ref}
      className="zoom-controls"
      style={getDrawerBottomStyle(drawerHeight)}
    >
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
