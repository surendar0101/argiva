import { getSearchSuggestions } from '../../lib/catalog';
import { thumbSrc } from '../../lib/shop-photos';
import type { SearchSuggestions } from '../../lib/search-suggestions';

/** Reads the published catalog only, and changes nothing. */
export const dynamic = 'force-dynamic';

const MIN_LENGTH = 2;
const MAX_LENGTH = 60;
const HEADERS = { 'cache-control': 'no-store' };

const answer = (body: SearchSuggestions, status = 200) => Response.json(body, { status, headers: HEADERS });

/**
 * The best few products and collections for what a shopper has typed so far, for the search panel.
 * Public and GET only. It names only what the panel shows (no ids, stock or staff data), and a
 * query too short or too long gets empty lists without asking the database.
 */
export async function GET(request: Request): Promise<Response> {
  const query = (new URL(request.url).searchParams.get('q') ?? '').trim();
  if (query.length < MIN_LENGTH || query.length > MAX_LENGTH) return answer({ products: [], collections: [] });
  try {
    const found = await getSearchSuggestions(query);
    return answer({
      products: found.products.map((product) => ({
        slug: product.slug,
        name: product.name,
        price: product.price,
        thumb: product.photo ? thumbSrc(product.photo) : null,
        sample: product.photo?.sample ?? false,
      })),
      collections: found.collections.map(({ slug, name }) => ({ slug, name })),
    });
  } catch {
    return new Response(JSON.stringify({ error: 'unavailable' }), { status: 500, headers: { ...HEADERS, 'content-type': 'application/json' } });
  }
}
