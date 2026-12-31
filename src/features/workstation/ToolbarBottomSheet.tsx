import {
  Captions,
  Ellipsis,
  MessageCircle,
  PenLine,
  SlidersHorizontal,
  SlidersVertical,
  Upload,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';
import { Button } from '../../shared/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../shared/ui/dropdown-menu';
import { type StatusSlot } from './EditStatus';
import FloatingToolbar from './FloatingToolbar';
import { useMoveWithPanel } from '../../shared/bottomSheet/panelMotion';
import { useBottomSheetDrag } from '../../shared/bottomSheet/useBottomSheetDrag';
import './ToolbarBottomSheet.css';

// Height of the compact handle bar area
const HEADER_HEIGHT = 24;

// Content-area snap points (excludes header)
const ONE_ROW_HEIGHT = 64;
const TWO_ROW_HEIGHT = 128;

type ToolbarBottomSheetProps = {
  isEffectsOpen: boolean;
  isEditOpen: boolean;
  isRecordingOpen: boolean;
  /** True while counting in or actively recording — every sheet toggle
   *  stays inert so the recording drawer is the only reachable sheet. */
  isRecordingLocked: boolean;
  isEmpty: boolean;
  onToggleMixer: () => void;
  onToggleLyrics: () => void;
  onToggleEffects: () => void;
  onToggleEdit: () => void;
  onOpenAgent: () => void;
  uploadFile: (file: File) => void;
  isFullscreen: boolean;
  toggleFullscreen: (state?: boolean) => void;
  isLogOverlayOpen: boolean;
  toggleLogOverlay: () => void;
  exportMix: () => void;
  canExport: boolean;
  saveProjectFile: () => void;
  canSaveProjectFile: boolean;
  onRewind: () => void;
  onToggleRecording: () => void;
  /** Height of the active bottom sheet (mixer or lyrics) to lift above */
  sheetOffset: number;
  /** Gets the place where Edit and Effects say what is selected. */
  onStatusSlotChange: (slot: StatusSlot) => void;
};

const ToolbarBottomSheet = (props: ToolbarBottomSheetProps) => {
  const {
    isEffectsOpen,
    isEditOpen,
    isRecordingOpen,
    isRecordingLocked,
    isEmpty,
    onToggleMixer,
    onToggleLyrics,
    onToggleEffects,
    onToggleEdit,
    onOpenAgent,
    uploadFile,
    isFullscreen,
    toggleFullscreen,
    isLogOverlayOpen,
    toggleLogOverlay,
    exportMix,
    canExport,
    saveProjectFile,
    canSaveProjectFile,
    onRewind,
    onToggleRecording,
    sheetOffset,
    onStatusSlotChange,
  } = props;

  const [contentHeight, setContentHeight] = useState(ONE_ROW_HEIGHT);
  const isDraggingRef = useRef(false);

  const snapPoints = useMemo(() => [ONE_ROW_HEIGHT, TWO_ROW_HEIGHT], []);

  const handleHeightChange = useCallback((height: number) => {
    setContentHeight(height);
  }, []);

  const { handlePointerDown, handlePointerMove, handlePointerUp } =
    useBottomSheetDrag({
      snapPoints,
      isDraggingRef,
      onHeightChange: handleHeightChange,
    });

  const isContentSheetOpen = sheetOffset > 0;
  const height = contentHeight + HEADER_HEIGHT;
  // The top of the dock goes to the top of the panel, which covers the rest.
  const lift = isContentSheetOpen ? sheetOffset - height : 0;
  const dockRef = useRef<HTMLDivElement>(null);
  useMoveWithPanel(dockRef, lift);

  return (
    <div
      ref={dockRef}
      className="toolbar-dock"
      style={{ '--lift-by': `${lift}px` } as React.CSSProperties}
    >
      <div className="toolbar-dock__floating">
        {(isEditOpen || isEffectsOpen) && (
          <div ref={onStatusSlotChange} className="edit-status" role="status" />
        )}
        <FloatingToolbar
          isEmpty={isEmpty}
          isRecordingOpen={isRecordingOpen}
          isPartSelected={isEffectsOpen || isEditOpen}
          isRecordingLocked={isRecordingLocked}
          onRewind={onRewind}
          onToggleRecording={onToggleRecording}
        />
      </div>
      <div
        className={classNames('toolbar-sheet', {
          'toolbar-sheet--hidden': isContentSheetOpen,
        })}
        inert={isContentSheetOpen}
        style={{
          height,
          transition: isDraggingRef.current ? 'none' : undefined,
        }}
      >
        <div
          className="toolbar-sheet__header"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div className="bottom-sheet__handle-bar" />
        </div>
        <div
          className="toolbar-sheet__content"
          style={{ height: contentHeight }}
        >
          <div className="toolbar-sheet__row">
            <Button
              variant="secondary"
              size="bar"
              title="Ask for a change"
              onClick={onOpenAgent}
              disabled={isEmpty || isRecordingLocked}
            >
              <MessageCircle />
            </Button>
            <Button
              variant="secondary"
              size="bar"
              title="Lyrics"
              onClick={onToggleLyrics}
              disabled={isEmpty || isRecordingLocked}
            >
              <Captions />
            </Button>
            <Button
              variant="secondary"
              size="bar"
              title="Mixer"
              onClick={onToggleMixer}
              disabled={isEmpty || isRecordingLocked}
            >
              <SlidersVertical />
            </Button>
            <Button
              variant="secondary"
              size="bar"
              title="Effects"
              onClick={onToggleEffects}
              disabled={isEmpty || isRecordingLocked}
            >
              <SlidersHorizontal />
            </Button>
            <Button
              variant="secondary"
              size="bar"
              title="Edit"
              onClick={onToggleEdit}
              disabled={isEmpty || isRecordingLocked}
            >
              <PenLine />
            </Button>
          </div>
          <div className="toolbar-sheet__row">
            <UploadButton uploadFile={uploadFile} />
            <OverflowMenu
              exportMix={exportMix}
              canExport={canExport && !isRecordingLocked}
              saveProjectFile={saveProjectFile}
              canSaveProjectFile={canSaveProjectFile && !isRecordingLocked}
              isFullscreen={isFullscreen}
              toggleFullscreen={toggleFullscreen}
              isLogOverlayOpen={isLogOverlayOpen}
              toggleLogOverlay={toggleLogOverlay}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

type UploadButtonProps = {
  uploadFile: (file: File) => void;
};

const UploadButton = (props: UploadButtonProps) => {
  const { uploadFile } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      for (const file of files) {
        uploadFile(file);
      }
    }
    // Reset so the same file can be uploaded again
    e.target.value = '';
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />
      <Button
        variant="secondary"
        size="bar"
        title="Upload files"
        onClick={() => fileInputRef.current?.click()}
      >
        <Upload />
      </Button>
    </>
  );
};

type OverflowMenuProps = {
  exportMix: () => void;
  canExport: boolean;
  saveProjectFile: () => void;
  canSaveProjectFile: boolean;
  isFullscreen: boolean;
  toggleFullscreen: (state?: boolean) => void;
  isLogOverlayOpen: boolean;
  toggleLogOverlay: () => void;
};

const OverflowMenu = (props: OverflowMenuProps) => {
  const {
    exportMix,
    canExport,
    saveProjectFile,
    canSaveProjectFile,
    isFullscreen,
    toggleFullscreen,
    isLogOverlayOpen,
    toggleLogOverlay,
  } = props;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="bar"
          className="overflow-button"
          title="More"
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={exportMix} disabled={!canExport}>
          Export mix
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={saveProjectFile}
          disabled={!canSaveProjectFile}
        >
          Save project file
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => toggleFullscreen()}>
          {isFullscreen ? 'Exit full screen' : 'Enter full screen'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={toggleLogOverlay}>
          {isLogOverlayOpen ? 'Hide logs' : 'Show logs'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ToolbarBottomSheet;
