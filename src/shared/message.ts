import { useCallback } from 'react';
import { toast } from 'sonner';

type MessageType = 'error' | 'info' | 'loading' | 'success' | 'warning';

type MessageOptions = {
  type: MessageType;
  key?: string;
  /**
   * Stays until the user closes it. Give it a key that nothing else uses.
   * It shows at the top, because at the bottom it would cover the toolbar.
   */
  isLasting?: boolean;
};

// Also set for other messages, as undefined: one that replaces a lasting
// message would inherit what it does not set.
const LASTING = {
  duration: Infinity,
  closeButton: true,
  position: 'top-center',
} as const;
const NOT_LASTING = {
  duration: undefined,
  closeButton: undefined,
  position: undefined,
};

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
