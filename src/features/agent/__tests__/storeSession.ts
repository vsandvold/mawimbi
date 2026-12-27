/** Signs in, as if the user had come back from Google. */
export function storeSession({ lifetimeMs = 3_600_000 } = {}): void {
  localStorage.setItem(
    'mawimbi-agent-session',
    JSON.stringify({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresAt: Date.now() + lifetimeMs,
    }),
  );
}
