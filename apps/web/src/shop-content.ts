// What the shop says and shows on its home page. Looks (themes) change colours and shapes; this file
// holds the words and pictures, so a festival look never needs a code change here.

export interface Picture {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** True for a drawn or borrowed picture that is scenery until ARGIVA's own photos replace it. */
  sample: boolean;
  credit?: { text: string; href: string };
}

const anklet: Picture = { src: '/images/shop/anklet.webp', alt: 'A silver anklet, drawn as a sample', width: 720, height: 499, sample: true };
const ring: Picture = { src: '/images/shop/ring.webp', alt: 'A silver ring, drawn as a sample', width: 900, height: 870, sample: true };
const jhumka: Picture = { src: '/images/shop/jhumka.webp', alt: 'A pair of silver jhumkas, drawn as a sample', width: 900, height: 627, sample: true };
const pendant: Picture = { src: '/images/shop/pendant.webp', alt: 'A silver pendant, drawn as a sample', width: 696, height: 900, sample: true };
const kada: Picture = { src: '/images/shop/kada.webp', alt: 'A silver kada, drawn as a sample', width: 900, height: 834, sample: true };
const hoops: Picture = { src: '/images/shop/hoops.webp', alt: 'A pair of silver hoops, drawn as a sample', width: 900, height: 622, sample: true };

export const shopContent: {
  name: string;
  headline: string;
  leadCollection: string;
  priceShelvesRupees: readonly number[];
  suggestedSearches: readonly string[];
  /** The picture that opens each collection, by collection slug. */
  openings: Readonly<Record<string, Picture>>;
  wornPicture: Picture | null;
} = {
  name: 'ARGIVA',
  headline: 'Generations of Silver. A New Story to Wear.',
  leadCollection: 'anklets',
  priceShelvesRupees: [1000, 2000, 5000],
  suggestedSearches: ['anklets', 'rings', 'jhumkas', 'gifts'],
  openings: {
    anklets: anklet,
    rings: ring,
    earrings: jhumka,
    'chains-and-pendants': pendant,
    'bangles-and-bracelets': kada,
    'silver-gifting': hoops,
  },
  wornPicture: {
    src: '/images/shop/walk2.webp',
    alt: 'Silver anklets worn under a blue cotton saree',
    width: 1600,
    height: 1067,
    sample: true,
    credit: {
      text: 'Photo: Shoot stufz, Wikimedia Commons, CC BY-SA 4.0, cropped',
      href: 'https://commons.wikimedia.org/wiki/File:Traditional_Indian_silver_anklets_03.jpg', // allow-hardcoded: picture credit
    },
  },
};
