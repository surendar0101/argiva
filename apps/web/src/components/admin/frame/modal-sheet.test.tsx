import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModalSheet } from './more-sheet';

afterEach(cleanup);

/** A second Escape or Android Back closes a dialog whatever the page says. */
async function closeNatively(dialog: HTMLDialogElement) {
  await act(async () => {
    dialog.close();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}
const sheet = (locked: boolean, onClose = vi.fn()) => (
  <ModalSheet title="Sheet" locked={locked} onClose={onClose}>
    <p>Words</p>
  </ModalSheet>
);
const dialog = () => screen.getByText('Words').closest('dialog')!;

describe('ModalSheet closed by the browser itself', () => {
  it('stays closed when it is not locked, so that what it opened is not covered', async () => {
    const onClose = vi.fn();
    render(sheet(false, onClose));
    await closeNatively(dialog());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog().open).toBe(false);
  });

  it('is shown again when it is locked', async () => {
    render(sheet(true));
    await closeNatively(dialog());
    expect(dialog().open).toBe(true);
  });

  it('is not shown over another open dialog', async () => {
    render(
      <>
        {sheet(true)}
        <dialog open>Another</dialog>
      </>,
    );
    await closeNatively(dialog());
    expect(dialog().open).toBe(false);
  });
});
