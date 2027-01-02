"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { Button, Card, Col, Empty, Flex, Row, Select, Tag, Typography } from "antd";
import {
  ArrowRightOutlined,
  CompassOutlined,
  ClockCircleOutlined,
  CalendarOutlined,
  SafetyCertificateOutlined,
  StarFilled,
} from "@ant-design/icons";
import PublicHeader from "@/components/public-header";
import PublicFooter from "@/components/public-footer";
import HeroBannerSlideshow, {
  type HeroBanner,
} from "@/components/hero-banner-slideshow";
import PromoCountdown from "@/components/promo-countdown";
import { discountedPrice, discountFor, isTypePromoActive } from "@/lib/promo";
import {
  departureLabel,
  formatDepartureTime,
  formatFreeCancellation,
  formatTourDuration,
  hasTypePrice,
  typeDisplayPrice,
} from "@/lib/tour-display";

interface HomepageTour {
  id: string;
  code: string;
  name: string;
  slug?: string | null;
  type: "PRIVATE_TOUR" | "GROUP_TOUR";
  thumbnailUrl?: string | null;
  isHighlight?: boolean;
  adultPrice?: string | number | null;
  childPrice?: string | number | null;
  infantPrice?: string | number | null;
  currency?: string;
  durationDays?: number | null;
  durationValue?: number | null;
  durationUnit?: "HOUR" | "DAY" | null;
  freeCancellationHours?: number | null;
  departureTimes?: string[] | null;
  privateDiscountPercent?: number | null;
  groupDiscountPercent?: number | null;
  promotionStartsAt?: string | null;
  promotionEndsAt?: string | null;
  typePrices?: {
    type: "PRIVATE_TOUR" | "GROUP_TOUR";
    adultPrice?: string | number | null;
    childPrice?: string | number | null;
    infantPrice?: string | number | null;
  }[];
  categories?: {
    isPrimary?: boolean;
    category: {
      id: string;
      name: string;
      slug: string;
    };
  }[];
}

type HomepageCategory = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
};

const TYPE_COLOR: Record<string, string> = {
  PRIVATE_TOUR: "purple",
  GROUP_TOUR: "cyan",
};

const TYPE_TEXT_COLOR: Record<string, string> = {
  PRIVATE_TOUR: "#722ed1",
  GROUP_TOUR: "#08979c",
};

const DEPARTURE_COLOR: Record<string, string> = {
  Morning: "gold",
  Afternoon: "geekblue",
  Evening: "purple",
};

const CARD_LINE_STYLE = {
  borderTop: "1px solid var(--ant-color-border)",
};

const vnd = (value: string | number | null | undefined) =>
  `${Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })} ₫`;

type TourOffer = {
  type: "PRIVATE_TOUR" | "GROUP_TOUR";
  label: string;
  price: number;
  pct: number;
  promo: boolean;
};

/** The offered Private/Group prices for one tour (shared by cards + highlight carousel). */
function getTourOffers(tour: HomepageTour): TourOffer[] {
  const typePrices = tour.typePrices ?? [];
  const priceOf = (type: string) => {
    const match = typePrices.find((p) => p.type === type);
    if (match) {
      return hasTypePrice(match) ? typeDisplayPrice(match) : 0;
    }
    return typePrices.length === 0 && type === tour.type
      ? Number(tour.adultPrice ?? 0) || 0
      : 0;
  };
  const privatePrice = priceOf("PRIVATE_TOUR");
  const groupPrice = priceOf("GROUP_TOUR");
  const fallbackType = tour.type ?? "PRIVATE_TOUR";
  const baseOffers: TourOffer[] = [
    {
      type: "PRIVATE_TOUR",
      label: "Private",
      price: privatePrice,
      pct: discountFor(tour, "PRIVATE_TOUR"),
      promo: false,
    },
    {
      type: "GROUP_TOUR",
      label: "Group",
      price: groupPrice,
      pct: discountFor(tour, "GROUP_TOUR"),
      promo: false,
    },
  ];
  const offers: TourOffer[] = baseOffers
    .filter((o) => o.price > 0)
    .map((o) => ({ ...o, promo: isTypePromoActive(tour, o.type) }));
  if (offers.length === 0) {
    offers.push({
      type: fallbackType,
      label: fallbackType === "GROUP_TOUR" ? "Group" : "Private",
      price: Number(tour.adultPrice ?? 0) || 0,
      pct: discountFor(tour, fallbackType),
      promo: isTypePromoActive(tour, fallbackType),
    });
  }
  return offers;
}

