import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { expectNoAxeViolations } from '../../test/axe';
import { ProductCard, type ProductCardProps } from './ProductCard';

const props: ProductCardProps = {
  href: '/products/ghungroo-payal',
  name: 'Ghungroo Payal',
  image: { src: '/p.svg', alt: 'Pair of silver anklets with small bells', width: 800, height: 1000 },
  pricePaise: 245000,
  weightGrams: 24.5,
  finish: 'Oxidised',
  purity: { label: '92.5% sterling silver', tone: 'sterling' },
};

test('shows the four facts: purity, weight, finish, price', () => {
  render(<ProductCard {...props} />);
  expect(screen.getByText('92.5% sterling silver')).toBeInTheDocument();
  expect(screen.getByText('24.5 g · Oxidised')).toBeInTheDocument();
  expect(screen.getByText('₹2,450')).toBeInTheDocument();
});

test('one link, named by the product', () => {
  render(<ProductCard {...props} />);
  const links = screen.getAllByRole('link');
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAccessibleName('Ghungroo Payal');
  expect(links[0]).toHaveAttribute('href', '/products/ghungroo-payal');
});

test('image keeps its intrinsic size and lazy-loads', () => {
  render(<ProductCard {...props} />);
  const img = screen.getByRole('img', { name: 'Pair of silver anklets with small bells' });
  expect(img).toHaveAttribute('width', '800');
  expect(img).toHaveAttribute('loading', 'lazy');
});

test('shows an accessible placeholder when product photography is unavailable', () => {
  const productWithoutImage: ProductCardProps = { ...props };
  delete productWithoutImage.image;
  render(<ProductCard {...productWithoutImage} />);

  expect(screen.getByRole('img', { name: 'Ghungroo Payal photograph coming soon' })).toBeInTheDocument();
});

test('shows the word Sample on a sample photo, and only then', () => {
  const { rerender } = render(<ProductCard {...props} sample />);
  expect(screen.getByText('Sample')).toBeInTheDocument();
  rerender(<ProductCard {...props} />);
  expect(screen.queryByText('Sample')).not.toBeInTheDocument();
});

test('is accessible', async () => {
  const { container } = render(<ProductCard {...props} />);
  await expectNoAxeViolations(container);
});

test('says the price is unavailable instead of showing an amount', async () => {
  const { container } = render(<ProductCard {...props} pricePaise={null} />);
  expect(screen.getByText('Price unavailable')).toBeInTheDocument();
  expect(container.textContent).not.toContain('₹');
  await expectNoAxeViolations(container);
});

test('leaves out the weight when it is not shown', () => {
  const withoutWeight: ProductCardProps = { ...props };
  delete withoutWeight.weightGrams;
  render(<ProductCard {...withoutWeight} />);
  expect(screen.getByText('Oxidised')).toBeInTheDocument();
  expect(screen.queryByText(/ g/)).not.toBeInTheDocument();
});

test('says "From" before a price that differs between sizes', async () => {
  const { container } = render(<ProductCard {...props} pricePaise={129000} from />);
  expect(container).toHaveTextContent('From ₹1,290');
  await expectNoAxeViolations(container);
});

test('strikes through the normal price, with the word "Was" for screen readers', async () => {
  const { container } = render(<ProductCard {...props} pricePaise={199000} wasPaise={245000} />);
  const was = container.querySelector('s');
  expect(was).toHaveTextContent('Was ₹2,450');
  expect(screen.getByText('Was')).toBeInTheDocument();
  expect(container).toHaveTextContent('₹1,990');
  await expectNoAxeViolations(container);
});

test('shows no old price when there is no price', () => {
  const { container } = render(<ProductCard {...props} pricePaise={null} wasPaise={245000} />);
  expect(container.querySelector('s')).toBeNull();
});

test('passes on other sizes of the picture', () => {
  render(
    <ProductCard
      {...props}
      image={{ ...props.image!, srcSet: '/p/400.webp 400w, /p/1200.webp 1200w', sizes: '50vw' }}
    />,
  );
  const img = screen.getByRole('img', { name: 'Pair of silver anklets with small bells' });
  expect(img).toHaveAttribute('srcset', '/p/400.webp 400w, /p/1200.webp 1200w');
  expect(img).toHaveAttribute('sizes', '50vw');
});

test('writes the silver label and weight as one line of text, with no badge, when asked', () => {
  const { container } = render(<ProductCard {...props} labelAsText />);
  expect(screen.getByText('92.5% sterling silver, 24.5 g')).toBeInTheDocument();
  expect(container.querySelector('[data-tone]')).toBeNull();
});

test('uses the link it is given, and keeps the action outside it', () => {
  const Custom = ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className} data-custom="yes">{children}</a>
  );
  render(<ProductCard {...props} link={Custom} action={<button type="button">Add</button>} />);
  const link = screen.getByRole('link', { name: 'Ghungroo Payal' });
  expect(link).toHaveAttribute('data-custom', 'yes');
  expect(link).not.toContainElement(screen.getByRole('button', { name: 'Add' }));
});

test('says "Sold out" in place of the price', () => {
  render(<ProductCard {...props} soldOut />);
  expect(screen.getByText('Sold out')).toBeInTheDocument();
  expect(screen.queryByText('₹2,450')).not.toBeInTheDocument();
});

test('lays a second photo over the first without a second image tag', () => {
  const { container } = render(<ProductCard {...props} hoverImage={{ src: '/worn.webp', alt: '', width: 10, height: 10 }} />);
  expect(container.querySelectorAll('img')).toHaveLength(1);
  expect(container.querySelector('[aria-hidden="true"]')).toHaveStyle({ '--card-hover-image': 'url("/worn.webp")' });
});

test('keeps room for an action it does not have, so names line up across a row', () => {
  const { container, rerender } = render(<ProductCard {...props} />);
  expect(container.querySelector('article')).not.toHaveAttribute('data-room');
  rerender(<ProductCard {...props} keepActionRoom />);
  expect(container.querySelector('article')).toHaveAttribute('data-room');
  const css = readFileSync(join(__dirname, 'ProductCard.module.css'), 'utf8');
  expect(css).toMatch(/\.card\[data-room\]\s+\.name/);
});

test('loads the picture at once when it is on the first screen', () => {
  render(<ProductCard {...props} eager />);
  const img = screen.getByRole('img', { name: 'Pair of silver anklets with small bells' });
  expect(img).toHaveAttribute('loading', 'eager');
  expect(img).toHaveAttribute('fetchpriority', 'high');
});

test('the name takes the heading level the page needs, h3 unless told', () => {
  const { rerender } = render(<ProductCard {...props} />);
  expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  rerender(<ProductCard {...props} titleAs="h2" />);
  expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
});
