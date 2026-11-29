/**
 * The limits on what can be saved for pricing, shared by the services (which enforce them) and the
 * forms (which say which box is wrong). The database columns are 32-bit whole numbers.
 */
export const MAX_NAME_LENGTH = 80;
export const MAX_LINE_NAME_LENGTH = 60;
export const MAX_LINES = 20;
export const MAX_AMOUNT_PAISE = 2_147_483_647;
/** 1000%. */
export const MAX_PERCENT_BASIS_POINTS = 100_000;
/** 40%, the highest GST rate in India. */
export const MAX_GST_BASIS_POINTS = 4_000;
export const MAX_GST_NUMBER_LENGTH = 20;
export const MAX_NOTE_LENGTH = 500;

/** No control characters (the database refuses some) and no halves of characters. */
export const PLAIN_TEXT = /^[^\p{Cc}\p{Cs}]*$/u;
export const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;
