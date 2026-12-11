"use client";

import { FacebookFilled, WhatsAppOutlined } from "@ant-design/icons";
import { useApp } from "@/lib/app-context";
import { message } from "@/lib/antd-message";

/**
 * Floating contact buttons. Links come from NEXT_PUBLIC_WHATSAPP_URL and
 * NEXT_PUBLIC_FACEBOOK_URL. When a link is missing the icon still shows
 * (so the design is visible) and clicking explains that it is not configured.
 * WhatsApp falls back to the company phone number from the company profile.
 */
export default function PublicContactDock() {
  const { company } = useApp();
  const phoneDigits = company?.phone?.replace(/[^\d]/g, "") ?? "";

  const whatsappUrl =
    process.env.NEXT_PUBLIC_WHATSAPP_URL?.trim() ||
    (phoneDigits ? `https://wa.me/${phoneDigits}` : "");
  const facebookUrl =
    process.env.NEXT_PUBLIC_FACEBOOK_URL?.trim() ||
    company?.facebookUrl?.trim() ||
    "";

  return (
    <div className="contact-dock" aria-label="Contact us">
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
        className="contact-fab contact-fab--facebook"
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
