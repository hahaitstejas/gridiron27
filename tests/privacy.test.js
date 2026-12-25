import { describe, it, expect } from 'vitest';
import { dropFaces } from '../src/online/backend.js';

describe('public files', () => {
  it('carry no face pictures, and keep everything else', () => {
    const d = { teams: [{ logo: { dataUrl: 'data:x' }, coach: { face: 'data:y' }, roster: [{ last: 'A', face: 'faces/a.jpg', photo: 'data:z' }] }] };
    expect(dropFaces(d)).toEqual({ teams: [{ logo: { dataUrl: 'data:x' }, coach: {}, roster: [{ last: 'A' }] }] });
  });
});
