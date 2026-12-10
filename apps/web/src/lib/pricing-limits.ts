/**
 * The limits on what can be saved for pricing, shared by the services (which enforce them) and the
 * forms (which say which box is wrong). The database columns are 32-bit whole numbers.
 */
export const MAX_NAME_LENGTH = 80;
export const MAX_LINE_NAME_LENGTH = 60;
export const MAX_LINES = 20;
/** The rule is the domain's, so price changes can check it too. */
export { MAX_AMOUNT_PAISE } from '@argiva/domain';
/** 1000%. */
export const MAX_PERCENT_BASIS_POINTS = 100_000;
/** 40%, the highest GST rate in India. */
export const MAX_GST_BASIS_POINTS = 4_000;
export const MAX_GST_NUMBER_LENGTH = 20;
export const MAX_NOTE_LENGTH = 500;
export const MAX_SIZE_LABEL_LENGTH = 30;
export const MAX_SIZE_VALUES = 100;
export const MAX_PRODUCT_CODE_LENGTH = 30;
export const MAX_PRODUCT_TEXT_LENGTH = 4_000;
/** The heaviest a size or piece may be; the rule is the domain's. */
export { MAX_WEIGHT_CENTIGRAMS } from '@argiva/domain';
export const MAX_QUANTITY = 100_000;
export const MAX_PIECES_AT_ONCE = 100;
export const MAX_LOW_STOCK_LIMIT = 100_000;
/** Used when neither the product nor the stock settings give a limit. */
export const DEFAULT_LOW_STOCK_LIMIT = 1;
/** A made-up rate, used only to check that charges can be worked out. */
export const SAMPLE_RATE_PAISE_PER_GRAM = 10_000;

/** No control characters (the database refuses some) and no halves of characters. */
export const PLAIN_TEXT = /^[^\p{Cc}\p{Cs}]*$/u;
export const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;
