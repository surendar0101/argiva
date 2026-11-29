/** A full page load, so nothing from before signing in stays in the browser's memory. */
export const goTo = (address: string): void => window.location.assign(address);

/** Reads the screen again from the server. What was typed is cleared. */
export const reloadPage = (): void => window.location.reload();
