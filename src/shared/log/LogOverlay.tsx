import { type ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '../ui/button';
import useLogService from './useLogService';
import type { LogLevel } from './LogService';
import './LogOverlay.css';

const LEVEL_LABELS: Record<LogLevel, string> = {
  log: 'LOG',
  warn: 'WRN',
  error: 'ERR',
  debug: 'DBG',
};

type LogOverlayProps = {
  isOpen: boolean;
  onClose: () => void;
  /** One line about how the app is doing, above the entries. */
  status?: ReactNode;
};

const LogOverlay = (props: LogOverlayProps) => {
  const { isOpen, onClose, status } = props;
  const { entries, clear } = useLogService();
  const listRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new entries arrive
  useEffect(() => {
    if (isOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [entries, isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="log-overlay">
      <div className="log-overlay-header">
        <h2 className="log-overlay-title">Logs</h2>
        <div className="log-overlay-actions">
          <Button variant="secondary" onClick={clear}>
            Clear
          </Button>
          <Button variant="ghost" size="icon" title="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      </div>
      {status}
      <div className="log-overlay-list" ref={listRef}>
        {entries.map((entry) => (
          <div key={entry.id} className={`log-entry log-entry-${entry.level}`}>
            <span className="log-entry-level">{LEVEL_LABELS[entry.level]}</span>
            <span className="log-entry-time">
              {formatTime(entry.timestamp)}
            </span>
            <span className="log-entry-message">{entry.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${h}:${m}:${s}.${ms}`;
}

export default LogOverlay;
