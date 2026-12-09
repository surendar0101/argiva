import { describe, expect, it } from 'vitest';
import { isPhotoAlt, MAX_PHOTO_BYTES, MAX_PHOTO_PIXELS } from './photo-files';
import { MESSAGES } from './refusal-messages';

describe('a photo description', () => {
  it.each([
    ['ordinary text', 'Silver kada, front view'],
    ['Tamil', 'வெள்ளி வளையல், முன் பக்கம்'],
    ['Hindi with a conjunct (zero-width joiner)', 'क्\u200Dष चाँदी की पायल'],
    ['Malayalam with a zero-width non-joiner', 'ക്\u200Cഷ വെള്ളി'],
    ['an emoji sequence', 'Silver ring \u{1F469}\u200D\u{1F4BB}'],
    ['200 characters', 'a'.repeat(200)],
  ])('accepts %s', (_name, text) => {
    expect(isPhotoAlt(text)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['201 characters', 'a'.repeat(201)],
    ['a line break', 'two\nlines'],
    ['a tab', 'a\tb'],
    ['a null', 'a\u0000b'],
    ['a zero-width space', 'a\u200Bb'],
    ['a right-to-left mark', 'a\u200Fb'],
    ['a byte order mark', '\uFEFFa'],
    ['a line separator', 'a\u2028b'],
    ['a paragraph separator', 'a\u2029b'],
  ])('refuses %s', (_name, text) => {
    expect(isPhotoAlt(text)).toBe(false);
  });
});

describe('what photo messages say', () => {
  it('takes the limits from the constants', () => {
    expect(MESSAGES.photo_too_large).toContain(`${MAX_PHOTO_BYTES / (1024 * 1024)} MB`);
    expect(MESSAGES.photo_too_many_pixels).toContain(`${MAX_PHOTO_PIXELS / 1_000_000} megapixels`);
  });
});
