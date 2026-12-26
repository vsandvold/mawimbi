import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { BrowserSupportProvider } from './browserSupport';
import App from './App';
import AudioStartup from './features/audio/AudioStartup';
import { Toaster } from './shared/ui/sonner';
import { ThemeProvider } from './shared/hooks/useTheme';
import LogService from './shared/log/LogService';
import './index.css';

// Intercept console methods before any logging occurs
LogService.install();

// The routes are in App. Only this kind of router can hold back a navigation
// (LeaveRecordingDialog).
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

const root = createRoot(document.getElementById('root')!);
root.render(
  <>
    <AudioStartup />
    <ThemeProvider>
      <BrowserSupportProvider>
        <RouterProvider router={router} />
      </BrowserSupportProvider>
      <Toaster />
    </ThemeProvider>
  </>,
);
