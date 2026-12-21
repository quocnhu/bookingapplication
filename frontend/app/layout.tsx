import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import Script from "next/script";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { AppProvider } from "@/lib/app-context";
import AntdProvider from "@/lib/antd-provider";
import { fetchCompany } from "@/lib/server-tours";
import {
  BRAND,
  DEFAULT_LOCALE,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_URL,
  absoluteUrl,
} from "@/lib/site";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const company = await fetchCompany();
  const brandName = company.shortName?.trim() || BRAND;

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: `${brandName} — Vietnam Tours, Day Trips & Private Experiences`,
      template: `%s | ${brandName}`,
    },
    description: SITE_DESCRIPTION,
    keywords: SITE_KEYWORDS,
    applicationName: brandName,
    authors: [{ name: brandName, url: SITE_URL }],
    creator: brandName,
    publisher: brandName,
    category: "travel",
    alternates: {
      canonical: "/",
    },
    // Always use a square PNG icon (built from the company logo) — Google
    // Search requires square favicons and ignores wide wordmark logos / SVG.
    icons: {
      icon: [
        {
          url: absoluteUrl("/site-icon?size=192"),
          type: "image/png",
          sizes: "192x192",
        },
        {
          url: absoluteUrl("/site-icon?size=512"),
          type: "image/png",
          sizes: "512x512",
        },
      ],
      shortcut: absoluteUrl("/site-icon?size=192"),
      apple: [
        {
          url: absoluteUrl("/site-icon?size=192"),
          type: "image/png",
          sizes: "192x192",
        },
      ],
    },
    openGraph: {
      type: "website",
      siteName: brandName,
      locale: DEFAULT_LOCALE,
      url: SITE_URL,
      title: `${brandName} — Vietnam Tours, Day Trips & Private Experiences`,
      description: SITE_DESCRIPTION,
    },
    twitter: {
      card: "summary_large_image",
      title: `${brandName} — Vietnam Tours, Day Trips & Private Experiences`,
      description: SITE_DESCRIPTION,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    formatDetection: { telephone: true, address: true, email: true },
  };
}

export const viewport: Viewport = {
  themeColor: "#062A30",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [company, cookieStore] = await Promise.all([fetchCompany(), cookies()]);
  const themeCookie = cookieStore.get("booking.theme")?.value;
  const initialTheme = themeCookie === "light" ? "light" : "dark";

  return (
    <html
      lang="en"
      className={initialTheme === "dark" ? "dark h-full" : "h-full"}
      style={{ colorScheme: initialTheme }}
      suppressHydrationWarning
    >
      <body className="h-full">
        <Script id="theme-init" strategy="beforeInteractive">
          {`(function(){try{var m=document.cookie.match(/(?:^|;\\s*)booking\\.theme=(light|dark)/);var t=localStorage.getItem('booking.theme');if(t!=='light'&&t!=='dark')t=m?m[1]:'dark';var r=document.documentElement;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t;document.cookie='booking.theme='+t+';path=/;max-age=31536000;samesite=lax';}catch(e){var r=document.documentElement;r.classList.add('dark');r.style.colorScheme='dark';}})();`}
        </Script>
        <AntdRegistry>
          <AppProvider initialCompany={company} initialTheme={initialTheme}>
            <AntdProvider>{children}</AntdProvider>
          </AppProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
