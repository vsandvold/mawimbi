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

const Toaster = ({ ...props }: ToasterProps) => {
  const host = useFullscreenHost();

  return createPortal(
    <Sonner
      theme="system"
      className="toaster group"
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
