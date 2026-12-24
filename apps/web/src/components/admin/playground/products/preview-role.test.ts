import { describe, expect, it } from 'vitest';
import { previewRole } from './preview-role';

describe('the role of a practice preview', () => {
  it('is the one being tried, if Practice offers it, and else the signed-in one', () => {
    expect(previewRole('catalog_editor', 'owner')).toBe('catalog_editor');
    for (const other of [undefined, 'admin', 'toString', ['manager', 'owner']]) expect(previewRole(other, 'owner')).toBe('owner');
  });
});
