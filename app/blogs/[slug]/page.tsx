import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PostSketch } from "@/components/blogs/PostSketch";
import { PostText } from "@/components/blogs/PostText";
import { ScrambleText } from "@/components/common/ScrambleText";
import { numbered, POSTS } from "@/lib/blogs/content";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return POSTS.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = POSTS.find(({ id }) => id === slug);
  if (!post) return {};
  const { title, excerpt: description } = post;
  const url = `/blogs/${slug}`;
  const images = "/opengraph-image.png";
  return {
    title: `${title} | Jo's Portfolio`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: "Jo's Portfolio",
      url,
      title,
      description,
      images,
      authors: "Malvin Jonathan",
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const index = POSTS.findIndex(({ id }) => id === slug);
  if (index < 0) notFound();
  const post = POSTS[index];
  const next = POSTS[(index + 1) % POSTS.length];

  return (
    <main className="post">
      <div className="post__head">
        <Link className="post__back" href={`/#notebook-${post.id}`}>
          BACK TO THE NOTEBOOK
        </Link>
        <span>{`${numbered(index)} / ${numbered(POSTS.length - 1)}`}</span>
      </div>
      <article className="post__sheet">
        <div className="post__text">
          <p className="bpage__meta">{`${post.date} / ${post.category}`}</p>
          <h1 className="post__title">{post.title}</h1>
          <p className="post__excerpt">{post.excerpt}</p>
          <PostText content={post.content} className="bpage__body" />
        </div>
        <PostSketch key={post.id} post={post} />
        <Link className="post__next" href={`/blogs/${next.id}`}>
          <span className="bpage__meta">NEXT POST</span>
          <span className="post__next-title">
            <ScrambleText text={next.title} />
          </span>
        </Link>
      </article>
    </main>
  );
}
