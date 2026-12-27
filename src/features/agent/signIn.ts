// signIn — who may use the agent (spec 012, decision 1): people that the owner
// has invited, through Google and Netlify Identity. It speaks to Identity
// itself, because Netlify's library forgets the user with every browser
// session, and signs out when a refresh fails without a connection.

import AgentError from './AgentError';
import { IDENTITY_PATH } from './agentProtocol';

const SESSION_KEY = 'mawimbi-agent-session';
const RETURN_KEY = 'mawimbi-sign-in-return';
const PROVIDER = 'google';
/** So that a token does not run out on its way to the server. */
const EXPIRY_MARGIN_MS = 60_000;

type Session = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

/** Where to go on after the way to Google and back. */
type SignInReturn = {
  path: string;
  /** What was in the text field. An invitation has none. */
  draft?: string;
};

export type SignInResult =
  'signedIn' | 'invitationAccepted' | 'notInvited' | 'failed';

// For browsers that refuse storage: the user then stays until a reload.
let unstoredSession: Session | null = null;
let returnedDraft: string | null = null;

export function isSignedIn(): boolean {
  return readSession() !== null;
}

/** Leaves the page. `draft` is there again afterwards. */
export function signIn(draft: string): void {
  const { pathname, search } = window.location;
  rememberReturn({ path: pathname + search, draft });
  window.location.assign(getSignInUrl());
}

export function signOut(): void {
  saveSession(null);
}

/** Rejects with `signedOut`, or as `fetch` does without a connection. */
export async function getAccessToken(signal?: AbortSignal): Promise<string> {
  const session = readSession();
  if (!session) throw new AgentError('signedOut');
  if (session.expiresAt - EXPIRY_MARGIN_MS > Date.now()) {
    return session.accessToken;
  }

  const response = await fetch(`${IDENTITY_PATH}/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    }),
    signal,
  });
  if (response.ok) {
    const renewed = toSession(await response.json());
    saveSession(renewed);
    return renewed.accessToken;
  }

  // Each one works once, and another tab may have been faster.
  const current = readSession();
  if (current && current.refreshToken !== session.refreshToken) {
    return current.accessToken;
  }
  const isRefused = response.status === 400 || response.status === 401;
  if (!isRefused) throw new AgentError('failed');
  signOut();
  throw new AgentError('signedOut');
}

/**
 * Reads what Identity has put into the address. Call it before anything else
 * looks at the address. `null` if the page was opened in another way.
 */
export function takeSignInReturn(): SignInResult | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const invitation = params.get('invite_token');
  if (invitation) {
    rememberReturn({ path: '/' });
    window.location.replace(getSignInUrl(invitation));
    return null;
  }
  const hasAnswer = params.has('access_token') || params.has('error');
  if (!hasAnswer) return null;

  const signInReturn = takeReturn();
  // Tokens must not stay in the address or in the browser's history.
  window.history.replaceState(null, '', signInReturn?.path ?? '/');
  // An address made by somebody else could sign the user in as that person.
  if (!signInReturn) return 'failed';

  returnedDraft = signInReturn.draft ?? null;
  if (params.has('access_token')) {
    saveSession(toSession(Object.fromEntries(params)));
    return returnedDraft === null ? 'invitationAccepted' : 'signedIn';
  }
  const description = params.get('error_description') ?? '';
  console.warn('[agent] Sign-in failed:', params.get('error'), description);
  return /signup/i.test(description) ? 'notInvited' : 'failed';
}

/** Once after coming back: what was in the text field. */
export function takeReturnedDraft(): string | null {
  const draft = returnedDraft;
  returnedDraft = null;
  return draft;
}

function getSignInUrl(invitation?: string): string {
  const params = new URLSearchParams({ provider: PROVIDER });
  if (invitation) params.set('invite_token', invitation);
  return `${IDENTITY_PATH}/authorize?${params}`;
}

function toSession(answer: Record<string, unknown>): Session {
  return {
    accessToken: String(answer.access_token),
    refreshToken: String(answer.refresh_token),
    expiresAt: Date.now() + Number(answer.expires_in) * 1000,
  };
}

function readSession(): Session | null {
  try {
    const stored = localStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : unstoredSession;
  } catch {
    return unstoredSession;
  }
}

function saveSession(session: Session | null): void {
  unstoredSession = null;
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    unstoredSession = session;
    console.warn('[agent] Could not store the sign-in', error);
  }
}

function rememberReturn(signInReturn: SignInReturn): void {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(signInReturn));
  } catch (error) {
    console.warn('[agent] Could not store the way back', error);
  }
}

function takeReturn(): SignInReturn | null {
  try {
    const stored = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}
