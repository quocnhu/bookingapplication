"use client";

import { FacebookOutlined, InstagramOutlined, YoutubeOutlined } from "@ant-design/icons";
import { Flex } from "antd";
import type { CompanyBrand } from "@/lib/app-context";

/** TikTok mark (Ant Design has no built-in icon). */
export function TikTokIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
      style={style}
    >
      <path d="M16.6 5.82A5.7 5.7 0 0 1 15.2 2.1h-3.1v13.18a2.36 2.36 0 1 1-2.36-2.36c.22 0 .43.03.64.09V9.88a5.57 5.57 0 0 0-.64-.04 5.46 5.46 0 1 0 5.46 5.46V9.5a8.7 8.7 0 0 0 5.06 1.62V8.02a5.7 5.7 0 0 1-3.66-2.2z" />
    </svg>
  );
}

/** Facebook Messenger mark (Ant Design has no built-in icon). */
export function MessengerIcon({ style }: { style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
      style={style}
    >
      <path d="M12 0C5.373 0 0 4.975 0 11.111c0 3.497 1.745 6.615 4.472 8.664V24l4.09-2.244c1.088.302 2.24.466 3.438.466 6.627 0 12-4.975 12-11.111S18.627 0 12 0zm1.193 14.963l-3.056-3.26-5.963 3.26L10.732 8.1l3.132 3.26L19.82 8.1l-6.627 6.863z" />
    </svg>
  );
}

export default function SocialLinks({
  company,
  showLabel = true,
  className,
}: {
  company?: CompanyBrand | null;
  showLabel?: boolean;
  className?: string;
}) {
  const links = [
    {
      key: "facebook",
      label: "Facebook",
      href: company?.facebookUrl?.trim() || "",
      icon: <FacebookOutlined />,
    },
    {
      key: "youtube",
      label: "YouTube",
      href: company?.youtubeUrl?.trim() || "",
      icon: <YoutubeOutlined />,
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

  return (
    <Flex
      align="center"
      gap={8}
      className={["social-links", className].filter(Boolean).join(" ")}
    >
      {showLabel && <span className="social-follow-label">Follow us</span>}
      {links.map((link) =>
        link.href ? (
          <a
            key={link.key}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="social-link"
            aria-label={link.label}
            title={link.label}
          >
            {link.icon}
          </a>
        ) : (
          <span
            key={link.key}
            className="social-link social-link--disabled"
            aria-label={`${link.label} link not configured`}
            aria-disabled="true"
            title={`Add the ${link.label} link in Company Profile`}
          >
            {link.icon}
          </span>
        ),
      )}
    </Flex>
  );
}
