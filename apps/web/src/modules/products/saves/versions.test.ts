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
