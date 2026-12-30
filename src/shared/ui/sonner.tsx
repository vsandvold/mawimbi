import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

// To either side, as on a phone. Sonner's own choice for the bottom right corner
// leaves out the left.
const SWIPE_DIRECTIONS: ToasterProps['swipeDirections'] = [
  'left',
  'right',
  'bottom',
];

// Sonner drops a swipe with the mouse once it has selected some of the text.
const TOAST_OPTIONS: ToasterProps['toastOptions'] = {
  className: 'select-none',
};

/** Clear of the system's swipe bar. */
const BOTTOM: ToasterProps['offset'] = {
  bottom: 'calc(var(--margin) + var(--screen-bottom))',
};

const Toaster = ({ ...props }: ToasterProps) => {
  const host = useFullscreenHost();

  return createPortal(
    <Sonner
      theme="system"
      className="toaster group"
      closeButton
      offset={BOTTOM}
      mobileOffset={BOTTOM}
      toastOptions={TOAST_OPTIONS}
      swipeDirections={SWIPE_DIRECTIONS}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as React.CSSProperties
      }
      {...props}
    />,
    host,
  );
};

// In full screen, nothing outside that element is shown. The messages live in
// an element that moves in and out of it, because a new Toaster would start
// without the ones that are open.
function useFullscreenHost(): HTMLElement {
  const [host] = useState(() => document.createElement('div'));

  useEffect(() => {
    const moveHost = () =>
      (document.fullscreenElement ?? document.body).append(host);
    moveHost();
    document.addEventListener('fullscreenchange', moveHost);
    return () => {
      document.removeEventListener('fullscreenchange', moveHost);
      host.remove();
    };
  }, [host]);

  return host;
}

export { Toaster };
