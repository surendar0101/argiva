/**
 * Tells the sign-in page, once, that Sign out was tapped on a page whose script had not loaded, so
 * that it removes what the device still holds. A cookie and not the address: a link, an old tab or
 * history must not remove anything.
 */
export const SIGNED_OUT_COOKIE = 'argiva.admin.signed-out';
