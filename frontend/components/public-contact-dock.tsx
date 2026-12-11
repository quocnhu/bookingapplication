"use client";

import { FacebookFilled, WhatsAppOutlined } from "@ant-design/icons";
import { useApp } from "@/lib/app-context";
import { message } from "@/lib/antd-message";

/**
 * Floating contact buttons. Links come from the company profile:
 * WhatsApp link (or company phone) and the Facebook page. When a link is
 * missing the icon still shows (so the design is visible) and clicking
 * explains that it is not configured.
 */
export default function PublicContactDock() {
  const { company } = useApp();
  const phoneDigits = company?.phone?.replace(/[^\d]/g, "") ?? "";

  const whatsappUrl =
    company?.whatsappUrl?.trim() ||
    (phoneDigits ? `https://wa.me/${phoneDigits}` : "");
  const facebookUrl = company?.facebookUrl?.trim() || "";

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
