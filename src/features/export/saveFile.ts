/** Safari reads the file only after a while, and asks the user first. */
const REVOKE_AFTER_MS = 60_000;
const FALLBACK_NAME = 'Mix';
/** Not allowed in a file name on Windows, macOS or Android, and spaces. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\\/:*?"<>|\s\u0000-\u001f]+/g;
/** A leading dot hides a file, and Windows drops dots at the end. */
const DOTS_AT_ENDS = /^[.\s]+|[.\s]+$/g;

export function toFileName(title: string, extension: string): string {
  const name = title.replace(FORBIDDEN, ' ').replace(DOTS_AT_ENDS, '');
  return `${name || FALLBACK_NAME}.${extension}`;
}

/** Hands a file to the browser, which saves it or asks where to. */
export function saveFile(
  data: ArrayBuffer,
  type: string,
  fileName: string,
): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
