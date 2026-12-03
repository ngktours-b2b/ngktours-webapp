import Image from "next/image";
import Link from "next/link";
import { smartReads } from "@/data/mock/smartReads";

/** Dump: "Smart Reads Before You Go" — blogsFeatured 2×2 fc-post grid */
export function SmartReads() {
  return (
    <section className="fs">
      <div className="container">
        <div className="fs-head">
          <h2 className="fs-title">
            <span className="fs-title-icon" aria-hidden>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
                <path d="M4 20.5V5.5M20 18v3H6.5M8 7h8M8 11h8" />
              </svg>
            </span>
            <span>Smart Reads Before You Go</span>
          </h2>
          <Link className="fs-more" href="/blog">
            <span>View All</span>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
        </div>

        <div className="fs-grid-2">
          {smartReads.map((post, n) => (
            <Link
              key={post.id}
              href={`/blog/${post.id}`}
              className="fc fc-post"
              style={{ ["--n" as string]: n }}
            >
              <div className="fc-post-photo">
                <Image src={post.image} alt="" fill sizes="(max-width:767px) 100vw, 25vw" />
                <span className="fc-chip">{post.category}</span>
              </div>
              <div className="fc-post-body">
                <div className="fc-post-kicker">
                  <span>{post.date}</span>
                  <i />
                  <span>
                    {post.readMinutes} min read
                  </span>
                </div>
                <h3 className="fc-title">{post.title}</h3>
                <p className="fc-post-text">{post.excerpt}</p>
                <span className="fc-post-more">
                  Read More
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
