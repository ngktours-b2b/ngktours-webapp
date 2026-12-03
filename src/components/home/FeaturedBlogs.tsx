import Image from "next/image";
import Link from "next/link";
import { featuredBlogs } from "@/data/mock/featuredBlogs";

export function FeaturedBlogs() {
  const [featured, ...rest] = featuredBlogs;

  return (
    <section className="fs is-tint">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M4 4h16v2H4V4zm0 4h10v2H4V8zm0 4h16v2H4v-2zm0 4h10v2H4v-2z" />
              </svg>
            </span>
            <span>Travel Blog</span>
          </h2>
          <Link className="fs-more" href="/blog">
            View all
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </Link>
        </div>

        <div className="fp">
          <Link href={`/blog/${featured.id}`} className="fp-main">
            <Image src={featured.image} alt={featured.title} fill sizes="(max-width:1024px) 100vw, 50vw" />
            <span className="fp-chip">{featured.category}</span>
            <h3 className="fp-title">{featured.title}</h3>
            <p className="fp-text">{featured.excerpt}</p>
            <div className="fp-meta">
              <b>{featured.readMinutes} min read</b>
              <i />
              <span>{featured.date}</span>
            </div>
          </Link>

          <div className="fp-list">
            <div className="fp-list-head">Latest stories</div>
            {rest.map((post, i) => (
              <Link
                key={post.id}
                href={`/blog/${post.id}`}
                className="fp-row"
                style={{ ["--n" as string]: i + 1 }}
              >
                <div className="fp-thumb">
                  <Image src={post.image} alt="" fill sizes="96px" />
                </div>
                <div className="fp-row-body">
                  <span className="fp-chip">{post.category}</span>
                  <h3 className="fp-title">{post.title}</h3>
                  <div className="fp-meta">
                    <b>{post.readMinutes} min read</b>
                    <i />
                    <span>{post.date}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