function HighlightTourCard({ tour }: { tour: HomepageTour }) {
  const offers = getTourOffers(tour);
  const promoOffers = offers.filter((o) => o.promo);
  const promo = promoOffers.length > 0;
  const pricedOffers = offers.map((o) => ({
    ...o,
    finalPrice: o.promo ? discountedPrice(o.price, o.pct) : o.price,
  }));
  const lowestOffer = pricedOffers.reduce((lowest, offer) =>
    offer.finalPrice < lowest.finalPrice ? offer : lowest,
  );
  const fromPrice = lowestOffer.finalPrice;
  const priceColor = lowestOffer.promo
    ? "#dc2626"
    : TYPE_TEXT_COLOR[lowestOffer.type] ?? "var(--ant-color-primary)";
  const href = `/tour/${tour.slug || tour.id}`;
  const discount = promoOffers.length
    ? Math.max(...promoOffers.map((o) => o.pct))
    : 0;
  const freeCancellation = formatFreeCancellation(tour.freeCancellationHours);

  return (
    <Link
      href={href}
      className="home-highlight-card"
      style={{ "--highlight-accent": priceColor } as CSSProperties}
    >
      <div className="home-highlight-card-media">
        {tour.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={tour.thumbnailUrl} alt={tour.name} loading="lazy" decoding="async" />
        ) : (
          <div className="home-highlight-card-placeholder">
            <CompassOutlined />
          </div>
        )}
        {promo && <span className="home-highlight-card-promo">-{discount}%</span>}
      </div>
      <div className="home-highlight-card-body">
        <Flex gap={4} wrap>
          {offers.map((offer) => (
            <Tag
              key={offer.type}
              color={TYPE_COLOR[offer.type] ?? "blue"}
              style={{ margin: 0, borderRadius: 999, fontWeight: 600 }}
            >
              {offer.label}
            </Tag>
          ))}
        </Flex>
        <h3 title={tour.name}>{tour.name}</h3>
        <span className="home-highlight-card-badge">
          <StarFilled /> Highlight
        </span>
        <div className="home-highlight-card-meta">
          <span>
            <ClockCircleOutlined /> {formatTourDuration(tour)}
          </span>
          {freeCancellation && (
            <span>
              <SafetyCertificateOutlined /> {freeCancellation}
            </span>
          )}
        </div>
        {(tour.departureTimes ?? []).length > 0 && (
          <div className="home-highlight-card-departures">
            <span className="home-highlight-card-departures-label">
              Departure
            </span>
            <Flex gap={4} wrap>
              {(tour.departureTimes ?? []).map((time) => (
                <Tag
                  key={time}
                  color={
                    DEPARTURE_COLOR[departureLabel(time)] ?? "geekblue"
                  }
                  style={{ margin: 0, fontSize: 10, lineHeight: "18px" }}
                >
                  {formatDepartureTime(time)}
                </Tag>
              ))}
            </Flex>
          </div>
        )}
        <div className="home-highlight-card-footer">
          <div className="home-highlight-card-price">
            <span>From</span>
            <strong style={{ color: priceColor }}>{vnd(fromPrice)}</strong>
            <em>/ person</em>
          </div>
          <span className="home-highlight-card-cta">
            View <ArrowRightOutlined />
          </span>
        </div>
      </div>
    </Link>
  );
}

