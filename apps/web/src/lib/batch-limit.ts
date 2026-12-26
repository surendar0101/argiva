/**
 * The most requests one decision on a batch may list. Each id is about 121 bytes of a server action's
 * body, which holds 1 MB at most.
 */
export const MAX_BATCH_LIST = 5_000;
