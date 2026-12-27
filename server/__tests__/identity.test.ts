import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_PATH } from '../../src/features/agent/agentProtocol';
import { config } from '../../netlify/functions/agent';
import { isInvited } from '../identity';

const SITE = 'https://mawimbi.example';

/** Stands in for Netlify Identity, which knows one token. */
function setUpIdentity({ isInviteOnly = true, userStatus = 200 } = {}) {
  const ask = vi.fn(async (url: URL, init?: RequestInit) => {
    if (url.href === `${SITE}/.netlify/identity/settings`) {
      return Response.json({ disable_signup: isInviteOnly });
    }
    expect(url.href).toBe(`${SITE}/.netlify/identity/user`);
    const { authorization } = init!.headers as Record<string, string>;
    const isKnown = authorization === 'Bearer good';
    return Response.json({}, { status: isKnown ? userStatus : 401 });
  });
  vi.stubGlobal('fetch', ask);
  return ask;
}

const check = (authorization?: string) =>
  isInvited(
    new Request('https://another-host.example/api/agent', {
      headers: authorization ? { authorization } : {},
    }),
    SITE,
  );

describe('isInvited', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves it to Identity whether a token is good', async () => {
    setUpIdentity();

    expect(await check('Bearer good')).toBe(true);
    expect(await check('Bearer forged')).toBe(false);
  });

  it('asks nobody about a request without a token', async () => {
    const ask = setUpIdentity();

    expect(await check()).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('lets nobody in while everybody can register', async () => {
    setUpIdentity({ isInviteOnly: false });

    await expect(check('Bearer good')).rejects.toThrow('Registration is open');
  });

  it('does not take trouble at Identity for a missing sign-in', async () => {
    setUpIdentity({ userStatus: 503 });

    await expect(check('Bearer good')).rejects.toThrow('503');
  });
});

it('the function is where the app looks for it', () => {
  expect(config.path).toBe(AGENT_PATH);
});
