"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Descriptions,
  Divider,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Select,
  Spin,
  Steps,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { message } from "@/lib/antd-message";
import dayjs from "dayjs";
import {
  EnvironmentOutlined,
  CalendarOutlined,
  CarOutlined,
  EditOutlined,
  StarOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { api, getErrorMessage } from "@/lib/api";
import { useApp } from "@/lib/app-context";
import { useSystemToday } from "@/lib/use-system-today";
import { useMapSrc } from "@/lib/use-map-src";
import { discountedPrice, discountFor, isTypePromoActive } from "@/lib/promo";
import {
  formatDepartureTime,
  formatFreeCancellation,
  formatTourDuration,
  hasTypePrice,
  typeDisplayPrice,
} from "@/lib/tour-display";
import PromoCountdown from "@/components/promo-countdown";
import PayPalCheckout from "@/components/paypal-checkout";
import PhoneInput from "@/components/phone-input";
import PublicHeader from "@/components/public-header";
import PublicFooter from "@/components/public-footer";
import TourSlideshow from "@/components/tour-slideshow";
import type { PublicTour } from "@/lib/server-tours";


const vnd = (value: string | number | null | undefined) =>
  `${Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 0 })} ₫`;

const paypalUsd = (
  amount: string | number | null | undefined,
  rate: number,
) => {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value) || !Number.isFinite(rate) || rate <= 0) {
    return "0.00";
  }
  return (Math.ceil((value / rate) * 100 - 1e-9) / 100).toFixed(2);
};

const ONLINE_MAX_PAX = 12;

const PRICE_CARD_STYLE = {
  background: "linear-gradient(135deg, #ecfeff, #dbeafe)",
  border: "1px solid #67e8f9",
};
const PRICE_LABEL_STYLE = { color: "#155e75", fontWeight: 600 };
const PRICE_VALUE_STYLE = { color: "#0c4a6e" };
const PRICE_NOTE_STYLE = { color: "#0e7490", fontSize: 12 };
const PRICE_WARN_STYLE = { color: "#b45309", fontSize: 12 };

const TOTAL_CARD_STYLE = {
  background: "linear-gradient(135deg, #fff7ed, #ffedd5 45%, #fce7f3)",
  border: "1px solid #fdba74",
};
const TOTAL_BOX_STYLE = {
  marginTop: 12,
  padding: "12px 14px",
  borderRadius: 12,
  background: "linear-gradient(135deg, #fff7ed 0%, #fed7aa 55%, #fbcfe8 100%)",
  border: "1px solid #fb923c",
  boxShadow: "0 4px 14px rgba(249, 115, 22, 0.22)",
};
const TOTAL_LABEL_STYLE = {
  color: "#9a3412",
  fontWeight: 700,
  fontSize: 11,
  letterSpacing: 0.8,
  textTransform: "uppercase" as const,
};
const TOTAL_FORMULA_STYLE = { color: "#c2410c", fontSize: 12, fontWeight: 500 };
const TOTAL_VALUE_STYLE = {
  color: "#c2410c",
  fontSize: 26,
  fontWeight: 800,
  lineHeight: 1.1,
};
const TOTAL_NOTE_STYLE = { color: "#b45309", fontSize: 12 };

const TOUR_HEADER_STYLE = {
  background: "var(--ant-color-bg-container)",
  border: "1px solid var(--ant-color-border-secondary)",
  borderRadius: 16,
  padding: "20px 24px",
};
const TOUR_CODE_STYLE = {
  color: "var(--ant-color-primary)",
  background: "var(--ant-color-fill-tertiary)",
  border: "1px solid var(--ant-color-border-secondary)",
  borderRadius: 999,
  padding: "2px 10px",
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: 0.6,
  lineHeight: 1.6,
};
const TOUR_CATEGORY_TAG_STYLE = { cursor: "pointer", marginInlineEnd: 0 };

/**
 * Wraps one day's stops and moves a single light dot from the first knot to
 * the last one. Dot positions are measured after layout because descriptions
 * wrap to different heights.
 */
