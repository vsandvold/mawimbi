const STORAGE_KEY = 'mawimbi-agent-access-code';

// For browsers that refuse storage: the code then lasts until a reload.
let currentCode: string | null = null;

export function getAccessCode(): string {
  if (currentCode === null) {
    try {
      currentCode = localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      currentCode = '';
    }
  }
  return currentCode;
}

/** An empty code forgets the one that is there. */
export function setAccessCode(code: string): void {
  currentCode = code.trim();
  try {
    if (currentCode) localStorage.setItem(STORAGE_KEY, currentCode);
    else localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('[agent] Could not store the access code', error);
  }
}
