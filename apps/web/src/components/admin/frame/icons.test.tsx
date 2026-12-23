import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon } from './icons';
import { ADMIN_MODULES } from './modules';

const draw = (icon: React.ReactNode) => render(icon).container.querySelector('svg')!;
const path = (icon: React.ReactNode) => draw(icon).querySelector('path')?.getAttribute('d');

describe('icons', () => {
  it('are hidden from screen readers and cannot be focused', () => {
    const svg = draw(<Icon name="today" />);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('exist for every module, and for Add, More and close', () => {
    for (const name of [...ADMIN_MODULES.map((module) => module.icon), 'plus', 'more', 'close'] as const)
      expect(path(<Icon name={name} />), name).toMatch(/^[Mm]/);
  });

  it('have a filled form for the current entry where the mock has one', () => {
    for (const name of ['today', 'products'] as const)
      expect(path(<Icon name={name} filled />)).not.toBe(path(<Icon name={name} />));
    expect(path(<Icon name="help" filled />)).toBe(path(<Icon name="help" />));
  });
});
