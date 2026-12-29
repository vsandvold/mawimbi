import {
  Ellipsis,
  MessageCircle,
  Music,
  PenLine,
  Redo,
  SlidersHorizontal,
  Undo,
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
import ControlSvg from '../../icons/control.svg?react';
import { type StatusSlot } from './EditStatus';
import FloatingToolbar from './FloatingToolbar';
import { useBottomSheetDrag } from '../../shared/bottomSheet/useBottomSheetDrag';
import './Toolbar.css';
import './ToolbarBottomSheet.css';

// Height of the compact handle bar area
const HEADER_HEIGHT = 20;

// Content-area snap points (excludes header)
const ONE_ROW_HEIGHT = 48;
const TWO_ROW_HEIGHT = 96;

type ToolbarBottomSheetProps = {
  isMixerOpen: boolean;
  isLyricsOpen: boolean;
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
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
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
    isMixerOpen,
    isLyricsOpen,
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
    undo,
    redo,
    canUndo,
    canRedo,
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
  const totalHeight = isContentSheetOpen ? 0 : contentHeight + HEADER_HEIGHT;
  const lyricsIconClass = classNames({ 'show-lyrics': isLyricsOpen });
  const mixerIconClass = classNames('custom-icon', {
    'show-mixer': isMixerOpen,
  });
  const effectsIconClass = classNames({ 'show-effects': isEffectsOpen });

  return (
    <div
      className="toolbar-dock"
      style={
        {
          '--offset': `${sheetOffset}px`,
          transition: isDraggingRef.current ? 'none' : undefined,
        } as React.CSSProperties
      }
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
        style={{
          height: totalHeight,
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
              variant="ghost"
              size="icon-lg"
              className="button"
              title="Ask for a change"
              onClick={onOpenAgent}
              disabled={isEmpty || isRecordingLocked}
            >
              <MessageCircle />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              title={isLyricsOpen ? 'Hide lyrics' : 'Show lyrics'}
              onClick={onToggleLyrics}
              disabled={isEmpty || isRecordingLocked}
            >
              <PenLine className={lyricsIconClass} />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              title={isMixerOpen ? 'Hide mixer' : 'Show mixer'}
              onClick={onToggleMixer}
              disabled={isEmpty || isRecordingLocked}
            >
              <span className={mixerIconClass}>
                <ControlSvg />
              </span>
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              title={isEffectsOpen ? 'Hide effects' : 'Show effects'}
              onClick={onToggleEffects}
              disabled={isEmpty || isRecordingLocked}
            >
              <SlidersHorizontal className={effectsIconClass} />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              title={isEditOpen ? 'Hide notes' : 'Edit notes'}
              onClick={onToggleEdit}
              disabled={isEmpty || isRecordingLocked}
            >
              <Music />
            </Button>
          </div>
          <div className="toolbar-sheet__row">
            <UploadButton uploadFile={uploadFile} />
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              aria-label="Undo"
              title="Undo"
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              className="button"
              aria-label="Redo"
              title="Redo"
              disabled={!canRedo}
              onClick={redo}
            >
              <Redo />
            </Button>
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
        variant="ghost"
        size="icon-lg"
        className="button"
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
          variant="ghost"
          size="icon-lg"
          className="button overflow-button"
          aria-label="More"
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
          {isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={toggleLogOverlay}>
          {isLogOverlayOpen ? 'Hide Logs' : 'View Logs'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ToolbarBottomSheet;
