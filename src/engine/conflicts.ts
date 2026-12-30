/**
 * Detects Git merge conflict markers in text by requiring all three markers
 * (`<<<<<<<`, `=======`, `>>>>>>>`) to appear at line starts in order.
 */
export function hasConflictMarkers(content: string | undefined): boolean {
  if (!content) return false;
  const lines = content.split(/\r?\n/);
  let stage: 0 | 1 | 2 = 0;

  for (const line of lines) {
    if (stage === 0) {
      if (line.startsWith('<<<<<<<')) stage = 1;
    } else if (stage === 1) {
      if (line.startsWith('=======')) stage = 2;
    } else if (line.startsWith('>>>>>>>')) {
      return true;
    }
  }

  return false;
}
