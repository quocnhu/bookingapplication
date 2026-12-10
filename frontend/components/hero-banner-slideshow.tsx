"use client";

import { useEffect, useState } from "react";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";

export type HeroBanner = {
  id: string;
  imageUrl: string;
  title?: string | null;
};

/**
 * The homepage hero slideshow. Pictures are uploaded from the admin dashboard
 * and slide to the left automatically every 3 seconds. The last picture loops
 * back to the first without a visible rewind (clone slides at both ends).
 */
export default function HeroBannerSlideshow({
  banners,
}: {
  banners: HeroBanner[];
}) {
  const count = banners.length;
  const loop = count > 1;

  // Position includes a clone before the first and after the last slide.
  const [position, setPosition] = useState(1);
  const [instant, setInstant] = useState(false);

  useEffect(() => {
    if (!loop) return;
    const timer = window.setInterval(() => {
      setPosition((current) => current + 1);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [loop]);

  // When a clone is reached, jump silently back to the matching real slide.
  useEffect(() => {
    if (!loop) return;
    if (position !== count + 1 && position !== 0) return;
    const timer = window.setTimeout(() => {
      setInstant(true);
      setPosition(position === 0 ? count : 1);
    }, 760);
    return () => window.clearTimeout(timer);
  }, [position, count, loop]);

  useEffect(() => {
    if (!instant) return;
    const frame = window.requestAnimationFrame(() => setInstant(false));
    return () => window.cancelAnimationFrame(frame);
  }, [instant]);

  // Warm the browser cache for the next picture so weak connections do not
  // show a blank slide when the carousel advances.
  useEffect(() => {
    if (count <= 1) return;
    const current =
      position === 0
        ? count - 1
        : position === count + 1
          ? 0
          : position - 1;
    const next = banners[(current + 1) % count];
    if (!next?.imageUrl) return;
    const image = new window.Image();
    image.decoding = "async";
    image.src = next.imageUrl;
  }, [position, count, banners]);

  if (count === 0) return null;

  const slides = loop
    ? [banners[count - 1], ...banners, banners[0]]
    : banners;
  const shift = loop ? position : 0;
  const active = loop
    ? position === 0
      ? count - 1
      : position === count + 1
        ? 0
        : position - 1
    : 0;

  const go = (direction: -1 | 1) => {
    if (!loop) return;
    setPosition((current) =>
      Math.max(0, Math.min(count + 1, current + direction)),
    );
  };

  return (
    <section className="hero-banner" aria-label="Company photo slideshow">
      <div
        className="hero-track"
        style={{
          transform: `translateX(-${shift * 100}%)`,
          transition: instant ? "none" : undefined,
        }}
      >
        {slides.map((banner, i) => (
          <div
            key={`${banner.id}-${i}`}
            className="hero-slide"
            aria-hidden={loop ? i !== position : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={banner.imageUrl}
              alt={banner.title?.trim() || "Company photo"}
              loading={i <= 2 ? "eager" : "lazy"}
              fetchPriority={i === 1 ? "high" : "auto"}
              decoding="async"
            />
          </div>
        ))}
      </div>

      <div className="hero-banner-shade" aria-hidden />

      {loop && (
        <>
          <button
            type="button"
            className="hero-nav hero-nav--prev"
            aria-label="Previous picture"
            onClick={() => go(-1)}
          >
            <LeftOutlined />
          </button>
          <button
            type="button"
            className="hero-nav hero-nav--next"
            aria-label="Next picture"
            onClick={() => go(1)}
          >
            <RightOutlined />
          </button>
          <div className="hero-dots" aria-label="Choose a picture">
            {banners.map((banner, i) => (
              <button
                key={banner.id}
                type="button"
                aria-label={`Show picture ${i + 1}`}
                aria-current={i === active || undefined}
                className={`hero-dot${i === active ? " is-active" : ""}`}
                onClick={() => setPosition(i + 1)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
