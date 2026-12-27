import { useEffect } from 'react';
import useMessage from '../../shared/message';
import { type SignInResult } from './signIn';

const KEY = 'sign-in';

/** Says how the sign-in went, on whichever page it ended. */
const SignInMessage = ({ result }: { result: SignInResult | null }) => {
  const message = useMessage();

  useEffect(() => {
    // After 'signedIn', the open sheet shows it.
    if (result === 'invitationAccepted') {
      message('You are signed in. Open a project to ask for a change.', {
        type: 'success',
        key: KEY,
      });
    } else if (result === 'notInvited') {
      message(
        'This Google account has no invitation, so it cannot use the assistant. Everything else in Mawimbi works without one.',
        { type: 'warning', key: KEY, isLasting: true },
      );
    } else if (result === 'failed') {
      message('The sign-in did not work. Try again.', {
        type: 'warning',
        key: KEY,
        isLasting: true,
      });
    }
  }, [result, message]);

  return null;
};

export default SignInMessage;
