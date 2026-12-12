"use client";

import "@/styles/common/gallery/masonry-gallery.css";
import Image from "next/image";
import { useCallback, useEffect, useId, useState } from "react";
import { useIsClient } from "@/lib/use-is-client";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

type Props = {
  images: string[];
  title: string;
  videoUrl?: string;
};

function uniqueImages(images: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const src of images) {
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push(src);
  }
  return out;
}

function resolveVideoEmbed(url: string): { kind: "youtube" | "file"; src: string } | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const yt =
    trimmed.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
    ) ?? trimmed.match(/^[A-Za-z0-9_-]{11}$/);
  if (yt) {
    const id = yt[1] ?? yt[0];
    return { kind: "youtube", src: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0` };
  }

  if (/\.(mp4|webm|ogg)(\?|$)/i.test(trimmed) || trimmed.startsWith("/")) {
    return { kind: "file", src: trimmed };
  }

  return { kind: "file", src: trimmed };
}

function GalleryActions({
  showViewAll,
  showPlay,
  onViewAll,
  onPlay,
}: {
  showViewAll: boolean;
  showPlay: boolean;
  onViewAll: () => void;
  onPlay: () => void;
}) {
  if (!showViewAll && !showPlay) return null;
  return (
    <div className="tour-gallery-actions">
      {showPlay ? (
        <button type="button" className="tour-gallery-play" onClick={onPlay}>
          <MaterialIcon name="play_arrow" className="!text-[20px]" />
          Play
        </button>
      ) : null}
      {showViewAll ? (
        <button type="button" className="tour-gallery-viewall" onClick={onViewAll}>
          <MaterialIcon name="photo_library" className="!text-[18px]" />
          View all photos
        </button>
      ) : null}
    </div>
  );
}

export function TourMasonryGallery({ images, title, videoUrl }: Props) {
  const all = uniqueImages(images);
  const preview = all.slice(0, 5);
  const countClass =
    preview.length >= 5
      ? "is-5"
      : preview.length === 4
        ? "is-4"
        : preview.length === 3
          ? "is-3"
          : preview.length === 2
            ? "is-2"
            : "is-1";

  const [open, setOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const portalReady = useIsClient();
  const titleId = useId();
  const videoTitleId = useId();
  const video = videoUrl ? resolveVideoEmbed(videoUrl) : null;
  const hasVideo = Boolean(video);
  const total = all.length;

  const openAt = useCallback((i: number) => {
    setIndex(i);
    setVideoOpen(false);
    setOpen(true);
  }, [setIndex, setVideoOpen, setOpen]);

  const close = useCallback(() => setOpen(false), [setOpen]);
  const closeVideo = useCallback(() => setVideoOpen(false), [setVideoOpen]);
  const openVideo = useCallback(() => {
    setOpen(false);
    setVideoOpen(true);
  }, [setOpen, setVideoOpen]);

  const prev = useCallback(() => {
    setIndex((i) => (i - 1 + total) % total);
  }, [total]);

  const next = useCallback(() => {
    setIndex((i) => (i + 1) % total);
  }, [total]);

  useEffect(() => {
    if (!open && !videoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (videoOpen) closeVideo();
        else close();
      }
      if (open) {
        if (e.key === "ArrowLeft") prev();
        if (e.key === "ArrowRight") next();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, videoOpen, close, closeVideo, prev, next]);

  if (all.length === 0) return null;

  return (
    <>
      <div className={`tour-gallery ${countClass}`}>
        <div className="tour-gallery-masonry" role="list">
          {preview.map((src, i) => {
            const isLastPreview = i === preview.length - 1;
            const showActions = isLastPreview && (all.length > 1 || hasVideo);
            return (
              <div
                key={`${src}-${i}`}
                className={`tour-gallery-item tour-gallery-item--${i}`}
                role="listitem"
              >
                <button
                  type="button"
                  className="tour-gallery-hit"
                  onClick={() => openAt(i)}
                  aria-label={`View photo ${i + 1} of ${all.length}`}
                >
                  <Image
                    src={src}
                    alt={`${title} photo ${i + 1}`}
                    fill
                    priority={i === 0}
                    sizes={
                      i === 0
                        ? "(max-width:767px) 100vw, 50vw"
                        : "(max-width:767px) 50vw, 25vw"
                    }
                    className="object-cover"
                  />
                </button>
                {showActions ? (
                  <GalleryActions
                    showViewAll={all.length > 1}
                    showPlay={hasVideo}
                    onViewAll={() => openAt(0)}
                    onPlay={openVideo}
                  />
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="tour-gallery-mobile">
          <div className="tour-gallery-mobile-hero">
            <button
              type="button"
              className="tour-gallery-hit"
              onClick={() => openAt(0)}
              aria-label={`View photo 1 of ${all.length}`}
            >
              <Image
                src={all[0]}
                alt={`${title} photo 1`}
                fill
                priority
                sizes="100vw"
                className="object-cover"
              />
            </button>
            <GalleryActions
              showViewAll={all.length > 1}
              showPlay={hasVideo}
              onViewAll={() => openAt(0)}
              onPlay={openVideo}
            />
          </div>
          {all.length > 1 ? (
            <div className="tour-gallery-mobile-strip" role="list">
              {all.slice(1, 5).map((src, i) => (
                <div key={`${src}-m-${i}`} className="tour-gallery-mobile-thumb" role="listitem">
                  <button
                    type="button"
                    className="tour-gallery-hit"
                    onClick={() => openAt(i + 1)}
                    aria-label={`View photo ${i + 2} of ${all.length}`}
                  >
                    <Image src={src} alt="" fill sizes="120px" className="object-cover" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {portalReady && open
        ? createPortal(
            <div className="tour-gallery-lightbox" role="dialog" aria-modal="true" aria-labelledby={titleId}>
              <button
                type="button"
                className="tour-gallery-lightbox-backdrop"
                onClick={close}
                aria-label="Close gallery"
              />
              <div className="tour-gallery-lightbox-chrome">
                <p id={titleId} className="tour-gallery-lightbox-title">
                  {title}
                  <span>
                    {index + 1} / {all.length}
                  </span>
                </p>
                <button type="button" className="tour-gallery-lightbox-close" onClick={close} aria-label="Close gallery">
                  <MaterialIcon name="close" />
                </button>
              </div>
              <div className="tour-gallery-lightbox-stage">
                {all.length > 1 ? (
                  <button type="button" className="tour-gallery-lightbox-nav prev" onClick={prev} aria-label="Previous photo">
                    <MaterialIcon name="chevron_left" />
                  </button>
                ) : null}
                <div className="tour-gallery-lightbox-frame">
                  <Image
                    key={all[index]}
                    src={all[index]}
                    alt={`${title} photo ${index + 1}`}
                    fill
                    sizes="100vw"
                    className="object-contain"
                    priority
                  />
                </div>
                {all.length > 1 ? (
                  <button type="button" className="tour-gallery-lightbox-nav next" onClick={next} aria-label="Next photo">
                    <MaterialIcon name="chevron_right" />
                  </button>
                ) : null}
              </div>
              {all.length > 1 ? (
                <div className="tour-gallery-lightbox-thumbs">
                  {all.map((src, i) => (
                    <button
                      key={`${src}-lb-${i}`}
                      type="button"
                      className={`tour-gallery-lightbox-thumb${i === index ? " is-active" : ""}`}
                      onClick={() => setIndex(i)}
                      aria-label={`Go to photo ${i + 1}`}
                      aria-current={i === index ? "true" : undefined}
                    >
                      <Image src={src} alt="" fill sizes="72px" className="object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}

      {portalReady && videoOpen && video
        ? createPortal(
            <div
              className="tour-gallery-lightbox tour-gallery-video"
              role="dialog"
              aria-modal="true"
              aria-labelledby={videoTitleId}
            >
              <button
                type="button"
                className="tour-gallery-lightbox-backdrop"
                onClick={closeVideo}
                aria-label="Close video"
              />
              <div className="tour-gallery-lightbox-chrome">
                <p id={videoTitleId} className="tour-gallery-lightbox-title">
                  {title}
                  <span>Video</span>
                </p>
                <button type="button" className="tour-gallery-lightbox-close" onClick={closeVideo} aria-label="Close video">
                  <MaterialIcon name="close" />
                </button>
              </div>
              <div className="tour-gallery-lightbox-stage">
                <div className="tour-gallery-video-frame">
                  {video.kind === "youtube" ? (
                    <iframe
                      src={video.src}
                      title={`${title} video`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video src={video.src} controls autoPlay playsInline />
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
