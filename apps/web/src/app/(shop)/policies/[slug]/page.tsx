import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import type { PolicyContentBlock } from '@argiva/db';
import { PolicyLayout } from '../../../../components/policy/policy-layout';
import { DETAILS_COMING_SOON } from '../../../../lib/placeholders';
import { getPolicyBySlug } from '../../../../lib/policies';
import { buildPageMetadata } from '../../../../lib/seo';

/** The page and its metadata both ask for the policy: the database is read once per request. */
const readPolicy = cache(getPolicyBySlug);

interface PolicyPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PolicyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const policy = await readPolicy(slug);
  if (!policy) return { robots: { index: false, follow: false } };
  // The policy's own opening words describe it; a policy not yet written is described by its title.
  const opening = policy.content.find((block) => block.type === 'paragraph')?.text;
  const description = !opening || opening === DETAILS_COMING_SOON ? policy.title : opening;
  return buildPageMetadata({ title: policy.title, description, path: `/policies/${encodeURIComponent(slug)}` });
}

function renderBlock(block: PolicyContentBlock, index: number) {
  switch (block.type) {
    case 'heading':
      return <h2 key={`heading-${index}`}>{block.text}</h2>;
    case 'paragraph':
      return <p key={`paragraph-${index}`}>{block.text}</p>;
    case 'list': {
      const List = block.ordered ? 'ol' : 'ul';
      return (
        <List key={`list-${index}`}>
          {block.items.map((item, itemIndex) => (
            <li key={`${index}-${itemIndex}`}>{item}</li>
          ))}
        </List>
      );
    }
  }
}

export default async function PolicyPage({ params }: PolicyPageProps) {
  const { slug } = await params;
  const policy = await readPolicy(slug);

  if (!policy) {
    notFound();
  }

  return (
    <PolicyLayout title={policy.title} status={policy.status}>
      {policy.content.map(renderBlock)}
    </PolicyLayout>
  );
}
