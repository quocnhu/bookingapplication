"use client";

import { useCallback, useEffect, useState } from "react";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import type { PublicAboutSlide } from "@/lib/server-tours";

export default function AboutSlideshow({
  slides,
}: {
  slides: PublicAboutSlide[];
}) {
  const [current, setCurrent] = useState(0);

  const go = useCallback(
    (index: number) => {
      if (slides.length === 0) return;
      setCurrent(((index % slides.length) + slides.length) % slides.length);
    },
    [slides.length],
  );

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setCurrent((index) => (index + 1) % slides.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  if (slides.length === 0) return null;

  return (
    <div className="about-show">
      <div className="about-slides">
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            className={`about-slide${index === current ? " is-active" : ""}`}
            aria-hidden={index !== current}
          >
            {slide.kind === "certificate" ? (
              <div className="about-certificate">
                <span className="about-certificate-kicker">Certificate</span>
                <h3>{slide.title || "Certificate"}</h3>
                <div className="about-certificate-seal">★</div>
                {slide.caption && <p>{slide.caption}</p>}
              </div>
            ) : slide.url ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.url}
                  alt={slide.title || slide.caption || "Travel photo"}
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                />
                {(slide.title || slide.caption) && (
                  <div className="about-slide-caption">
                    {slide.title && <strong>{slide.title}</strong>}
                    {slide.caption && <span>{slide.caption}</span>}
                  </div>
                )}
              </>
            ) : null}
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <>
          <button
            type="button"
            className="about-slide-nav about-slide-nav--prev"
            aria-label="Previous picture"
            onClick={() => go(current - 1)}
          >
            <LeftOutlined />
          </button>
          <button
            type="button"
            className="about-slide-nav about-slide-nav--next"
            aria-label="Next picture"
            onClick={() => go(current + 1)}
          >
            <RightOutlined />
          </button>
        </>
      )}

      <div className="about-dots">
        {slides.map((slide, index) => (
          <button
            type="button"
            key={slide.id}
            className={index === current ? "is-active" : undefined}
            aria-label={`Go to slide ${index + 1}`}
            onClick={() => go(index)}
          />
        ))}
      </div>
    </div>
  );
}
