"use client";

import { useEffect, useRef, useState } from "react";
import {
  CloseOutlined,
  FacebookFilled,
  InstagramOutlined,
  ShareAltOutlined,
  WhatsAppOutlined,
} from "@ant-design/icons";
import { useApp } from "@/lib/app-context";
import { message } from "@/lib/antd-message";
import { TikTokIcon } from "@/components/social-links";

/**
 * Floating contact buttons. Links come from the company profile:
 * WhatsApp link (or company phone) and the social pages. When a link is
 * missing the icon still shows (so the design is visible) and clicking
 * explains that it is not configured.
 *
 * On phones the Facebook, TikTok and Instagram links live behind the halo
 * media button above WhatsApp. Tapping it slides the three icons out in a
 * horizontal row; tapping one opens the page and closes the row.
 */
export default function PublicContactDock() {
  const { company } = useApp();
  const [mediaOpen, setMediaOpen] = useState(false);
  const mediaRef = useRef<HTMLDivElement>(null);

  const phoneDigits = company?.phone?.replace(/[^\d]/g, "") ?? "";

  const whatsappUrl =
    company?.whatsappUrl?.trim() ||
    (phoneDigits ? `https://wa.me/${phoneDigits}` : "");
  const facebookUrl = company?.facebookUrl?.trim() || "";

  const socialLinks = [
    {
      key: "facebook",
      label: "Facebook",
      href: facebookUrl,
      icon: <FacebookFilled />,
    },
    {
      key: "tiktok",
      label: "TikTok",
      href: company?.tiktokUrl?.trim() || "",
      icon: <TikTokIcon />,
    },
    {
      key: "instagram",
      label: "Instagram",
      href: company?.instagramUrl?.trim() || "",
      icon: <InstagramOutlined />,
    },
  ];

  useEffect(() => {
    if (!mediaOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!mediaRef.current?.contains(event.target as Node)) {
        setMediaOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMediaOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mediaOpen]);

  return (
    <div
      className={`contact-dock${mediaOpen ? " contact-dock--media-open" : ""}`}
      aria-label="Contact us"
    >
      <div className="contact-media" ref={mediaRef}>
        <div
          className="contact-media-list"
          id="contact-media-links"
          aria-hidden={!mediaOpen}
        >
          {socialLinks.map((link, index) => (
            <a
              key={link.key}
              className={`contact-fab contact-fab--social contact-fab--${link.key}`}
              href={link.href || "#"}
              target={link.href ? "_blank" : undefined}
              rel={link.href ? "noopener noreferrer" : undefined}
              aria-label={`Visit our ${link.label} page`}
              title={
                link.href
                  ? `Visit our ${link.label} page`
                  : `Add the ${link.label} link in Company Profile`
              }
              tabIndex={mediaOpen ? 0 : -1}
              style={{
                transitionDelay: mediaOpen
                  ? `${index * 45}ms`
                  : `${(socialLinks.length - index) * 25}ms`,
              }}
              onClick={(event) => {
                if (!link.href) {
                  event.preventDefault();
                  message.info(`${link.label} contact is being set up.`);
                }
                setMediaOpen(false);
              }}
            >
              {link.icon}
            </a>
          ))}
        </div>
        <button
          type="button"
          className="contact-fab contact-fab--media"
          aria-label={
            mediaOpen ? "Close social media links" : "Open social media links"
          }
          title={mediaOpen ? "Close social media links" : "Social media"}
          aria-expanded={mediaOpen}
          aria-controls="contact-media-links"
          onClick={() => setMediaOpen((open) => !open)}
        >
          {mediaOpen ? <CloseOutlined /> : <ShareAltOutlined />}
        </button>
      </div>

      <a
        className="contact-fab contact-fab--whatsapp"
        href={whatsappUrl || "#"}
        target={whatsappUrl ? "_blank" : undefined}
        rel={whatsappUrl ? "noopener noreferrer" : undefined}
        aria-label="Chat with us on WhatsApp"
        title="Chat with us on WhatsApp"
        onClick={(event) => {
          if (!whatsappUrl) {
            event.preventDefault();
            message.info("WhatsApp contact is being set up.");
          }
        }}
      >
        <WhatsAppOutlined />
      </a>
      <a
        className="contact-fab contact-fab--facebook contact-fab--desktop-facebook"
        href={facebookUrl || "#"}
        target={facebookUrl ? "_blank" : undefined}
        rel={facebookUrl ? "noopener noreferrer" : undefined}
        aria-label="Visit our Facebook page"
        title="Visit our Facebook page"
        onClick={(event) => {
          if (!facebookUrl) {
            event.preventDefault();
            message.info("Facebook contact is being set up.");
          }
        }}
      >
        <FacebookFilled />
      </a>
    </div>
  );
}
