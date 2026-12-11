import { whatsappLink } from '@argiva/domain';
import { useId } from 'react';
import styles from './ask-on-whatsapp.module.css';

/**
 * "Ask on WhatsApp": a plain link that works without JavaScript. Renders nothing when there is no
 * number (the setting is off) or it is not 11 to 15 digits, so no empty gap is left behind.
 */
export function AskOnWhatsapp({
  number,
  message,
  className,
}: {
  number: string | null | undefined;
  message: string;
  className?: string | undefined;
}) {
  const noteId = useId();
  // A stray value in the database must not change the address: only 11 to 15 digits make a link.
  if (!number || !/^[0-9]{11,15}$/.test(number)) return null;
  return (
    <>
      <a
        aria-describedby={noteId}
        className={className ? `${styles.link} ${className}` : styles.link}
        href={whatsappLink(number, message)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Ask on WhatsApp
      </a>
      <span id={noteId} className="argiva-visually-hidden">
        Opens in a new tab
      </span>
    </>
  );
}

/** The first message when the question is not about one product. */
export const GENERAL_QUESTION = 'Hi ARGIVA, I have a question.';

/** The first message from a product page. `code` is the product code. */
export const productQuestion = (name: string, code: string) => `Hi ARGIVA, I have a question about ${name} (${code}).`;
