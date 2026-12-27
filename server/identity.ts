// Asks Netlify Identity whether a request comes from somebody who is invited.

import { IDENTITY_PATH } from '../src/features/agent/agentProtocol';

// Together with the call to Claude, it has to fit into Netlify's 60 s.
const TIMEOUT_MS = 3_000;

/**
 * Rejects when Identity cannot be asked, and while registration is open:
 * then a sign-in says nothing, because every visitor can have one.
 */
export async function isInvited(
  request: Request,
  siteUrl: string,
): Promise<boolean> {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return false;

  const ask = (path: string, headers?: HeadersInit) =>
    fetch(new URL(IDENTITY_PATH + path, siteUrl), {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  // Identity checks the signature. Reading the token here would not.
  const [user, settings] = await Promise.all([
    ask('/user', { authorization }),
    ask('/settings'),
  ]);
  if (!settings.ok) throw new Error(`Identity answered ${settings.status}`);
  const { disable_signup: isInviteOnly } = await settings.json();
  if (isInviteOnly !== true) {
    throw new Error('Registration is open. Set it to "Invite only" in Netlify');
  }
  if (user.status >= 500) throw new Error(`Identity answered ${user.status}`);
  return user.ok;
}
