import { useThemeManifest } from '@argiva/ui';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ShopLook } from './shop-look';

function Probe() {
  return <p>look is {useThemeManifest().id}</p>;
}

describe('ShopLook', () => {
  it('scopes the chosen look to its own wrapper', () => {
    render(
      <ShopLook lookId="warm-craft">
        <Probe />
      </ShopLook>,
    );
    const wrapper = screen.getByText('look is warm-craft').closest('[data-theme]');
    expect(wrapper).toHaveAttribute('data-theme', 'warm-craft');
  });
});
