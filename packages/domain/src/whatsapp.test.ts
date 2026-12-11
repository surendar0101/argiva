import { describe, expect, it } from 'vitest';
import { normaliseWhatsapp, whatsappLink } from './whatsapp';

describe('normaliseWhatsapp', () => {
  it.each(['98765 43210', '09876543210', '+91 98765-43210', '919876543210', '(98765) 43210', '+91.98765.43210'])(
    'reads %s as an Indian number',
    (text) => {
      expect(normaliseWhatsapp(text)).toBe('919876543210');
    },
  );

  it('keeps another country code as it is', () => {
    expect(normaliseWhatsapp('+44 20 7946 0958')).toBe('442079460958');
  });

  it.each(['', '   ', '12345', 'abc', '1234567890123456', '0123456789012', '98765 43210 x', '++919876543210', '+', '091'])(
    'does not read %j',
    (text) => {
      expect(normaliseWhatsapp(text)).toBeNull();
    },
  );
});

describe('whatsappLink', () => {
  it('builds a chat link with the message encoded', () => {
    expect(whatsappLink('919876543210', 'Hi & hello')).toBe('https://wa.me/919876543210?text=Hi%20%26%20hello');
  });
});
