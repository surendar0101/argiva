/**
 * What a field save sends and is answered. A copy of the shape of `saveProductField`
 * (server/admin/product-fields.ts), kept here while that changes: swap these for the server's types,
 * imported as types only, so that no server code reaches the browser. Field names are plain strings
 * here, so that a combined field such as 'silver', saved as one object, needs nothing new.
 */

export interface SaveRequest {
  productId: string;
  field: string;
  /** The value the person started from. */
  base: unknown;
  value: unknown;
  token: string;
  seenVersion: number;
}

export interface Elsewhere {
  what: 'sizes' | 'photos' | 'pieces' | 'charges' | 'setup' | 'state';
  by: string | null;
  at: string;
}

export interface OtherChange {
  field: string;
  by: string | null;
  at: string;
}

export interface Moved {
  state: 'archived' | 'published' | 'draft';
  by: string | null;
  at: string | null;
}

export type SaveAnswer =
  | {
      status: 'saved';
      version: number;
      savedAt: string;
      /** The saved field as the server keeps it, and every other field this save changed. */
      stored: Partial<Record<string, unknown>>;
      others: OtherChange[];
      elsewhere: Elsewhere[];
    }
  /** `mine`: what is stored is the person's own earlier save, so nothing clashes. */
  | { status: 'conflict'; theirs: unknown; mine: boolean; by: string | null; at: string | null }
  | ({ status: 'moved' } & Moved)
  | { status: 'refused'; message: string }
  | { status: 'signed_out' }
  | { status: 'unavailable' };
