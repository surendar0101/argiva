import { DARK_DEVICE, MODE_KEY } from './mode';

/**
 * Sets the mode on the wrapper while the browser is still reading the page, so nothing is painted in
 * the wrong one. It says what readModeChoice and resolveMode say (mode.test.tsx holds them together).
 * The site's Content-Security-Policy does not restrict scripts, so it needs no nonce.
 */
export const MODE_SCRIPT = `(function(){var c;try{c=localStorage.getItem(${JSON.stringify(MODE_KEY)})}catch(e){}var d=c==="dark"||(c!=="light"&&matchMedia(${JSON.stringify(DARK_DEVICE)}).matches);document.currentScript.parentElement.setAttribute("data-admin-mode",d?"dark":"light")})()`;

/**
 * Only the server's copy runs. In the browser it is text, which React does not warn about (see the
 * Next guide "preventing-flash-before-hydration").
 */
export function ModeScript() {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }}
    />
  );
}
