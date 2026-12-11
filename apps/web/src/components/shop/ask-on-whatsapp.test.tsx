import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AskOnWhatsapp } from './ask-on-whatsapp';

afterEach(cleanup);

describe('AskOnWhatsapp', () => {
  it('is a plain link that opens a chat in a new tab, with the message filled in', () => {
    render(<AskOnWhatsapp number="919876543210" message="Hi ARGIVA, I have a question about Ring (R-1)." />);
    const link = screen.getByRole('link', { name: 'Ask on WhatsApp' });
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', 'https://wa.me/919876543210?text=Hi%20ARGIVA%2C%20I%20have%20a%20question%20about%20Ring%20(R-1).');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('says it opens in a new tab to screen readers', () => {
    render(<AskOnWhatsapp number="919876543210" message="Hi" />);
    expect(screen.getByRole('link')).toHaveAccessibleDescription(/new tab/i);
  });

  it('renders nothing without a number', () => {
    const { container } = render(<AskOnWhatsapp number={null} message="Hi" />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each(['12345678901x', '1234567890', '1234567890123456', '+919876543210', '9198 7654 3210', '1/../x'])(
    'renders no link for %s, so a stray database value cannot change the address',
    (number) => {
      const { container } = render(<AskOnWhatsapp number={number} message="Hi" />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it.each(['12345678901', '123456789012345'])('keeps the link for %s digits', (number) => {
    render(<AskOnWhatsapp number={number} message="Hi" />);
    expect(screen.getByRole('link')).toHaveAttribute('href', `https://wa.me/${number}?text=Hi`);
  });
});
