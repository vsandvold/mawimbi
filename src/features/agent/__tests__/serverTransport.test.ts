import { afterEach, describe, expect, it, vi } from 'vitest';
import AgentError from '../AgentError';
import { createServerTransport } from '../serverTransport';

const ANSWER = { content: [], stop_reason: 'end_turn', usage: {} };

const respond = (body: string, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

const send = (getToken = async () => 'token') =>
  createServerTransport(getToken).send([], new AbortController().signal);

describe('createServerTransport', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the messages with the sign-in', async () => {
    respond(JSON.stringify(ANSWER));

    await expect(send()).resolves.toEqual(ANSWER);

    const [path, init] = vi.mocked(fetch).mock.calls[0];
    expect(path).toBe('/api/agent');
    expect(init!.body).toBe('{"messages":[]}');
    expect(init!.headers).toMatchObject({ authorization: 'Bearer token' });
  });

  it.each([
    [401, '{"error":"not_signed_in"}', 'signedOut'],
    [429, '{"error":"too_many_requests"}', 'tooManyRequests'],
    [429, 'Netlify says no', 'tooManyRequests'],
    [502, '{"error":"limit_reached"}', 'limitReached'],
    [502, '{"error":"failed"}', 'failed'],
    [502, '<html>Bad gateway</html>', 'failed'],
    [200, '<html>The page of the app</html>', 'failed'],
    [200, 'null', 'failed'],
  ])('reads %i %s as %s', async (status, body, reason) => {
    respond(body, status);

    await expect(send()).rejects.toMatchObject({ reason });
  });

  it('says when there is no connection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed')));

    await expect(send()).rejects.toMatchObject({ reason: 'offline' });
  });

  it('sends nothing once the user is signed out', async () => {
    respond(JSON.stringify(ANSWER));

    const answer = send(async () => {
      throw new AgentError('signedOut');
    });

    await expect(answer).rejects.toMatchObject({ reason: 'signedOut' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gives up when no answer comes', async () => {
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_path, { signal }: RequestInit) =>
          new Promise((_resolve, reject) =>
            signal!.addEventListener('abort', () => reject(signal!.reason)),
          ),
      ),
    );

    const answer = send();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    timeout.abort();

    await expect(answer).rejects.toMatchObject({ reason: 'timeout' });
  });
});