function ItineraryStops({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = ref.current;
    if (!wrap) return;

    const measure = () => {
      const dots = wrap.querySelectorAll<HTMLElement>(".itinerary-stop-dot");
      if (dots.length === 0) return;
      const box = wrap.getBoundingClientRect();
      const first = dots[0].getBoundingClientRect();
      const last = dots[dots.length - 1].getBoundingClientRect();
      const start = first.top - box.top + first.height / 2;
      const end = last.top - box.top + last.height / 2;
      wrap.style.setProperty("--drop-start", `${start}px`);
      wrap.style.setProperty("--drop-end", `${end}px`);
      wrap.classList.add("itinerary-stops-measured");
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div ref={ref} className="itinerary-stops-wrap">
      <span className="itinerary-drop-light" aria-hidden />
      <ol className="itinerary-stops">{children}</ol>
    </div>
  );
}

/**
 * The public tour page.
 *
 * The tour is fetched on the SERVER (app/tour/[slug]/page.tsx) and handed
 * over as a prop: the HTML Googlebot receives already contains the tour, its
 * itinerary and its price. Fetching it in an effect would render an empty
 * page for the crawler.
 */
export default function PublicTourDetail({
  tour,
}: {
  tour: PublicTour;
}) {
  const router = useRouter();
  const { user, hasPermission } = useApp();
  const systemToday = useSystemToday();

  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingForm] = Form.useForm();
  const [savingBooking, setSavingBooking] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [coordinates, setCoordinates] = useState<any[]>([]);
  const [hotels, setHotels] = useState<any[]>([]);
  const [payChoice, setPayChoice] = useState<"paynow" | "paylater">("paynow");
  const [quote, setQuote] = useState<any>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteRefreshKey, setQuoteRefreshKey] = useState(0);
  const [createdBookingId, setCreatedBookingId] = useState<string | null>(null);
  const [guestAccessToken, setGuestAccessToken] = useState<string | null>(null);
  const [paypalEnabled, setPaypalEnabled] = useState<boolean | null>(null);
  const [paypalRate, setPaypalRate] = useState(26000);
  const [paypalCurrency, setPaypalCurrency] = useState("USD");
  const watchedPax = Form.useWatch("totalPax", bookingForm);
  const watchedDate = Form.useWatch("startingDate", bookingForm);
  const watchedHotel = Form.useWatch("hotelName", bookingForm);

  const canEdit = hasPermission("tour.itinerary.edit") || hasPermission("tour.update");

  const typePrices = tour?.typePrices ?? [];
  const priceOf = (type?: string) => {
    const match = typePrices.find((x) => x.type === type);
    if (match) return hasTypePrice(match) ? typeDisplayPrice(match) : 0;
    if (typePrices.length === 0 && type === tour?.type) {
      return Number(tour?.adultPrice ?? 0) || 0;
    }
    return 0;
  };

  const priceOptions = (["PRIVATE_TOUR", "GROUP_TOUR"] as const)
    .map((type) => ({
      type,
      label: type === "PRIVATE_TOUR" ? "Private" : "Group",
      price: priceOf(type),
      pct: discountFor(tour ?? {}, type),
      promo: isTypePromoActive(tour ?? {}, type),
    }))
    .filter((o) => o.price > 0);

  if (priceOptions.length === 0) {
    const type = tour?.type ?? "PRIVATE_TOUR";
    priceOptions.push({
      type,
      label: type === "GROUP_TOUR" ? "Group" : "Private",
      price: Number(tour?.adultPrice ?? 0) || 0,
      pct: discountFor(tour ?? {}, type),
      promo: isTypePromoActive(tour ?? {}, type),
    });
  }

  const offeredTypes: string[] = priceOptions.map((o) => o.type);
  const offeredKey = offeredTypes.join(",");

  const categories = useMemo(
    () =>
      [...(tour?.categories ?? [])]
        .filter((link) => link.category?.isActive !== false)
        .sort(
          (a, b) =>
            Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
            (a.category.sortOrder ?? 0) - (b.category.sortOrder ?? 0) ||
            a.category.name.localeCompare(b.category.name),
        ),
    [tour],
  );

  const initialType =
    tour?.type && offeredTypes.includes(tour.type)
      ? tour.type
      : offeredTypes[0] ?? tour?.type ?? "PRIVATE_TOUR";

  const [selectedType, setSelectedType] = useState<string>(initialType);
  const privatePaxOptions = useMemo(
    () =>
      (tour?.privatePaxPrices ?? [])
        .filter((row) => Number(row.pricePerPerson ?? 0) > 0)
        .map((row) => row.pax)
        .sort((a, b) => a - b),
    [tour],
  );
  const privateMaxPax = privatePaxOptions.length
    ? Math.max(...privatePaxOptions)
    : 12;
  const maxSelectablePax = ONLINE_MAX_PAX;

  const quoteUnitPrice =
    quote?.unitPrice != null
      ? Number(quote.unitPrice)
      : discountedPrice(priceOf(selectedType), discountFor(tour ?? {}, selectedType));
  const quoteTotalPax = Number(quote?.totalPax ?? watchedPax ?? 0);
  const quoteTotalAmount =
    quote?.totalAmount != null
      ? Number(quote.totalAmount)
      : quoteUnitPrice * quoteTotalPax;

  useEffect(() => {
    if (!offeredTypes.includes(selectedType)) {
      setSelectedType(offeredTypes[0] ?? tour?.type ?? "PRIVATE_TOUR");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour?.id, offeredKey, selectedType]);

  const selectTourType = (type: string) => {
    setSelectedType(type);
    const nextMax = ONLINE_MAX_PAX;
    const currentPax = Number(bookingForm.getFieldValue("totalPax") ?? 1);
    bookingForm.setFieldsValue({
      tourType: type,
      ...(currentPax > nextMax ? { totalPax: nextMax } : {}),
    });
  };

  const hasPromo = priceOptions.some((o) => o.promo);

  useEffect(() => {
    api
      .get("/coordinates", { params: { limit: 1000 } })
      .then((r) => setCoordinates(r.data.items ?? []))
      .catch(() => {});
    api
      .get("/hotels/public")
      .then((r) => setHotels(r.data ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .get("/payments/paypal/config")
      .then((r) => {
        setPaypalEnabled(!!r.data?.enabled);
        setPaypalRate(Number(r.data?.vndPerUsd) || 26000);
        setPaypalCurrency(String(r.data?.currency || "USD"));
      })
      .catch(() => setPaypalEnabled(false));
  }, []);

  useEffect(() => {
    if (paypalEnabled === false && payChoice === "paynow" && !createdBookingId) {
      setPayChoice(user ? "paylater" : "paynow");
    }
  }, [paypalEnabled, payChoice, createdBookingId, user]);

  useEffect(() => {
    if (createdBookingId) return;
    if (!bookingOpen || !tour?.id || !selectedType || !watchedPax) {
      setQuote(null);
      return;
    }
    let active = true;
    setQuoteLoading(true);
    api
      .post("/bookings/website/quote", {
        tourId: tour.id,
        tourType: selectedType,
        totalPax: Number(watchedPax),
        startingDate: watchedDate?.format?.("YYYY-MM-DD") ?? watchedDate,
      })
      .then((r) => active && setQuote(r.data))
      .catch(() => active && setQuote(null))
      .finally(() => active && setQuoteLoading(false));
    return () => {
      active = false;
    };
  }, [
    bookingOpen,
    tour?.id,
    selectedType,
    watchedPax,
    watchedDate,
    createdBookingId,
    quoteRefreshKey,
  ]);

  const openBooking = () => {
    const tourType = selectedType ?? tour?.type ?? "PRIVATE_TOUR";
    setCreatedBookingId(null);
    setGuestAccessToken(null);
    setQuote(null);
    setCurrentStep(0);
    setPayChoice("paynow");
    bookingForm.resetFields();
    bookingForm.setFieldsValue({
      tourType,
      tourId: tour?.id,
      departureTime: tour?.departureTimes?.[0],
      customerName: user?.name ?? "",
      mail: user?.email ?? "",
      totalPax: 1,
      startingDate: dayjs(systemToday).add(1, "day").startOf("day"),
    });
    setBookingOpen(true);
  };

  const stepFields = (step: number) => {
    if (step === 0) {
      return [
        "tourType",
        ...((tour?.departureTimes ?? []).length ? ["departureTime"] : []),
        "startingDate",
        "totalPax",
        "paxDetail",
      ];
    }
    if (step === 1) {
      return ["customerName", "phone", "mail", "hotelName", "address"];
    }
    return quote?.lateBooking ? ["lateAcknowledged"] : [];
  };

  const goToNextStep = async () => {
    try {
      await bookingForm.validateFields(stepFields(currentStep));
      setCurrentStep((step) => Math.min(2, step + 1));
    } catch {
      // Ant Design renders the field errors; the user can correct them here.
    }
  };

  const saveBooking = async () => {
    if (createdBookingId) {
      setBookingOpen(false);
      return;
    }
    let values: any;
    try {
      values = await bookingForm.validateFields();
    } catch {
      return;
    }
    setSavingBooking(true);
    try {
      if (payChoice === "paylater" && !user) {
        message.info("Please sign in to use pay later.");
        return;
      }
      if (payChoice === "paynow" && paypalEnabled === false) {
        message.error(
          user
            ? "PayPal is not configured yet. Please choose Pay later."
            : "PayPal is not configured right now. Please sign in for pay later or contact us.",
        );
        return;
      }
      if (quote?.lateBooking && !values.lateAcknowledged) {
        message.error(
          "Please confirm that you understand this is a late booking.",
        );
        return;
      }
      const bookingValues: Record<string, any> = { ...values };
      delete bookingValues.lateAcknowledged;
      const payload = {
        ...bookingValues,
        tourId: tour?.id,
        startingDate: values.startingDate?.format("YYYY-MM-DD"),
        payLater: payChoice === "paylater" && !!user,
        lateBooking: !!quote?.lateBooking,
        paymentNote:
          payChoice === "paylater" && user
            ? "Customer selected pay later on the website."
            : undefined,
      };
      const res = await api.post("/bookings/website", payload);
      if (quote?.lateBooking) {
        message.success(
          `Booking ${res.data.booking?.bookingRef ?? ""} joined the waiting list. We will email you once your late request is accepted or a seat is confirmed.`,
        );
      }
      if (payChoice === "paylater") {
        if (!quote?.lateBooking) {
          message.success(
            `Booking ${res.data.booking?.bookingRef ?? ""} submitted. Payment is due at the end of the tour.`,
          );
        }
        setBookingOpen(false);
      } else {
        setCreatedBookingId(res.data.booking?.id ?? null);
        setGuestAccessToken(res.data.guestAccessToken ?? null);
        message.success(
          quote?.lateBooking
            ? "Booking held. Complete the PayPal payment below."
            : "Booking created. Complete the PayPal payment below.",
        );
      }
    } catch (e) {
      const text = getErrorMessage(e, "Failed to submit booking");
      if (text.toLowerCase().includes("late-booking option")) {
        setQuoteRefreshKey((key) => key + 1);
      }
      message.error(text);
    } finally {
      setSavingBooking(false);
    }
  };

  const days = useMemo(() => {
    const map = new Map<number, NonNullable<PublicTour["itineraries"]>>();
    [...(tour?.itineraries ?? [])]
      .sort((a, b) => a.dayNumber - b.dayNumber || a.orderIndex - b.orderIndex)
      .forEach((it) => {
        if (!map.has(it.dayNumber)) map.set(it.dayNumber, []);
        map.get(it.dayNumber)!.push(it);
      });
    return [...map.entries()];
  }, [tour]);

  const stops = tour?.itineraries?.length ?? 0;
  const mapSrc = useMapSrc(tour?.mapQuery, tour?.departureLocation);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <PublicHeader />

      <Flex flex="1" justify="center" style={{ padding: "24px 16px 56px" }}>
        {(
          <Flex vertical gap={16} style={{ width: "100%", maxWidth: 1360 }}>
            {/* ─── TOUR HEADER ─── */}
            <div style={TOUR_HEADER_STYLE}>
              <Flex justify="space-between" align="flex-start" gap={16} wrap>
                <Flex vertical gap={10} style={{ flex: "1 1 520px", minWidth: 0 }}>
                  <Flex align="center" gap={8} wrap>
                    <span style={TOUR_CODE_STYLE}>{tour.code}</span>
                    {offeredTypes.map((type) => (
                      <Tag
                        key={type}
                        color={type === "PRIVATE_TOUR" ? "purple" : "cyan"}
                        style={{ marginInlineEnd: 0, fontWeight: 600, letterSpacing: 0.4 }}
                      >
                        {type === "PRIVATE_TOUR" ? "PRIVATE TOUR" : "GROUP TOUR"}
                      </Tag>
                    ))}
                  </Flex>
                  <Typography.Title
                    level={1}
                    style={{
                      margin: 0,
                      color: "var(--ant-color-text)",
                      fontSize: "clamp(22px, 2.4vw, 32px)",
                      lineHeight: 1.25,
                    }}
                  >
                    {tour.name}
                  </Typography.Title>
                  {categories.length > 0 && (
                    <Flex align="center" gap={8} wrap>
                      {categories.map(({ category, isPrimary }) => (
                        <Link
                          key={category.id}
                          href={`/tours?category=${encodeURIComponent(category.slug)}`}
                        >
                          <Tag
                            color={isPrimary ? "blue" : "default"}
                            style={TOUR_CATEGORY_TAG_STYLE}
                          >
                            {category.name}
                          </Tag>
                        </Link>
                      ))}
                    </Flex>
                  )}
                </Flex>
                {user && canEdit && (
                  <Flex gap={8} style={{ flexShrink: 0 }}>
                    <Button icon={<EditOutlined />} onClick={() => router.push(`/manage/tours/${tour.id}`)}>
                      Back to Editor
                    </Button>
                  </Flex>
                )}
              </Flex>
            </div>

            <Row gutter={[16, 16]}>
              {/* ─── LEFT: MAIN CONTENT ─── */}
              <Col xs={24} lg={18}>
                <Flex vertical gap={16}>
                  {/* SLIDESHOW */}
                  <Card
                    variant="borderless"
                    styles={{ body: { padding: 0 } }}
                  >
                    <TourSlideshow
                      images={tour.gallery ?? []}
                      fit="cover"
                      height="clamp(240px, 42vw, 560px)"
                      alt={`${tour.name} — photo ${tour.departureLocation ?? "Vietnam"}`}
                    />
                  </Card>

                  {/* PICKUP & MEETING */}
                  <Card
                    variant="borderless"
                    title={
                      <Flex align="center" gap={8}>
                        <EnvironmentOutlined style={{ color: "#22d3ee" }} />
                        <span>Pickup &amp; Meeting Location</span>
                      </Flex>
                    }
                  >
                    {tour.departureLocation ? (
                      <Flex vertical gap={6}>
                        <Typography.Text style={{ fontSize: 15 }}>
                          <EnvironmentOutlined style={{ color: "#22d3ee", marginRight: 8 }} />
                          {tour.departureLocation}
                        </Typography.Text>
                        {tour.transportation && (
                          <Typography.Text type="secondary">
                            <CarOutlined style={{ marginRight: 8 }} />
                            {tour.transportation}
                          </Typography.Text>
                        )}
                      </Flex>
                    ) : (
                      <Typography.Text type="secondary">No pickup location configured.</Typography.Text>
                    )}
                  </Card>

                  <Divider style={{ margin: 0 }} />

                  {/* DAILY ITINERARY */}
                  <Card
                    variant="borderless"
                    title={
                      <Flex align="center" gap={8}>
                        <CalendarOutlined style={{ color: "#8b5cf6" }} />
                        <span>Daily Itinerary</span>
                      </Flex>
                    }
                  >
                    {days.length === 0 ? (
                      <Empty description="No itinerary published yet." />
                    ) : (
                      <div className="itinerary-days">
                        {days.map(([day, dayItems]) => {
                          const hasTimes = dayItems.some((it) =>
                            Boolean(it.timeSlot),
                          );
                          return (
                            <section
                              key={day}
                              className={`itinerary-day${
                                hasTimes ? "" : " itinerary-day-no-times"
                              }`}
                            >
                              <header className="itinerary-day-head">
                                <span className="itinerary-day-badge">
                                  Day {day}
                                </span>
                                <span className="itinerary-day-count">
                                  {dayItems.length}{" "}
                                  {dayItems.length === 1 ? "stop" : "stops"}
                                </span>
                              </header>
                              <ItineraryStops>
                                {dayItems.map((it) => (
                                  <li key={it.id} className="itinerary-stop">
                                    {hasTimes && (
                                      <div className="itinerary-stop-time">
                                        {it.timeSlot || "—"}
                                      </div>
                                    )}
                                    <div className="itinerary-stop-rail">
                                      <span className="itinerary-stop-dot" />
                                    </div>
                                    <div className="itinerary-stop-body">
                                      <div className="itinerary-stop-title-row">
                                        <span className="itinerary-stop-title">
                                          {it.title}
                                        </span>
                                        {it.location && (
                                          <span className="itinerary-stop-location">
                                            <EnvironmentOutlined />
                                            {it.location}
                                          </span>
                                        )}
                                      </div>
                                      {it.description && (
                                        <div
                                          className="prose-content itinerary-stop-desc"
                                          dangerouslySetInnerHTML={{
                                            __html: it.description ?? "",
                                          }}
                                        />
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ItineraryStops>
                            </section>
                          );
                        })}
                      </div>
                    )}
                  </Card>

                  {/* HIGHLIGHTS + TABBED CONTENT */}
                  {(tour.highlights ||
                    tour.regulations ||
                    tour.insurancePolicy) && (
                    <Card
                      variant="borderless"
                      title={
                        <Flex align="center" gap={8}>
                          <StarOutlined style={{ color: "#f59e0b" }} />
                          <span>Tour content</span>
                        </Flex>
                      }
                    >
                      {tour.highlights && (
                        <Flex vertical gap={8} style={{ marginBottom: 16 }}>
                          <Typography.Text strong>
                            <StarOutlined style={{ color: "#f59e0b", marginRight: 8 }} />
                            Highlights
                          </Typography.Text>
                          <div
                            className="prose-content"
                            dangerouslySetInnerHTML={{ __html: tour.highlights }}
                          />
                        </Flex>
                      )}
                      {(tour.regulations || tour.insurancePolicy) && (
                        <Tabs
                          defaultActiveKey={
                            tour.regulations ? "regulations" : "insurancePolicy"
                          }
                          items={[
                            {
                              key: "regulations",
                              label: (
                                <span>
                                  <ReadOutlined /> Instructions
                                </span>
                              ),
                              children: tour.regulations ? (
                                <div
                                  className="prose-content"
                                  dangerouslySetInnerHTML={{ __html: tour.regulations }}
                                />
                              ) : (
                                <Typography.Text type="secondary">
                                  No instructions yet.
                                </Typography.Text>
                              ),
                            },
                            {
                              key: "insurancePolicy",
                              label: (
                                <span>
                                  <SafetyCertificateOutlined /> Insurance
                                </span>
                              ),
                              children: tour.insurancePolicy ? (
                                <div
                                  className="prose-content"
                                  dangerouslySetInnerHTML={{ __html: tour.insurancePolicy }}
                                />
                              ) : (
                                <Typography.Text type="secondary">
                                  No insurance policy yet.
                                </Typography.Text>
                              ),
                            },
                          ]}
                        />
                      )}
                    </Card>
                  )}

                  {/* LOCATION & ROUTE OVERVIEW */}
                  <Card
                    variant="borderless"
                    title={
                      <Flex align="center" gap={8}>
                        <EnvironmentOutlined style={{ color: "#10b981" }} />
                        <span>Location &amp; Route Overview</span>
                      </Flex>
                    }
                  >
                    {mapSrc ? (
                      <iframe
                        title={`Map - ${tour.name}`}
                        src={mapSrc}
                        style={{ width: "100%", height: 380, border: 0, borderRadius: 12, filter: "grayscale(0.15)" }}
                        loading="lazy"
                        allowFullScreen
                      />
                    ) : (
                      <Empty description="No map configured for this tour." />
                    )}
                  </Card>
                </Flex>
              </Col>

              {/* ─── RIGHT: TOUR BOOKING BOX ─── */}
              <Col xs={24} lg={6}>
                <Card
                  style={{
                    position: "sticky",
                    top: 16,
                    borderRadius: 16,
                    border: "1px solid var(--ant-color-border-secondary)",
                    overflow: "hidden",
                  }}
                  styles={{ body: { padding: 0 } }}
                >
                  <div
                    style={{
                      padding: "16px 20px",
                      color: "#062A30",
                      background: "linear-gradient(135deg, #22D3EE, #3B82F6)",
                    }}
                  >
                    <Typography.Text strong style={{ fontSize: 16, letterSpacing: 0.5 }}>
                      TOUR BOOKING
                    </Typography.Text>
                  </div>
                  <Flex vertical gap={4} style={{ padding: 20 }}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      TOUR TYPE
                    </Typography.Text>
                    <Flex gap={8}>
                      {priceOptions.map((offer) => (
                        <Button
                          key={offer.type}
                          shape="round"
                          size="small"
                          type={selectedType === offer.type ? "primary" : "default"}
                          onClick={() => selectTourType(offer.type)}
                          style={{ fontWeight: 600 }}
                        >
                          {offer.label}
                        </Button>
                      ))}
                    </Flex>

                    <Typography.Text type="secondary" style={{ fontSize: 12, marginTop: 12 }}>
                      {selectedType === "PRIVATE_TOUR" ? "FROM PRICE" : "TOTAL PRICE"} (
                      {(selectedType ?? "").replace("_", " ").toUpperCase()})
                    </Typography.Text>
                    {hasPromo ? (
                      <div
                        style={{
                          marginTop: 4,
                          padding: 8,
                          borderRadius: 12,
                          border: "1px solid rgba(220,38,38,0.22)",
                          background:
                            "linear-gradient(120deg, rgba(220,38,38,0.06), rgba(234,179,8,0.08))",
                        }}
                      >
                        <Flex vertical gap={4}>
                          {priceOptions.map((offer) => {
                            const active = selectedType === offer.type;
                            return (
                              <div
                                key={offer.type}
                                onClick={() => selectTourType(offer.type)}
                                style={{
                                  cursor: "pointer",
                                  padding: "6px 10px",
                                  borderRadius: 10,
                                  border: active
                                    ? "1px solid rgba(220,38,38,0.35)"
                                    : "1px solid transparent",
                                  background: active
                                    ? "rgba(220,38,38,0.08)"
                                    : undefined,
                                }}
                              >
                                <Flex justify="space-between" align="center" gap={8}>
                                  <Flex align="center" gap={6}>
                                    <Typography.Text strong style={{ fontSize: 12 }}>
                                      {offer.label}
                                    </Typography.Text>
                                    {offer.promo && (
                                      <span
                                        style={{
                                          padding: "0 5px",
                                          borderRadius: 999,
                                          background: "#dc2626",
                                          color: "#fff",
                                          fontSize: 9,
                                          fontWeight: 700,
                                          lineHeight: "16px",
                                        }}
                                      >
                                        -{offer.pct}%
                                      </span>
                                    )}
                                  </Flex>
                                  {offer.promo ? (
                                    <PromoCountdown tour={tour} compact bare />
                                  ) : (
                                    <Typography.Text
                                      type="secondary"
                                      style={{ fontSize: 11 }}
                                    >
                                      No discount
                                    </Typography.Text>
                                  )}
                                </Flex>
                                <Flex
                                  justify="space-between"
                                  align="baseline"
                                  gap={8}
                                  style={{ marginTop: 2 }}
                                >
                                  <Typography.Text
                                    type="secondary"
                                    delete={offer.promo}
                                    style={{ fontSize: 11 }}
                                  >
                                    {offer.promo ? vnd(offer.price) : ""}
                                  </Typography.Text>
                                  <Typography.Text
                                    strong
                                    style={{
                                      color: offer.promo ? "#dc2626" : undefined,
                                      fontSize: offer.promo ? 16 : 14,
                                    }}
                                  >
                                    {vnd(
                                      discountedPrice(
                                        offer.price,
                                        offer.promo ? offer.pct : 0,
                                      ),
                                    )}
                                  </Typography.Text>
                                </Flex>
                              </div>
                            );
                          })}
                        </Flex>
                      </div>
                    ) : (
                      <Typography.Title level={3} style={{ margin: 0 }}>
                        {vnd(priceOf(selectedType))}
                      </Typography.Title>
                    )}
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {selectedType === "PRIVATE_TOUR"
                        ? "Per person · price depends on group size"
                        : "Per person · Taxes included"}
                    </Typography.Text>

                    <Divider style={{ margin: "16px 0" }} />

                    <Flex justify="space-between" style={{ marginBottom: 8 }}>
                      <Typography.Text>Duration</Typography.Text>
                      <Typography.Text strong>
                        {formatTourDuration(tour)}
                      </Typography.Text>
                    </Flex>
                    {(tour.departureTimes ?? []).length > 0 && (
                      <Flex
                        justify="space-between"
                        align="flex-start"
                        gap={8}
                        style={{ marginBottom: 8 }}
                      >
                        <Typography.Text style={{ whiteSpace: "nowrap" }}>
                          Departures
                        </Typography.Text>
                        <Flex gap={4} wrap justify="flex-end">
                          {(tour.departureTimes ?? []).map((time) => (
                            <Tag key={time} color="geekblue" style={{ margin: 0 }}>
                              {formatDepartureTime(time)}
                            </Tag>
                          ))}
                        </Flex>
                      </Flex>
                    )}
                    <Flex justify="space-between" style={{ marginBottom: 16 }}>
                      <Typography.Text>Stops</Typography.Text>
                      <Typography.Text strong>
                        {stops} Configured {stops === 1 ? "Stop" : "Stops"}
                      </Typography.Text>
                    </Flex>

                    <Button
                      type="primary"
                      size="large"
                      block
                      style={{ fontWeight: 700 }}
                      icon={<CalendarOutlined />}
                      onClick={openBooking}
                    >
                      BOOK THIS TOUR NOW
                    </Button>
                    {formatFreeCancellation(tour.freeCancellationHours) && (
                      <Typography.Text
                        type="secondary"
                        style={{
                          fontSize: 12,
                          marginTop: 8,
                          textAlign: "center",
                        }}
                      >
                        <SafetyCertificateOutlined />{" "}
                        {formatFreeCancellation(tour.freeCancellationHours)}
                      </Typography.Text>
                    )}
                  </Flex>
                </Card>
              </Col>
            </Row>
          </Flex>
        )}
      </Flex>

      <PublicFooter />

      <Modal
        title={tour ? `Book · ${tour.name}` : "Book this tour"}
        open={bookingOpen}
        onCancel={() => setBookingOpen(false)}
        width={640}
        footer={
          createdBookingId
            ? [
                <Button key="close" onClick={() => setBookingOpen(false)}>
                  Close
                </Button>,
              ]
            : [
                currentStep > 0 ? (
                  <Button key="back" onClick={() => setCurrentStep((step) => step - 1)}>
                    Back
                  </Button>
                ) : null,
                <Button
                  key="next"
                  type="primary"
                  loading={currentStep === 2 && savingBooking}
                  disabled={
                    currentStep === 2 &&
                    (quoteLoading ||
                      !quote?.totalAmount ||
                      (payChoice === "paynow" && paypalEnabled === false))
                  }
                  onClick={() => {
                    if (currentStep < 2) {
                      void goToNextStep();
                    } else {
                      void saveBooking();
                    }
                  }}
                >
                  {currentStep < 2
                    ? "Continue"
                    : payChoice === "paylater"
                      ? "Confirm pay-later booking"
                      : "Create booking & pay"}
                </Button>,
              ]
        }
        styles={{
          body: {
            maxHeight: "calc(100vh - 300px)",
            overflowY: "auto",
            paddingRight: 4,
          },
        }}
      >
        <Steps
          size="small"
          current={createdBookingId ? 2 : currentStep}
          items={[
            { title: "Trip" },
            { title: "Contact" },
            { title: "Payment" },
          ]}
          style={{ marginBottom: 20 }}
        />

        {createdBookingId ? (
          <Flex vertical gap={12}>
            <Alert
              type="success"
              showIcon
              message="Booking created — payment is the last step"
              description={
                <>
                  Complete the PayPal payment below. The booking stays unpaid until
                  PayPal confirms the capture. If you close this window, you can
                  finish the payment in{" "}
                  {user ? (
                    <Link href="/my-bookings">My bookings</Link>
                  ) : guestAccessToken ? (
                    <Link href={`/booking/resume?token=${encodeURIComponent(guestAccessToken)}`}>
                      your booking resume page
                    </Link>
                  ) : (
                    "your booking confirmation email"
                  )}
                  . A confirmation email will be sent after PayPal confirms payment.
                </>
              }
            />
            <Card size="small" style={TOTAL_CARD_STYLE}>
              <Flex justify="space-between" align="baseline">
                <Typography.Text style={TOTAL_LABEL_STYLE}>
                  Total {quote?.totalPax ?? watchedPax ?? 0} pax
                </Typography.Text>
                <Typography.Text strong style={{ ...TOTAL_VALUE_STYLE, fontSize: 22 }}>
                  {vnd(quote?.totalAmount ?? 0)}
                </Typography.Text>
              </Flex>
              {paypalEnabled && quote?.totalAmount ? (
                <Typography.Text style={TOTAL_NOTE_STYLE}>
                  PayPal charges approximately {paypalCurrency}{" "}
                  {paypalUsd(quote.totalAmount, paypalRate)} (rate{" "}
                  {paypalRate.toLocaleString("en-US")} VND/{paypalCurrency}).
                </Typography.Text>
              ) : null}
            </Card>
            <PayPalCheckout
              bookingId={createdBookingId}
              guestToken={guestAccessToken ?? undefined}
              onPaid={() => {
                message.success("Payment received. Your booking is confirmed.");
                setBookingOpen(false);
              }}
              onError={(text) => message.error(text)}
            />
          </Flex>
        ) : (
          <Form form={bookingForm} layout="vertical">
            <div style={{ display: currentStep === 0 ? "block" : "none" }}>
              <Typography.Text strong style={{ display: "block", marginBottom: 12 }}>
                Step 1 of 3 · Choose your trip
              </Typography.Text>
              <Row gutter={12}>
                <Col span={14}>
                  <Form.Item
                    name="tourType"
                    label="Tour type"
                    rules={[{ required: true, message: "Please choose a tour type" }]}
                  >
                    <Select
                      options={priceOptions.map((offer) => ({
                        value: offer.type,
                        label: `${offer.label} Tour`,
                      }))}
                      onChange={(value) => selectTourType(value)}
                    />
                  </Form.Item>
                </Col>
                <Col span={10}>
                  {(tour?.departureTimes ?? []).length > 0 && (
                    <Form.Item
                      name="departureTime"
                      label="Departure"
                      rules={[
                        { required: true, message: "Please choose a departure time" },
                      ]}
                    >
                      <Select
                        placeholder="Choose"
                        options={(tour?.departureTimes ?? []).map((time) => ({
                          value: time,
                          label: formatDepartureTime(time),
                        }))}
                      />
                    </Form.Item>
                  )}
                </Col>
              </Row>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="startingDate"
                    label="Start date"
                    rules={[{ required: true, message: "Start date is required" }]}
                  >
                    <DatePicker
                      style={{ width: "100%" }}
                      format="DD MMM YYYY"
                      disabledDate={(date) =>
                        date.isBefore(dayjs(systemToday).startOf("day"))
                      }
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="totalPax"
                    label="Total pax"
                    extra={`Online booking supports up to ${ONLINE_MAX_PAX} people.`}
                    rules={[
                      { required: true, message: "Total pax is required" },
                      {
                        type: "number",
                        max: ONLINE_MAX_PAX,
                        message: `Online booking supports up to ${ONLINE_MAX_PAX} people. Please contact the admin/office for a larger group.`,
                      },
                    ]}
                  >
                    <InputNumber
                      min={1}
                      max={maxSelectablePax}
                      precision={0}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
              </Row>
              {(Number(watchedPax ?? 0) >= ONLINE_MAX_PAX ||
                (selectedType === "PRIVATE_TOUR" &&
                  privateMaxPax > ONLINE_MAX_PAX)) && (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message="Need more than 12 people?"
                  description={
                    selectedType === "PRIVATE_TOUR" &&
                    privateMaxPax > ONLINE_MAX_PAX
                      ? `This tour has private price tiers up to ${privateMaxPax} people, but online booking stops at ${ONLINE_MAX_PAX}. Please contact the admin/office to arrange a larger private group or multi-bus booking.`
                      : `Online booking is limited to ${ONLINE_MAX_PAX} guests. Please contact the admin/office to arrange a larger private group or multi-bus booking.`
                  }
                />
              )}
              <Form.Item
                name="paxDetail"
                label="Pax detail"
                rules={[
                  { required: true, whitespace: true, message: "Pax detail is required" },
                ]}
              >
                <Input placeholder="e.g. 1 adult, 1 child" />
              </Form.Item>
              <Card size="small" style={PRICE_CARD_STYLE}>
                <Flex justify="space-between" align="baseline">
                  <Typography.Text style={PRICE_LABEL_STYLE}>
                    {quoteLoading ? "Checking price…" : "Price per person"}
                  </Typography.Text>
                  <Typography.Text strong style={{ ...PRICE_VALUE_STYLE, fontSize: 20 }}>
                    {vnd(
                      quote?.unitPrice ??
                        discountedPrice(
                          priceOf(selectedType),
                          discountFor(tour ?? {}, selectedType),
                        ),
                    )}
                  </Typography.Text>
                </Flex>
                <Typography.Text style={PRICE_NOTE_STYLE}>
                  {selectedType === "PRIVATE_TOUR"
                    ? "Private price depends on the number of people — your total updates automatically."
                    : "Price is per person — your total updates automatically with the group size."}
                </Typography.Text>
                <Divider style={{ margin: "10px 0" }} />
                <div style={TOTAL_BOX_STYLE}>
                  <Flex justify="space-between" align="center" gap={12} wrap>
                    <div>
                      <Typography.Text style={TOTAL_LABEL_STYLE}>
                        Total for {quoteTotalPax || 0} pax
                      </Typography.Text>
                      <div style={TOTAL_FORMULA_STYLE}>
                        {quoteTotalPax || 0} × {vnd(quoteUnitPrice)} per person
                      </div>
                    </div>
                    {quoteLoading && !quote ? (
                      <Spin size="small" />
                    ) : (
                      <Typography.Text
                        strong
                        style={{
                          ...TOTAL_VALUE_STYLE,
                          opacity: quoteLoading ? 0.55 : 1,
                        }}
                      >
                        {quoteTotalAmount > 0 ? vnd(quoteTotalAmount) : "—"}
                      </Typography.Text>
                    )}
                  </Flex>
                </div>
              </Card>
            </div>

            <div style={{ display: currentStep === 1 ? "block" : "none" }}>
              <Typography.Text strong style={{ display: "block", marginBottom: 12 }}>
                Step 2 of 3 · Contact & pickup
              </Typography.Text>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item
                    name="customerName"
                    label="Customer name"
                    rules={[{ required: true, message: "Customer name is required" }]}
                  >
                    <Input placeholder="Your full name" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    name="phone"
                    label="Phone"
                    rules={[
                      { required: true, message: "Phone is required" },
                      {
                        validator: (_, value: string) => {
                          const v = (value ?? "").trim();
                          if (!v) return Promise.resolve();
                          if (!/^\+[1-9]\d{6,14}$/.test(v)) {
                            return Promise.reject(
                              new Error("Select a country code and enter a valid phone number"),
                            );
                          }
                          return Promise.resolve();
                        },
                      },
                    ]}
                  >
                    <PhoneInput placeholder="Phone number" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item
                name="mail"
                label="Email"
                rules={[
                  { required: true, message: "Email is required" },
                  { type: "email", message: "Please enter a valid email address" },
                ]}
              >
                <Input placeholder="Your email" />
              </Form.Item>
              <Form.Item
                name="hotelName"
                label="Hotel"
                rules={[
                  {
                    required: true,
                    message: "Please pick a hotel from the list or type a new one",
                  },
                ]}
                required
              >
                <AutoComplete
                  options={Array.from(
                    new Set([
                      ...coordinates.map((c: any) => c.hotelName),
                      ...hotels.map((h: any) => h.name),
                    ]),
                  ).map((value) => ({ value }))}
                  filterOption={(input, option) =>
                    String(option?.value ?? "")
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                  onChange={(value) => {
                    const c = coordinates.find(
                      (x: any) =>
                        x.hotelName.toLowerCase() ===
                        String(value ?? "").trim().toLowerCase(),
                    );
                    if (c) {
                      bookingForm.setFieldsValue({
                        address: c.address,
                        latitude: c.latitude,
                        longitude: c.longitude,
                      });
                    } else {
                      const h = hotels.find(
                        (x: any) =>
                          x.name.toLowerCase() ===
                          String(value ?? "").trim().toLowerCase(),
                      );
                      bookingForm.setFieldsValue({
                        address: h?.address ?? undefined,
                        latitude: undefined,
                        longitude: undefined,
                      });
                    }
                  }}
                  placeholder="Type to search hotels, or enter a new one"
                />
              </Form.Item>
              <Form.Item
                name="address"
                label="Pickup address"
                rules={[{ required: true, message: "Address is required" }]}
              >
                <Input placeholder="Auto-filled when the hotel is picked from the list" />
              </Form.Item>
            </div>

            <div style={{ display: currentStep === 2 ? "block" : "none" }}>
              <Typography.Text strong style={{ display: "block", marginBottom: 12 }}>
                Step 3 of 3 · Review & payment
              </Typography.Text>
              {quote?.lateBooking ? (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message="Late booking — waiting list"
                  description={`This departure was sealed at ${quote.dispatchCutoffTime ?? "the dispatch cutoff"}. Your booking will wait on a waiting-list bus and we will email you when it is accepted or a seat is confirmed. If no seat is available, the booking can be cancelled.`}
                />
              ) : quote?.urgentBooking ? (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 12 }}
                  message="Urgent booking"
                  description={`This departure is close to the daily ${quote.dispatchCutoffTime ?? "dispatch"} cutoff. Please complete your booking now so we can arrange the bus and driver.`}
                />
              ) : null}
              {quote?.lateBooking && (
                <Form.Item
                  name="lateAcknowledged"
                  valuePropName="checked"
                  rules={[
                    {
                      validator: (_, value) =>
                        value
                          ? Promise.resolve()
                          : Promise.reject(
                              new Error(
                                "Please confirm that you understand this is a late booking.",
                              ),
                            ),
                    },
                  ]}
                >
                  <Checkbox>
                    I understand this is a late booking. The tour is not
                    confirmed until the travel agent accepts it by email.
                  </Checkbox>
                </Form.Item>
              )}
              <Descriptions
                size="small"
                column={2}
                bordered
                style={{ marginBottom: 12 }}
                items={[
                  {
                    key: "tour",
                    label: "Tour",
                    children: tour?.name ?? "—",
                    span: 2,
                  },
                  {
                    key: "date",
                    label: "Date",
                    children: watchedDate
                      ? watchedDate.format("DD MMM YYYY")
                      : "—",
                  },
                  {
                    key: "pax",
                    label: "Pax",
                    children: quote?.totalPax ?? watchedPax ?? 0,
                  },
                  {
                    key: "pickup",
                    label: "Pickup",
                    children: watchedHotel || "—",
                    span: 2,
                  },
                ]}
              />
              <Form.Item label="Payment method" style={{ marginBottom: 12 }}>
                <Radio.Group
                  value={payChoice}
                  onChange={(e) => {
                    const next = e.target.value as "paynow" | "paylater";
                    if (next === "paylater" && !user) {
                      message.info("Please sign in to use pay later.");
                      return;
                    }
                    setPayChoice(next);
                  }}
                >
                  <Radio.Button value="paynow" disabled={paypalEnabled === false}>
                    Pay now with PayPal
                  </Radio.Button>
                  <Radio.Button value="paylater" disabled={!user}>
                    Pay later
                  </Radio.Button>
                </Radio.Group>
                {!user ? (
                  <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
                    Guest checkout supports PayPal only. Sign in to pay later at the end of the tour.
                  </Typography.Text>
                ) : null}
              </Form.Item>
              <Card size="small" style={TOTAL_CARD_STYLE}>
                {quoteLoading ? (
                  <Spin size="small" />
                ) : (
                  <Flex justify="space-between" align="baseline">
                    <Typography.Text style={TOTAL_LABEL_STYLE}>
                      Total {quote?.totalPax ?? watchedPax ?? 0} pax
                    </Typography.Text>
                    <Typography.Text strong style={{ ...TOTAL_VALUE_STYLE, fontSize: 22 }}>
                      {vnd(quote?.totalAmount ?? 0)}
                    </Typography.Text>
                  </Flex>
                )}
                {payChoice === "paynow" && paypalEnabled && quote?.totalAmount ? (
                  <Typography.Text style={TOTAL_NOTE_STYLE}>
                    PayPal charges approximately {paypalCurrency}{" "}
                    {paypalUsd(quote.totalAmount, paypalRate)} (rate{" "}
                    {paypalRate.toLocaleString("en-US")} VND/{paypalCurrency}).
                  </Typography.Text>
                ) : null}
                {payChoice === "paynow" && paypalEnabled === false && (
                  <Typography.Text style={PRICE_WARN_STYLE}>
                    PayPal is not configured. Choose Pay later or contact us.
                  </Typography.Text>
                )}
                {!quoteLoading && !quote?.totalAmount && (
                  <Typography.Text style={PRICE_WARN_STYLE}>
                    Go back and check the date and pax so the total can be calculated.
                  </Typography.Text>
                )}
              </Card>
            </div>

            <Form.Item name="tourId" hidden>
              <Input />
            </Form.Item>
            <Form.Item name="latitude" hidden>
              <InputNumber />
            </Form.Item>
            <Form.Item name="longitude" hidden>
              <InputNumber />
            </Form.Item>
          </Form>
        )}
      </Modal>
    </div>
  );
}
