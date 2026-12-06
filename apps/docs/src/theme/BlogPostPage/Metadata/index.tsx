import React, { type ReactNode } from "react";
import { PageMetadata } from "@docusaurus/theme-common";
import { useBlogPost } from "@docusaurus/plugin-content-blog/client";

type LinkPreview = { description: string; image: string; imageAlt: string };

function releasePreview(frontMatter: Record<string, unknown>, title: string): Partial<LinkPreview> {
  const { release, slug, summary } = frontMatter;
  if (typeof release !== "string" || typeof slug !== "string") {
    return {};
  }
  return {
    image: `/img/social/${slug}.jpg`,
    imageAlt: `LibrePhotos ${title}`,
    description: typeof summary === "string" ? summary : undefined,
  };
}

export default function BlogPostPageMetadata(): ReactNode {
  const { assets, metadata } = useBlogPost();
  const { title, description, date, tags, authors, frontMatter } = metadata;
  const release = releasePreview(frontMatter, title);
  const image = assets.image ?? frontMatter.image ?? release.image;
  const authorUrls = authors.map((author) => author.url).filter(Boolean);
  return (
    <PageMetadata
      title={frontMatter.title_meta ?? title}
      description={frontMatter.description ?? release.description ?? description}
      keywords={frontMatter.keywords}
      image={image}
    >
      <meta property="og:type" content="article" />
      {release.imageAlt && image === release.image && <meta property="og:image:alt" content={release.imageAlt} />}
      {release.imageAlt && image === release.image && <meta name="twitter:image:alt" content={release.imageAlt} />}
      <meta property="article:published_time" content={date} />
      {authorUrls.length > 0 && <meta property="article:author" content={authorUrls.join(",")} />}
      {tags.length > 0 && <meta property="article:tag" content={tags.map((tag) => tag.label).join(",")} />}
    </PageMetadata>
  );
}
