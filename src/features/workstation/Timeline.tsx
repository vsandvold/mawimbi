import { useRecordingService } from '../recording/useRecordingService';
import { useTrackService } from '../tracks/useTrackService';
import { type Track, type TrackColor } from '../tracks/types';
import RhythmOverlay from '../rhythm/RhythmOverlay';
import Spectrogram from '../spectrogram/Spectrogram';
import { getTimelineTrackClass } from './timelineTrackTier';
import { useEditMode } from './useEditMode';
import './Timeline.css';

const RECORDING_TRACK_ID = '__recording__';

type TimelineProps = {
  pixelsPerSecond: number;
  recordingColor: TrackColor;
  tracks: Track[];
};

const Timeline = ({
  pixelsPerSecond,
  recordingColor,
  tracks,
}: TimelineProps) => {
  const { isRecording } = useRecordingService();
  const { mutedTracks, focusedTracks, dragTargetTrackId } = useTrackService();
  const { activeEditTrackId } = useEditMode();

  const recordingTrack: Track = {
    trackId: RECORDING_TRACK_ID,
    color: recordingColor,
    fileName: 'Recording',
    index: tracks.length,
  };

  return (
    <div className="timeline">
      {tracks.map((track) => {
        const timelineTrackClass = getTimelineTrackClass(
          track,
          mutedTracks,
          focusedTracks,
          dragTargetTrackId,
          activeEditTrackId,
        );
        return (
          <div
            key={track.trackId}
            className={timelineTrackClass}
            data-track-id={track.trackId}
          >
            <Spectrogram pixelsPerSecond={pixelsPerSecond} track={track} />
          </div>
        );
      })}
      <RhythmOverlay pixelsPerSecond={pixelsPerSecond} tracks={tracks} />
      {isRecording && (
        <div className="timeline__track">
          <Spectrogram
            pixelsPerSecond={pixelsPerSecond}
            track={recordingTrack}
            isRecordingTrack
          />
        </div>
      )}
    </div>
  );
};

export default Timeline;
