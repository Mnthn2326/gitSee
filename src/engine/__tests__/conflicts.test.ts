import { describe, expect, it } from 'vitest';
import { hasConflictMarkers } from '../conflicts';

describe('hasConflictMarkers', () => {
  it('detects complete conflict blocks with markers at line starts in order', () => {
    const lf = '<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> feature\n';
    const crlf = 'intro\r\n<<<<<<< HEAD\r\nours\r\n=======\r\ntheirs\r\n>>>>>>> origin/main\r\n';
    expect(hasConflictMarkers(lf)).toBe(true);
    expect(hasConflictMarkers(crlf)).toBe(true);
  });

  it('returns false for single markers like Markdown ======= underlines', () => {
    expect(hasConflictMarkers('Title\n=======\nBody text')).toBe(false);
    expect(hasConflictMarkers('<<<<<<< HEAD\nonly start')).toBe(false);
    expect(hasConflictMarkers('>>>>>>> feature\nonly end')).toBe(false);
    expect(hasConflictMarkers('<<<<<<< HEAD\nours\n=======\ntheirs')).toBe(false);
  });

  it('returns false when markers are not at line starts or are out of order', () => {
    expect(hasConflictMarkers('see <<<<<<< and ======= and >>>>>>> inline')).toBe(false);
    expect(hasConflictMarkers('  <<<<<<< HEAD\n  =======\n  >>>>>>> feature')).toBe(false);
    expect(hasConflictMarkers('>>>>>>> feature\n=======\n<<<<<<< HEAD')).toBe(false);
    expect(hasConflictMarkers('=======\n<<<<<<< HEAD\n>>>>>>> feature')).toBe(false);
  });

  it('handles empty or undefined input', () => {
    expect(hasConflictMarkers(undefined)).toBe(false);
    expect(hasConflictMarkers('')).toBe(false);
  });
});
