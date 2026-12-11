import type { Metadata } from "next";
import PublicHeader from "@/components/public-header";
import PublicFooter from "@/components/public-footer";
import AboutSlideshow from "@/components/about-slideshow";
import { fetchAboutContent, fetchCompany } from "@/lib/server-tours";
import { buildPublicGraph } from "@/lib/seo-jsonld";
import { absoluteUrl, BRAND } from "@/lib/site";

export const dynamic = "force-dynamic";

function CompassMark() {
  return (
    <svg
      viewBox="0 0 64 64"
      width="1em"
      height="1em"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
    >
      <circle cx="32" cy="32" r="24" />
      <path d="M32 8v6M32 50v6M8 32h6M50 32h6" />
      <path d="M40 24 35 35 24 40 29 29Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const [company, about] = await Promise.all([
    fetchCompany(),
    fetchAboutContent(),
  ]);
  const brandName = company.shortName?.trim() || BRAND;
  const title = `About ${brandName} — Local Vietnam Travel Team`;
  const description =
    about.page?.tagline?.trim() ||
    `Meet ${brandName}: a local travel team designing day trips, private tours and multi-day journeys across Vietnam.`;
  return {
    title,
    description,
    alternates: { canonical: "/about" },
    openGraph: {
      type: "website",
      siteName: brandName,
      url: absoluteUrl("/about"),
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function AboutPage() {
  const [company, about] = await Promise.all([
    fetchCompany(),
    fetchAboutContent(),
  ]);
  const brandName =
    company.shortName?.trim() || company.name?.trim() || BRAND;
  const page = about.page;
  const jsonLd = buildPublicGraph(company, []);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div
        className="about-page"
        style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}
      >
        <PublicHeader />

        <main className="about-shell">
          <article className="about-card">
            <div
              className={
                page?.bannerUrl
                  ? "about-cover about-cover--image"
                  : "about-cover"
              }
              style={
                page?.bannerUrl
                  ? { backgroundImage: `url(${page.bannerUrl})` }
                  : undefined
              }
            >
              {!page?.bannerUrl && (
                <span className="about-cover-mark">
                  <CompassMark />
                </span>
              )}
            </div>

            <div className="about-avatar">
              {company.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={company.logoUrl} alt={brandName} />
              ) : (
                <CompassMark />
              )}
            </div>

            <div className="about-intro">
              <h1>{brandName}</h1>
              {page?.tagline?.trim() && (
                <div className="about-tagline">{page.tagline}</div>
              )}
              {page?.intro ? (
                <div
                  className="about-richtext"
                  dangerouslySetInnerHTML={{ __html: page.intro }}
                />
              ) : (
                <p>
                  A local travel team designing day trips, private tours and
                  multi-day journeys across Vietnam.
                </p>
              )}
            </div>
          </article>

          {about.slides.length > 0 && (
            <>
              <h2 className="about-section-title">Our pictures &amp; certificates</h2>
              <AboutSlideshow slides={about.slides} />
            </>
          )}

          {about.modules.length > 0 && (
            <>
              <h2 className="about-section-title">About us</h2>
              <div className="about-modules">
                {about.modules.map((module) => (
                  <article className="about-module" key={module.id}>
                    <header>
                      <span className="about-module-icon">
                        {module.icon?.trim() || "✨"}
                      </span>
                      <h3>{module.title}</h3>
                    </header>
                    {module.body && (
                      <div
                        className="about-richtext"
                        dangerouslySetInnerHTML={{ __html: module.body }}
                      />
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
        </main>

        <PublicFooter />
      </div>
    </>
  );
}
