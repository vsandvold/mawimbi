import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAccessToken,
  isSignedIn,
  signOut,
  takeReturnedDraft,
  takeSignInReturn,
} from '../signIn';
import { storeSession } from './storeSession';

const RETURN_KEY = 'mawimbi-sign-in-return';
const TOKENS = 'access_token=new&refresh_token=next&expires_in=3600';

const respond = (status: number, body: object = {}) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(body, { status })),
  );

/** The user left `/project/1` to sign in, and is back at `/`. */
const comeBackWith = (hash: string) => {
  sessionStorage.setItem(
    RETURN_KEY,
    JSON.stringify({ path: '/project/1', draft: 'Guitar down' }),
  );
  window.history.replaceState(null, '', `/#${hash}`);
};

describe('signIn', () => {
  beforeEach(() => {
    signOut();
    sessionStorage.clear();
    takeReturnedDraft();
    window.history.replaceState(null, '', '/');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  describe('coming back', () => {
    it('signs in, and goes on where the user left', async () => {
      comeBackWith(TOKENS);

      expect(takeSignInReturn()).toBe('signedIn');

      expect(window.location.href).toMatch(/\/project\/1$/);
      expect(await getAccessToken()).toBe('new');
      expect(takeReturnedDraft()).toBe('Guitar down');
      expect(takeReturnedDraft()).toBeNull();
    });

    it('says so when that was for an invitation', () => {
      sessionStorage.setItem(RETURN_KEY, '{"path":"/"}');
      window.history.replaceState(null, '', `/#${TOKENS}`);

      expect(takeSignInReturn()).toBe('invitationAccepted');
      expect(takeReturnedDraft()).toBeNull();
    });

    it('takes no sign-in from an address that somebody else made', () => {
      window.history.replaceState(null, '', `/#${TOKENS}`);

      expect(takeSignInReturn()).toBe('failed');

      expect(isSignedIn()).toBe(false);
      expect(window.location.hash).toBe('');
    });

    it.each([
      ['Signups+not+allowed+for+this+instance', 'notInvited'],
      ['The+user+denied+access', 'failed'],
    ])('reads the error "%s" as %s', (description, expected) => {
      comeBackWith(`error=access_denied&error_description=${description}`);

      expect(takeSignInReturn()).toBe(expected);
      expect(isSignedIn()).toBe(false);
      expect(window.location.pathname).toBe('/project/1');
    });

    it('leaves every other address alone', () => {
      window.history.replaceState(null, '', '/project/1?a=b#c');

      expect(takeSignInReturn()).toBeNull();
      expect(window.location.href).toMatch(/\/project\/1\?a=b#c$/);
    });
  });

  describe('getAccessToken', () => {
    it('renews a token that is about to run out', async () => {
      storeSession({ lifetimeMs: 30_000 });
      respond(200, {
        access_token: 'new',
        refresh_token: 'next',
        expires_in: 3600,
      });

      expect(await getAccessToken()).toBe('new');
      expect(await getAccessToken()).toBe('new');

      expect(fetch).toHaveBeenCalledTimes(1);
      const [path, init] = vi.mocked(fetch).mock.calls[0];
      expect(path).toBe('/.netlify/identity/token');
      expect(String(init!.body)).toBe(
        'grant_type=refresh_token&refresh_token=refresh',
      );
    });

    it('signs out when the renewal is refused', async () => {
      storeSession({ lifetimeMs: 0 });
      respond(400);

      await expect(getAccessToken()).rejects.toMatchObject({
        reason: 'signedOut',
      });
      expect(isSignedIn()).toBe(false);
    });

    it.each([
      ['without a connection', () => Promise.reject(new TypeError('Failed'))],
      ['when Identity is down', async () => Response.json({}, { status: 503 })],
    ])('stays signed in %s', async (_name, answer) => {
      storeSession({ lifetimeMs: 0 });
      vi.stubGlobal('fetch', vi.fn(answer));

      await expect(getAccessToken()).rejects.toThrow();
      expect(isSignedIn()).toBe(true);
    });

    it('takes the token of another tab that was faster', async () => {
      storeSession({ lifetimeMs: 0 });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          localStorage.setItem(
            'mawimbi-agent-session',
            '{"accessToken":"theirs","refreshToken":"other","expiresAt":9e15}',
          );
          return Response.json({}, { status: 400 });
        }),
      );

      expect(await getAccessToken()).toBe('theirs');
    });
  });
});
