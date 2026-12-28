import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../shared/ui/alert-dialog';
import { useRecordingService } from '../recording/useRecordingService';

// Asks before the project is left during a recording. A take is only saved
// once it is stopped; every other change is saved as it is made. The take goes
// on while the question is open.
const LeaveRecordingDialog = () => {
  // From the start of the count-in until the take is saved.
  const isTakeAtRisk = useRecordingService().isTransportLocked;
  const blocker = useBlocker(isTakeAtRisk);
  const isAsking = blocker.state === 'blocked';

  // The take was saved while the question was open.
  useEffect(() => {
    if (isAsking && !isTakeAtRisk) blocker.reset();
  }, [isAsking, isTakeAtRisk, blocker]);

  // Closing or reloading the page: the browser asks, in its own words.
  useEffect(() => {
    if (!isTakeAtRisk) return;
    const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', askFirst);
    return () => window.removeEventListener('beforeunload', askFirst);
  }, [isTakeAtRisk]);

  return (
    <AlertDialog
      open={isAsking}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Discard recording?</AlertDialogTitle>
          <AlertDialogDescription>
            You are still recording. If you leave now, the recording is lost. To
            keep it, stop recording first.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep recording</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={(event) => {
              // Or the dialog would close itself, which means staying.
              event.preventDefault();
              blocker.proceed?.();
            }}
          >
            Discard and leave
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default LeaveRecordingDialog;
