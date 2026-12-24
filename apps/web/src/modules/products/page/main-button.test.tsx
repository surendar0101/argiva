import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MainButton } from './main-button';

describe('the main button', () => {
  afterEach(cleanup);
  it('acts, and says nothing beside itself, when nothing stops it', () => {
    const onPress = vi.fn();
    render(<MainButton onPress={onPress}>Publish</MainButton>);
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onPress).toHaveBeenCalledOnce();
    expect(screen.getByRole('button')).not.toHaveAttribute('aria-disabled');
  });

  it('stays focusable and says why when it cannot act', () => {
    const onPress = vi.fn();
    render(
      <MainButton why="Needs a connection" onPress={onPress}>
        Publish
      </MainButton>,
    );
    const button = screen.getByRole('button', { name: 'Publish' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAccessibleDescription('Needs a connection');
    expect(screen.getByText('Needs a connection')).toBeVisible();
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('does nothing while busy or with nothing to do', () => {
    const onPress = vi.fn();
    render(
      <>
        <MainButton busy onPress={onPress}>
          Saving…
        </MainButton>
        <MainButton blocked onPress={onPress}>
          Save sizes
        </MainButton>
      </>,
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(button);
    }
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is the only copy of it', () => {
    for (const file of ['ready-bar.tsx', 'size-table.tsx', 'piece-table.tsx', '../quick-add/quick-add.tsx']) {
      expect(readFileSync(join(__dirname, file), 'utf8'), file).toContain('<MainButton');
    }
  });

  it('looks dashed when off, as a chip on a locked sheet does', () => {
    const css = readFileSync(join(__dirname, 'page.module.css'), 'utf8');
    expect(css).toMatch(/\.choice:disabled[^{]*\{[^}]*border-style: dashed/);
    expect(css).toMatch(/\.primary\[aria-disabled\][^{]*\{[^}]*border-color: var\(--admin-field\)/);
  });
});
