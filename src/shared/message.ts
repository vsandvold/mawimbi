import { useCallback } from 'react';
import { toast } from 'sonner';

type MessageType = 'error' | 'info' | 'loading' | 'success' | 'warning';

type MessageOptions = {
  type: MessageType;
  key?: string;
  /** Stays until the user closes it. Give it a key that nothing else uses. */
  isLasting?: boolean;
};

// Also set for other messages, as undefined: one that replaces a lasting
// message would inherit what it does not set.
const LASTING = { duration: Infinity, closeButton: true };
const NOT_LASTING = { duration: undefined, closeButton: undefined };

const useMessage = () => {
  return useCallback(
    (msg: string, { type, key, isLasting }: MessageOptions) => {
      toast[type](msg, { id: key, ...(isLasting ? LASTING : NOT_LASTING) });
    },
    [],
  );
};

export function dismissMessage(key: string): void {
  toast.dismiss(key);
}

export default useMessage;
