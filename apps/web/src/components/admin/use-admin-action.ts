'use client';

import { startTransition, useActionState } from 'react';
import { IDLE, type IdleState } from './form-state';

/**
 * Runs a server action for a form. Only the new input is sent: the last answer (which may hold a
 * temporary password or backup codes) stays in the browser and is never sent back. `clear` forgets
 * the last answer.
 */
export function useAdminAction<State, Input = FormData>(action: (input: Input) => Promise<State>) {
  const [state, dispatch, pending] = useActionState<State | IdleState, { input: Input } | null>(
    (_previous, next) => (next === null ? Promise.resolve(IDLE) : action(next.input)),
    IDLE,
  );
  return {
    state,
    pending,
    run: (input: Input) => startTransition(() => dispatch({ input })),
    clear: () => startTransition(() => dispatch(null)),
  };
}
