import { describe, expect, it } from 'vitest';
import { createVersions } from './versions';

const AT = '2026-12-24T05:10:00.000Z';
const care = [{ field: 'careInstructions' as const, by: 'Ravi', at: AT }];

describe('versions', () => {
  it('takes a value only from the same version of that field or a newer one', () => {
    const versions = createVersions(3, { name: 'Ring' });
    expect(versions.offer('name', 2, 'old')).toBe(false);
    expect(versions.offer('name', 5, 'new')).toBe(true);
    expect(versions.offer('name', 4, 'older')).toBe(false);
    expect(versions.value('name')).toBe('new');
    expect(versions.value('unknown')).toBeNull();
  });

  it('moves the action version with clean answers, own actions and reads', () => {
    const versions = createVersions(1, {});
    versions.answered(2, [], []);
    expect([versions.seen(), versions.action(), versions.outOfDate()]).toEqual([2, 2, false]);
    versions.acted(4);
    versions.loaded(3);
    expect([versions.seen(), versions.action()]).toEqual([4, 4]);
  });

  it('holds it for a change nobody can name, until that version is loaded', () => {
    const versions = createVersions(1, {});
    versions.answered(4, [], [], true);
    versions.answered(5, [], []);
    versions.loaded(3);
    expect([versions.seen(), versions.action(), versions.outOfDate()]).toEqual([5, 1, true]);
    versions.loaded(4);
    expect([versions.action(), versions.outOfDate()]).toEqual([5, false]);
  });

  it('holds the action version until each changed field is shown and each part loaded', () => {
    const versions = createVersions(1, {});
    versions.answered(5, care, [{ what: 'sizes', by: null, at: AT }]);
    expect([versions.seen(), versions.action(), versions.outOfDate()]).toEqual([5, 1, true]);
    versions.loaded(5);
    expect(versions.parts()).toEqual([]);
    expect(versions.outOfDate()).toBe(true);
    versions.offer('careInstructions', 4, 'old');
    versions.shows('careInstructions');
    expect(versions.outOfDate()).toBe(true);
    versions.offer('careInstructions', 5, 'theirs');
    versions.shows('careInstructions');
    expect([versions.outOfDate(), versions.action()]).toEqual([false, 5]);
  });
});

describe('a replayed older answer', () => {
  const shownFields = (version: number) => [{ field: 'shownFields' as const, by: 'Ravi', at: AT, version }];
  const photos = (version: number, by = 'Ravi') => [{ what: 'photos' as const, by, at: AT, version }];

  it('does not lower the version a field must reach', () => {
    const versions = createVersions(5, { shownFields: 'old' });
    // Care, saved at 9 while the answer for the save that made 7 was lost.
    versions.answered(9, shownFields(8), [], false, true);
    versions.answered(7, shownFields(6), [], false, true);
    versions.loaded(8);
    versions.offer('shownFields', 8, 'theirs');
    versions.shows('shownFields');
    expect([versions.outOfDate(), versions.action()]).toEqual([true, 5]);
    versions.loaded(9);
    versions.offer('shownFields', 9, 'theirs');
    versions.shows('shownFields');
    expect([versions.outOfDate(), versions.action()]).toEqual([false, 9]);
  });

  it.each([7, 8])('keeps the newer part, also after a late read at %i', (late) => {
    const versions = createVersions(5, {});
    versions.answered(9, [], photos(8, 'Meena'), false, true);
    versions.answered(7, [], photos(6), false, true);
    expect(versions.parts()).toMatchObject([{ by: 'Meena', version: 8 }]);
    versions.loaded(late);
    expect([versions.outOfDate(), versions.action(), versions.parts().length]).toEqual([true, 5, 1]);
    versions.loaded(9);
    expect([versions.outOfDate(), versions.action()]).toEqual([false, 9]);
  });
});