/**
 * The home page.
 *
 * The tours are fetched on the SERVER (app/page.tsx) and handed over as a
 * prop: the HTML that Googlebot receives already lists every tour. Fetching
 * them in an effect would render an empty page for the crawler.
 */
export default function HomePage({
  tours: initialTours,
  categories = [],
  banners = [],
}: {
  tours: HomepageTour[];
  categories?: HomepageCategory[];
  banners?: HeroBanner[];
}) {
  const router = useRouter();
  // Highlighted tours also come first in the normal homepage grid.
  const tours = [...initialTours].sort(
    (a, b) => Number(Boolean(b.isHighlight)) - Number(Boolean(a.isHighlight)),
  );
  const adminHighlightTours = initialTours.filter((tour) => tour.isHighlight);
  // Admin-selected tours win. If none are selected yet, fall back to the first
  // four tours so the moving Highlight tours box is always visible on the
  // homepage (and the admin can override it by enabling specific tours).
  const highlightTours =
    adminHighlightTours.length > 0
      ? adminHighlightTours
      : initialTours.slice(0, 4);
  const highlightGroup =
    highlightTours.length > 0
      ? Array.from(
          { length: Math.max(1, Math.ceil(4 / highlightTours.length)) },
          () => highlightTours,
        ).flat()
      : [];
  const highlightLoop = [...highlightGroup, ...highlightGroup];
  const highlightDuration = Math.max(24, highlightGroup.length * 10);
  const [activeCategory, setActiveCategory] = useState("all");
  const [daysFilter, setDaysFilter] = useState("all");

  const tourDays = (tour: HomepageTour) => {
    if (tour.durationUnit === "HOUR") return 1;
    const value = Number(tour.durationValue ?? tour.durationDays ?? 1);
    return Number.isFinite(value) && value > 0 ? Math.ceil(value) : 1;
  };

  const visibleTours = tours.filter((tour) => {
    const categoryMatch =
      activeCategory === "all" ||
      (tour.categories ?? []).some(
        (link) => link.category?.slug === activeCategory,
      );
    if (!categoryMatch) return false;
    if (daysFilter === "all") return true;
    const days = tourDays(tour);
    return daysFilter === "4" ? days >= 4 : days === Number(daysFilter);
  });

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <PublicHeader />

      <HeroBannerSlideshow banners={banners} />

      <div className="home-filter-shell">
        <div className="home-filter-box">
          <div className="home-filter-header">
            <div className="home-filter-intro">
              <span className="home-filter-title">
                <CompassOutlined /> Find your tour
              </span>
              <span className="home-filter-subtitle">
                Filter by category and duration
              </span>
            </div>
            <Select
              className="home-filter-days"
              value={daysFilter}
              onChange={setDaysFilter}
              suffixIcon={<ClockCircleOutlined />}
              options={[
                { value: "all", label: "Any duration" },
                { value: "1", label: "1 day" },
                { value: "2", label: "2 days" },
                { value: "3", label: "3 days" },
                { value: "4", label: "4+ days" },
              ]}
            />
          </div>
          {categories.length > 0 && (
            <div className="home-filter-row">
              <span className="home-filter-label">Category</span>
              <div className="home-filter-chips">
                <Button
                  shape="round"
                  type={activeCategory === "all" ? "primary" : "default"}
                  onClick={() => setActiveCategory("all")}
                >
                  All tours
                </Button>
                {categories.map((category) => (
                  <Button
                    key={category.id}
                    shape="round"
                    type={activeCategory === category.slug ? "primary" : "default"}
                    onClick={() => setActiveCategory(category.slug)}
                  >
                    {category.name}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {highlightTours.length > 0 && (
        <section className="home-highlight-shell" aria-label="Highlight tours">
          <div className="home-highlight-header">
            <div>
              <div className="home-highlight-title">
                <StarFilled /> Highlight tours
              </div>
            </div>
          </div>
          <div className="home-highlight-viewport">
            <div
              className="home-highlight-track"
              style={
                {
                  "--highlight-duration": `${highlightDuration}s`,
                } as CSSProperties
              }
            >
              {highlightLoop.map((tour, index) => (
                <HighlightTourCard
                  key={`${tour.id}-${index}`}
                  tour={tour}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <div
        style={{
          width: "100%",
          maxWidth: 1280,
          margin: "0 auto",
          padding: "2px 24px 12px",
          display: "flex",
          justifyContent: "flex-end",
          color: "var(--ant-color-text-secondary)",
          fontSize: 13,
          fontWeight: 500,
          letterSpacing: 0.2,
        }}
      >
        {activeCategory !== "all" || daysFilter !== "all" ? (
          <span>
            Showing{" "}
            <strong style={{ color: "var(--ant-color-text)", fontWeight: 700 }}>
              {visibleTours.length}
            </strong>{" "}
            of{" "}
            <strong style={{ color: "var(--ant-color-text)", fontWeight: 700 }}>
              {tours.length}
            </strong>{" "}
            tours
          </span>
        ) : (
          <span>
            <strong style={{ color: "var(--ant-color-text)", fontWeight: 700 }}>
              {visibleTours.length}
            </strong>{" "}
            tours available
          </span>
        )}
      </div>

      <Flex
        flex="1"
        justify="center"
        style={{ padding: "0 24px 56px", width: "100%", maxWidth: 1280, margin: "0 auto" }}
      >
        {visibleTours.length === 0 ? (
          <Empty
            description={
              activeCategory === "all" && daysFilter === "all"
                ? "No tours available right now."
                : "No tours match these filters."
            }
          />
        ) : (
          <Row
            gutter={[16, 16]}
            align="top"
            style={{ width: "100%" }}
          >
            {visibleTours.map((tour, index) => {
              const offers = getTourOffers(tour);
              const promoOffers = offers.filter((o) => o.promo);
              const promo = promoOffers.length > 0;
              return (
                <Col
                  xs={24}
                  sm={12}
                  lg={8}
                  xl={6}
                  key={tour.id}
                  style={{ display: "flex" }}
                >
                  <Card
                    hoverable
                    variant="borderless"
                    style={{
                      width: "100%",
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden",
                      borderRadius: 16,
                      border: promo
                        ? "1px solid rgba(220,38,38,0.35)"
                        : "1px solid var(--ant-color-border-secondary)",
                      boxShadow: promo ? "0 8px 24px rgba(220,38,38,0.10)" : undefined,
                      transition: "all 0.25s ease",
                    }}
                    styles={{
                      body: {
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      },
                    }}
                    cover={
                      <div style={{ position: "relative" }}>
                        {tour.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={tour.thumbnailUrl}
                            alt={tour.name}
                            width={640}
                            height={360}
                            loading={index < 4 ? "eager" : "lazy"}
                            fetchPriority={index < 2 ? "high" : "auto"}
                            decoding="async"
                            style={{ height: 180, width: "100%", objectFit: "cover", display: "block" }}
                          />
                        ) : (
                          <div
                            style={{
                              height: 180,
                              width: "100%",
                              background:
                                "linear-gradient(135deg, rgba(34,211,238,0.15), rgba(59,130,246,0.15))",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <CompassOutlined style={{ fontSize: 40, color: "#94a3b8" }} />
                          </div>
                        )}
                        {promo && (
                          <div
                            style={{
                              position: "absolute",
                              top: 10,
                              right: 10,
                              zIndex: 2,
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "flex-end",
                              gap: 6,
                            }}
                          >
                            {promoOffers.map((offer) => (
                              <div
                                key={offer.type}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "3px 9px",
                                  borderRadius: 999,
                                  background:
                                    "linear-gradient(135deg, #ef4444, #dc2626)",
                                  color: "#fff",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  lineHeight: 1.4,
                                  boxShadow: "0 4px 14px rgba(220,38,38,0.45)",
                                  border: "2px solid #fff",
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: 9,
                                    letterSpacing: 0.4,
                                    textTransform: "uppercase",
                                    opacity: 0.9,
                                  }}
                                >
                                  {offer.label}
                                </span>
                                <span>-{offer.pct}%</span>
                              </div>
                            ))}
                          </div>
                        )}
                        <div
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            height: 70,
                            background: "linear-gradient(180deg, rgba(0,0,0,0.28), transparent)",
                          }}
                        />
                      </div>
                    }
                    onClick={() => router.push(`/tour/${tour.slug || tour.id}`)}
                  >
                    <Flex
                      justify="space-between"
                      align="center"
                      gap={8}
                      style={{ height: 24, overflow: "hidden" }}
                    >
                      <Flex gap={4} align="center" style={{ minWidth: 0 }}>
                        {offers.map((offer) => (
                          <Tag
                            key={offer.type}
                            color={TYPE_COLOR[offer.type] ?? "blue"}
                            style={{
                              margin: 0,
                              borderRadius: 999,
                              fontWeight: 600,
                            }}
                          >
                            {offer.label}
                          </Tag>
                        ))}
                      </Flex>
                    </Flex>
                    <div style={CARD_LINE_STYLE} aria-hidden />
                    <h2
                      title={tour.name}
                      style={{
                        margin: 0,
                        height: 44,
                        fontSize: 16,
                        fontWeight: 600,
                        lineHeight: 1.35,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      <Link
                        href={`/tour/${tour.slug || tour.id}`}
                        style={{ color: "inherit" }}
                      >
                        {tour.name}
                      </Link>
                    </h2>

                    <div style={CARD_LINE_STYLE} aria-hidden />

                    <div
                      style={
                        promo
                          ? {
                              marginTop: 2,
                              padding: "8px 10px",
                              borderRadius: 12,
                              border: "1px solid rgba(220,38,38,0.22)",
                              background:
                                "linear-gradient(120deg, rgba(220,38,38,0.06), rgba(234,179,8,0.08))",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }
                          : {
                              height: 44,
                              paddingTop: 4,
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              overflow: "hidden",
                            }
                      }
                    >
                      {offers.map((offer, index) => (
                        <div
                          key={offer.type}
                          style={
                            promo && index > 0
                              ? {
                                  paddingTop: 6,
                                  borderTop:
                                    "1px dashed rgba(220,38,38,0.22)",
                                }
                              : undefined
                          }
                        >
                          {promo ? (
                            <>
                              <Flex
                                justify="space-between"
                                align="center"
                                gap={6}
                                style={{ minWidth: 0 }}
                              >
                                <Flex align="center" gap={5}>
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 800,
                                      letterSpacing: 0.4,
                                      textTransform: "uppercase",
                                      color:
                                        TYPE_TEXT_COLOR[offer.type] ??
                                        "var(--ant-color-text-secondary)",
                                    }}
                                  >
                                    {offer.label} price
                                  </span>
                                  {offer.promo && (
                                    <span
                                      style={{
                                        padding: "0 5px",
                                        borderRadius: 999,
                                        background: "#dc2626",
                                        color: "#fff",
                                        fontSize: 9,
                                        fontWeight: 700,
                                        lineHeight: "14px",
                                      }}
                                    >
                                      -{offer.pct}%
                                    </span>
                                  )}
                                </Flex>
                                {offer.promo && (
                                  <PromoCountdown
                                    tour={tour}
                                    compact
                                    bare
                                    showLabel={false}
                                  />
                                )}
                              </Flex>
                              <Flex
                                align="baseline"
                                gap={5}
                                style={{ minWidth: 0, marginTop: 1 }}
                              >
                                {offer.promo && (
                                  <Typography.Text
                                    type="secondary"
                                    delete
                                    style={{
                                      fontSize: 10,
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {vnd(offer.price)}
                                  </Typography.Text>
                                )}
                                <Typography.Text
                                  strong
                                  style={{
                                    color: offer.promo
                                      ? "#dc2626"
                                      : "var(--ant-color-primary)",
                                    fontWeight: 800,
                                    fontSize: 14,
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {vnd(
                                    offer.promo
                                      ? discountedPrice(offer.price, offer.pct)
                                      : offer.price,
                                  )}
                                </Typography.Text>
                                <Typography.Text
                                  type="secondary"
                                  style={{ fontSize: 10, whiteSpace: "nowrap" }}
                                >
                                  / person
                                </Typography.Text>
                              </Flex>
                            </>
                          ) : (
                            <Flex
                              justify="space-between"
                              align="baseline"
                              gap={8}
                              style={{ minWidth: 0 }}
                            >
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 800,
                                  letterSpacing: 0.4,
                                  textTransform: "uppercase",
                                  color:
                                    TYPE_TEXT_COLOR[offer.type] ??
                                    "var(--ant-color-text-secondary)",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {offer.label} price
                              </span>
                              <span
                                style={{
                                  display: "flex",
                                  alignItems: "baseline",
                                  gap: 4,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                <Typography.Text
                                  strong
                                  style={{
                                    color:
                                      TYPE_TEXT_COLOR[offer.type] ??
                                      "var(--ant-color-primary)",
                                    fontSize: 14,
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {vnd(offer.price)}
                                </Typography.Text>
                                <Typography.Text
                                  type="secondary"
                                  style={{ fontSize: 10, whiteSpace: "nowrap" }}
                                >
                                  / person
                                </Typography.Text>
                              </span>
                            </Flex>
                          )}
                        </div>
                      ))}
                    </div>

                    <div style={CARD_LINE_STYLE} aria-hidden />

                    <Flex gap={12} wrap align="center">
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        <ClockCircleOutlined /> {formatTourDuration(tour)}
                      </Typography.Text>
                      {formatFreeCancellation(tour.freeCancellationHours) && (
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          <SafetyCertificateOutlined />{" "}
                          {formatFreeCancellation(tour.freeCancellationHours)}
                        </Typography.Text>
                      )}
                    </Flex>

                    {(tour.departureTimes ?? []).length > 0 && (
                      <>
                        <div style={CARD_LINE_STYLE} aria-hidden />
                        <Flex vertical gap={4}>
                          <Typography.Text
                            type="secondary"
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              letterSpacing: 0.4,
                              textTransform: "uppercase",
                            }}
                          >
                            Departure
                          </Typography.Text>
                          <Flex gap={6} wrap align="center">
                            {(tour.departureTimes ?? []).map((time) => (
                              <Tag
                                key={time}
                                color={DEPARTURE_COLOR[departureLabel(time)] ?? "geekblue"}
                                style={{ margin: 0, fontSize: 11 }}
                              >
                                {formatDepartureTime(time)}
                              </Tag>
                            ))}
                          </Flex>
                        </Flex>
                      </>
                    )}

                    <div style={CARD_LINE_STYLE} aria-hidden />

                    <Link
                      href={`/tour/${tour.slug || tour.id}`}
                      style={{ display: "block", marginTop: 4 }}
                    >
                      <Button
                        type="primary"
                        shape="round"
                        block
                        icon={<CalendarOutlined />}
                        style={{
                          fontWeight: 600,
                          background: promo
                            ? "linear-gradient(135deg, #ef4444, #dc2626)"
                            : undefined,
                          borderColor: promo ? "#dc2626" : undefined,
                        }}
                      >
                        Book now
                      </Button>
                    </Link>
                  </Card>
                </Col>
              );
            })}
          </Row>
        )}
      </Flex>

      <PublicFooter />
    </div>
  );
}
