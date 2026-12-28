/** Safari reads the file only after a while, and asks the user first. */
const REVOKE_AFTER_MS = 60_000;
const FALLBACK_NAME = 'Mawimbi';
/** Not allowed in a file name on Windows, macOS or Android, and spaces. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\\/:*?"<>|\s\u0000-\u001f]+/g;
/** A leading dot hides a file, and Windows drops dots at the end. */
const DOTS_AT_ENDS = /^[.\s]+|[.\s]+$/g;

export function toFileName(title: string, extension: string): string {
  return `${cleanFileName(title) || FALLBACK_NAME}.${extension}`;
}

/** Without what a file name must not have. Can be empty. */
export function cleanFileName(name: string): string {
  return name.replace(FORBIDDEN, ' ').replace(DOTS_AT_ENDS, '');
}

/** Hands a file to the browser, which saves it or asks where to. */
export function saveFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
