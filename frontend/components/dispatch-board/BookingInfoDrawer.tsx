"use client";

import { Descriptions, Drawer, Flex, Tag, Typography } from "antd";
import dayjs from "dayjs";
import type { BoardItem, BookingItem } from "./types";
import { isUnpaidPayPalBooking } from "@/lib/unpaid";

const { Text } = Typography;

function fmtDate(value?: string | null) {
  if (!value) return "—";
  const d = dayjs(value);
  return d.isValid() ? d.format("DD MMM YYYY") : String(value);
}

function fmtDateTime(value?: string | null) {
  if (!value) return "—";
  const d = dayjs(value);
  return d.isValid() ? d.format("DD MMM YYYY, HH:mm") : String(value);
}

function fmtMoney(value?: string | number | null, currency?: string | null) {
  if (value == null || value === "") return "—";
  return `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })} ${currency ?? ""}`.trim();
}

const BOOKING_STATUS_COLOR: Record<string, string> = {
  ASSIGNED: "green",
  PENDING: "gold",
  CANCELED: "red",
};

const PAYMENT_STATUS_COLOR: Record<string, string> = {
  PAID: "green",
  PENDING: "gold",
  REFUNDED: "blue",
};

export default function BookingInfoDrawer({
  booking,
  assignment,
  open,
  onClose,
}: {
  booking: BookingItem | null;
  assignment: BoardItem;
  open: boolean;
  onClose: () => void;
}) {
  const reference = booking?.bookingRef ?? booking?.confirmationCode ?? "—";
  const fromLabel =
    booking?.movedFromBus?.code ||
    booking?.movedFromBusCode ||
    booking?.movedFromBus?.vehicle?.plateNumber ||
    null;
  const tourName = booking?.tour?.name ?? booking?.tourName ?? assignment.tourName;
  const otaTourName =
    booking?.tour?.name &&
    booking?.tourName &&
    booking.tour.name !== booking.tourName
      ? booking.tourName
      : null;

  return (
    <Drawer
      rootClassName="booking-info-drawer"
      title={
        <Flex align="center" gap={8} wrap>
          <span>Booking info</span>
          <Tag color="blue" style={{ margin: 0 }}>
            {reference}
          </Tag>
        </Flex>
      }
      open={open && Boolean(booking)}
      onClose={onClose}
      size={420}
      destroyOnClose
    >
      {booking && (
        <Flex vertical gap={12}>
          <Flex gap={6} wrap align="center">
            <Tag
              color={BOOKING_STATUS_COLOR[booking.status ?? ""] ?? "default"}
              style={{ margin: 0 }}
            >
              {booking.status ?? "UNKNOWN"}
            </Tag>
            {isUnpaidPayPalBooking(booking) ? (
              <Tag color="orange" style={{ margin: 0 }}>
                UNPAID
              </Tag>
            ) : booking.payment ? (
              <Tag
                color={
                  PAYMENT_STATUS_COLOR[booking.payment ?? ""] ?? "default"
                }
                style={{ margin: 0 }}
              >
                {booking.payment}
              </Tag>
            ) : null}
            {booking.payLater && booking.payment === "PENDING" ? (
              <Tag color="gold" style={{ margin: 0 }}>
                PAY LATER
              </Tag>
            ) : null}
            {booking.channel && (
              <Tag style={{ margin: 0 }}>{booking.channel}</Tag>
            )}
            {booking.regionalBooking && (
              <Tag color="orange" style={{ margin: 0 }}>
                REGIONAL
              </Tag>
            )}
            {fromLabel && (
              <Tag color="red" style={{ margin: 0 }}>
                MOVED from {fromLabel}
              </Tag>
            )}
          </Flex>

          <Descriptions
            column={1}
            size="small"
            bordered
            items={[
              {
                key: "customer",
                label: "Customer",
                children: booking.customerName ?? "—",
              },
              {
                key: "phone",
                label: "Phone",
                children: booking.phone ? (
                  <a href={`tel:${booking.phone}`} draggable={false}>
                    {booking.phone}
                  </a>
                ) : (
                  "—"
                ),
              },
              {
                key: "mail",
                label: "Email",
                children: booking.mail ? (
                  <a href={`mailto:${booking.mail}`} draggable={false}>
                    {booking.mail}
                  </a>
                ) : (
                  "—"
                ),
              },
              {
                key: "hotel",
                label: "Hotel",
                children: booking.hotelName ?? "—",
              },
              {
                key: "address",
                label: "Address",
                children: booking.address ?? "—",
              },
              {
                key: "tour",
                label: "Tour",
                children: tourName ?? "—",
              },
              ...(otaTourName
                ? [
                    {
                      key: "otaTour",
                      label: "OTA tour",
                      children: otaTourName,
                    },
                  ]
                : []),
              {
                key: "tourType",
                label: "Tour type",
                children: (booking.tourType ?? booking.tour?.type ?? "—")
                  .toString()
                  .replace("_", " "),
              },
              {
                key: "date",
                label: "Date",
                children: fmtDate(booking.startingDate),
              },
              {
                key: "departure",
                label: "Departure",
                children: booking.departureTime ?? "—",
              },
              {
                key: "pax",
                label: "Pax",
                children: `${booking.totalPax ?? 0}${booking.paxDetail ? ` · ${booking.paxDetail}` : ""}`,
              },
              {
                key: "bus",
                label: "Bus",
                children: `${assignment.code ?? "—"} · ${assignment.status ?? ""}`,
              },
              {
                key: "guide",
                label: "Guide",
                children: assignment.guide?.name ?? "Unassigned",
              },
              {
                key: "driver",
                label: "Driver",
                children: assignment.driver?.name ?? "Unassigned",
              },
              ...(booking.totalAmount != null
                ? [
                    {
                      key: "total",
                      label: "Total",
                      children: fmtMoney(
                        booking.totalAmount,
                        booking.currency ?? "VND",
                      ),
                    },
                  ]
                : []),
              ...(booking.paymentMethod || booking.payLater != null
                ? [
                    {
                      key: "method",
                      label: "Method",
                      children:
                        booking.paymentMethod ??
                        (booking.payLater ? "Pay later" : "—"),
                    },
                  ]
                : []),
              ...(booking.paymentDueAt
                ? [
                    {
                      key: "due",
                      label: "Payment due",
                      children: fmtDateTime(booking.paymentDueAt),
                    },
                  ]
                : []),
              ...(booking.paymentCollectedAt
                ? [
                    {
                      key: "collected",
                      label: "Collected",
                      children: `${fmtDateTime(booking.paymentCollectedAt)}${booking.paymentCollectedByName ? ` · ${booking.paymentCollectedByName}` : ""}`,
                    },
                  ]
                : []),
              ...(booking.paymentConfirmedAt
                ? [
                    {
                      key: "confirmed",
                      label: "Confirmed",
                      children: `${fmtDateTime(booking.paymentConfirmedAt)}${booking.paymentConfirmedByName ? ` · ${booking.paymentConfirmedByName}` : ""}`,
                    },
                  ]
                : []),
              ...(booking.paymentNote
                ? [
                    {
                      key: "paymentNote",
                      label: "Payment note",
                      children: booking.paymentNote,
                    },
                  ]
                : []),
              ...(booking.isNoShow
                ? [
                    {
                      key: "noShow",
                      label: "No-show",
                      children: booking.noShowReason ?? "Yes",
                    },
                  ]
                : []),
              {
                key: "notes",
                label: "Note",
                children: booking.notes?.trim() || "—",
              },
              ...(fromLabel
                ? [
                    {
                      key: "movedFrom",
                      label: "Origin bus",
                      children: fromLabel,
                    },
                  ]
                : []),
              {
                key: "created",
                label: "Created",
                children: `${fmtDateTime(booking.createdAt)}${booking.createdWho ? ` · ${booking.createdWho}` : ""}`,
              },
              ...(booking.confirmationCode
                ? [
                    {
                      key: "confirmation",
                      label: "Confirmation",
                      children: booking.confirmationCode,
                    },
                  ]
                : []),
              ...(booking.source
                ? [
                    {
                      key: "source",
                      label: "Source",
                      children: booking.source,
                    },
                  ]
                : []),
            ]}
          />
          <Text type="secondary" style={{ fontSize: 11 }}>
            Bus: {assignment.code} · {assignment.tourName}
          </Text>
        </Flex>
      )}
    </Drawer>
  );
}
