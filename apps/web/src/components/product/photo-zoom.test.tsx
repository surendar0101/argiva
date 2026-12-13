import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { photo } from '../../../test/shop-fixtures';
import { PhotoZoom } from './photo-zoom';

afterEach(cleanup);

const photos = [
  photo({ alt: 'Front', src: '/photos/p/a/1200.webp', srcSet: '/photos/p/a/400.webp 400w, /photos/p/a/2000.webp 2000w' }),
  photo({ alt: 'Worn', src: '/photos/p/b/1200.webp', srcSet: '/photos/p/b/400.webp 400w, /photos/p/b/2000.webp 2000w' }),
];

function setup(index: number | null = 0) {
  const onClose = vi.fn();
  const onStep = vi.fn();
  const view = render(<PhotoZoom name="Plain Chain" photos={photos} index={index} onClose={onClose} onStep={onStep} />);
  return { onClose, onStep, ...view };
}

describe('PhotoZoom', () => {
  test('is closed when no photo is chosen', () => {
    setup(null);
    expect(document.querySelector('dialog')).not.toHaveAttribute('open');
  });

  test('shows the widest copy of the chosen photo in an open dialog', () => {
    setup(1);
    expect(document.querySelector('dialog')).toHaveAttribute('open');
    const image = screen.getByRole('img', { name: 'Worn' });
    expect(image).toHaveAttribute('src', '/photos/p/b/2000.webp');
  });

  test('the Close button asks to close', () => {
    const { onClose } = setup(0);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  test('Escape (the dialog closing itself) asks to close', () => {
    const { onClose } = setup(0);
    document.querySelector('dialog')!.dispatchEvent(new Event('close'));
    expect(onClose).toHaveBeenCalled();
  });

  test('arrow keys step to the next and previous photo', () => {
    const { onStep } = setup(0);
    const dialog = document.querySelector('dialog')!;
    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(onStep).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    expect(onStep).toHaveBeenLastCalledWith(-1);
  });

  test('Tab on the last control goes to the first, and Shift+Tab on the first goes to the last (focus is kept inside)', () => {
    setup(0);
    const dialog = document.querySelector('dialog')!;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, [tabindex="0"]'));
    const first = controls[0]!;
    const last = controls[controls.length - 1]!;
    last.focus();
    expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false);
    expect(document.activeElement).toBe(first);
    expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(last);
    // In the middle, the browser moves focus itself.
    const middle = controls[1]!;
    middle.focus();
    expect(fireEvent.keyDown(middle, { key: 'Tab' })).toBe(true);
  });

  test('previous and next buttons exist only when there is more than one photo', () => {
    const { onStep } = setup(0);
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(onStep).toHaveBeenCalledWith(1);
    cleanup();
    render(<PhotoZoom name="Plain Chain" photos={[photos[0]!]} index={0} onClose={() => {}} onStep={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
  });

  test('arrow keys do not also pan the picture', () => {
    setup(0);
    const notCancelled = fireEvent.keyDown(document.querySelector('dialog')!, { key: 'ArrowRight' });
    expect(notCancelled).toBe(false);
  });

  test('stepping to another photo resets the pan position', () => {
    const { rerender } = setup(0);
    const pan = screen.getByRole('group', { name: /zoomed photo/i });
    pan.scrollLeft = 300;
    pan.scrollTop = 200;
    rerender(<PhotoZoom name="Plain Chain" photos={photos} index={1} onClose={() => {}} onStep={() => {}} />);
    expect(pan.scrollLeft).toBe(0);
    expect(pan.scrollTop).toBe(0);
  });

  test('a click on the backdrop closes, a click on the picture does not', () => {
    const { onClose } = setup(0);
    fireEvent.click(screen.getByRole('img', { name: 'Front' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector('dialog')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
