"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Flex,
  List,
  message,
  Modal,
  Select,
  Progress,
  Popover,
  Popconfirm,
  Segmented,
  Space,
  Tag,
  Tooltip,
  Typography,
  theme as antdTheme,
} from "antd";
import {
  CalendarOutlined,
  CarOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  DollarOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  DownOutlined,
  InfoCircleOutlined,
  PhoneOutlined,
  PlusOutlined,
  PrinterOutlined,
  SafetyCertificateOutlined,
  LockOutlined,
  MailOutlined,
  SendOutlined,
  SwapOutlined,
  UndoOutlined,
  UpOutlined,
  UserOutlined,
} from "@ant-design/icons";
import type { CSSProperties, ReactNode } from "react";
import dayjs, { Dayjs } from "dayjs";
import type {
  BoardCrew,
  BoardItem,
  BookingItem,
  MoveTargetOption,
  TourMeta,
} from "./types";
import MarqueeText from "@/components/MarqueeText";
import BookingInfoDrawer from "./BookingInfoDrawer";
import { useTourMoney } from "./use-tour-money";
import { useApp } from "@/lib/app-context";
import { isUnpaidPayPalBooking } from "@/lib/unpaid";
import { hcmDateKey, hcmDayRangesOverlap, hcmDayValue } from "@/lib/hcm-date";
import {
  STATUS_COLORS,
  LEAVE_COLOR,
  assignmentStatusLabel,
  timeSlotColor,
  tourColor,
} from "./types";
import {
  driverSourceLabel,
  guideSourceLabel,
  isExternalProvider,
} from "./crew-source";

const { Text } = Typography;

// Module-level on purpose: a cross-bus drag starts in one card and drops in a
// different one, so a per-component ref cannot carry the id. dataTransfer alone
// is not enough either - getData() can come back empty at drop time (Safari,
// and some touch/pen paths), which made the whole board look inert.
let draggingBookingId: string | null = null;
// The drag checks capacity on the client too, so a drop is only offered when
// the target bus really has room for the dragged booking's pax.
let draggingFromAssignmentId: string | null = null;
let draggingPax: number | null = null;

export function getDraggingBookingId(): string | null {
  return draggingBookingId;
}

function readDraggedBookingId(e: React.DragEvent): string | null {
  return draggingBookingId ?? e.dataTransfer.getData("text/plain") ?? null;
}

function clearDraggedBooking() {
  draggingBookingId = null;
  draggingFromAssignmentId = null;
  draggingPax = null;
}

// Root coordinate (office/depot) used for geo-sorted pickup order.
const ROOT_COORD = { lat: 10.765555329583654, lng: 106.70405681003786 };

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bookingKm(lat?: number | null, lng?: number | null): string {
  if (lat == null || lng == null) return "—";
  const km = haversineKm(ROOT_COORD.lat, ROOT_COORD.lng, lat, lng);
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

function mapsHref(
  hotelName?: string | null,
  address?: string | null,
  lat?: number | null,
  lng?: number | null,
): string | null {
  if (lat != null && lng != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  const destination = [hotelName, address].filter(Boolean).join(", ");
  if (!destination) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

function whatsAppHref(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `84${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

function MapsLink({
  href,
  title,
  style,
  children,
}: {
  href: string | null;
  title?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  if (!href) return <span style={style}>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      title={title}
      style={{ ...style, textDecoration: "none", cursor: "pointer" }}
    >
      {children}
    </a>
  );
}

const GUIDE_FAILBACK = "#52c41a";
const DRIVER_FAILBACK = "#1677ff";
const GUIDE_COMPANY_COLOR = "#0caf7a";
const GUIDE_FREELANCE_COLOR = "#8a3ffc";
const BUSY_COLOR = "#fa8c16";
const HOLD_COLOR = "#eb2f96";
const DRIVER_PALETTE = ["#1677ff", "#13c2c2", "#fa8c16", "#eb2f96", "#722ed1", "#a0d911", "#f5222d"];

function boxStyle(color: string) {
  return {
    color,
    background: `${color}1a`,
    border: `${color}40`,
  };
}

function statusText(status?: string) {
  if (!status) return null;
  const color =
    status === "On duty"
      ? "#fa8c16"
      : status === "On leave"
        ? LEAVE_COLOR
        : status.startsWith("Busy")
          ? BUSY_COLOR
          : status.startsWith("Held")
            ? HOLD_COLOR
            : "#52c41a";
  return (
    <Text style={{ fontSize: 11, fontWeight: 600, color, whiteSpace: "nowrap" }}>
      {status}
    </Text>
  );
}

function optionLabel(option: {
  name?: string | null;
  attr?: string;
  color: string;
  status?: string;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: option.color,
          flex: "none",
        }}
      />
      <span>{option.name ?? "Unnamed"}</span>
      {option.attr && (
        <Text type="secondary" style={{ fontSize: 11 }}>
          {option.attr}
        </Text>
      )}
      {statusText(option.status)}
    </span>
  );
}

function PersonSelect({
  label,
  icon,
  boxColor,
  currentId,
  currentName,
  currentAttr,
  options,
  canEdit,
  onChange,
}: {
  label: string;
  icon: ReactNode;
  boxColor: string;
  currentId?: string | null;
  currentName?: string | null;
  currentAttr?: string | null;
  options: Array<{
    id: string;
    name?: string | null;
    color: string;
    attr?: string;
    plain?: string;
    isBusy?: boolean;
    busy?: boolean;
    busyText?: string | null;
    held?: boolean;
    holdText?: string | null;
    onLeave?: boolean;
    disabled?: boolean;
  }>;
  canEdit: boolean;
  onChange: (id: string | null) => void;
}) {
  const box = boxStyle(boxColor);
  // Show every crew member (including other providers' drivers) so the admin
  // can see who exists; date clashes and leave are disabled but visible.
  const visible = options;
  const selectOptions = visible.map((o) => {
    const status = o.onLeave
      ? "On leave"
      : o.held
        ? o.holdText ?? "Held"
        : o.busy
          ? o.busyText ?? "Busy"
          : o.id === currentId
            ? "On duty"
            : "Available";
    return {
      value: o.id,
      label: optionLabel({
        name: o.name,
        attr: o.attr,
        color: o.onLeave
          ? LEAVE_COLOR
          : o.held
            ? HOLD_COLOR
            : o.busy
              ? BUSY_COLOR
              : o.color,
        status,
      }),
      plain: [o.plain, o.attr, status].filter(Boolean).join(" "),
      disabled:
        o.onLeave === true ||
        o.disabled === true ||
        o.busy === true ||
        o.held === true,
    };
  });

  return (
    <div
      style={{
        flex: 1,
        minWidth: 180,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "5px 10px",
        background: box.background,
        borderRadius: 8,
        border: `1px solid ${box.border}`,
      }}
    >
      <span style={{ color: box.color, fontSize: 14, display: "inline-flex" }}>
        {icon}
      </span>
      <Text type="secondary" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
        {label}
      </Text>
      {canEdit ? (
        <Select
          size="middle"
          variant="borderless"
          showSearch
          allowClear
          style={{ flex: 1, minWidth: 0 }}
          popupMatchSelectWidth={false}
          dropdownClassName="board-crew-dropdown"
          dropdownStyle={{ minWidth: 380 }}
          placeholder={currentName ?? "Unassigned"}
          value={currentId ?? null}
          onChange={(id) => onChange((id as string | undefined) ?? null)}
          filterOption={(input, option) =>
            (option?.plain ?? "").toLowerCase().includes(input.toLowerCase())
          }
          labelRender={(props) => {
            if (!props.value) return null;
            const picked = visible.find((o) => o.id === props.value);
            if (!picked) return props.label;
            return (
              <MarqueeText>
                {optionLabel({
                  name: picked.name,
                  attr: picked.attr,
                  color: picked.onLeave ? LEAVE_COLOR : picked.color,
                })}
              </MarqueeText>
            );
          }}
          options={selectOptions}
        />
      ) : (
        <MarqueeText strong fill>
          <span>{currentName ?? "Unassigned"}</span>
          {currentName && currentAttr ? (
            <Text type="secondary" style={{ fontSize: 10, marginInlineStart: 6 }}>
              {currentAttr}
            </Text>
          ) : null}
        </MarqueeText>
      )}
      {(() => {
        const current = visible.find((o) => o.id === currentId);
        if (!current?.onLeave) return null;
        return (
          <Text
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: LEAVE_COLOR,
              background: `${LEAVE_COLOR}1a`,
              border: `1px solid ${LEAVE_COLOR}55`,
              borderRadius: 6,
              padding: "2px 6px",
              whiteSpace: "nowrap",
            }}
          >
            {current.attr}
          </Text>
        );
      })()}
    </div>
  );
}

interface BookingMoneyEntry {
  id: string;
  amount: number | string;
  note?: string | null;
  createdByName?: string | null;
  category?: { name?: string | null; flowType?: string | null } | null;
}

const fmtInfoVnd = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(n));

// INFO cell: separate icons for booking notes and collect/refund entries.
// Each icon only renders when its data exists; clicking opens its own popover.
// Money entries are loaded once per bus by the parent (useTourMoney).
function BookingInfoCell({
  booking: b,
  entries,
}: {
  booking: BookingItem;
  entries: BookingMoneyEntry[];
}) {
  const hasNote = !!b.notes?.trim();
  const hasMoney = entries.length > 0;

  // No note and no collect/refund -> render nothing at all (no empty icon).
  if (!hasNote && !hasMoney) {
    return null;
  }

  const collected = entries
    .filter((e) => e.category?.flowType === "COLLECT_MONEY")
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const refunded = entries
    .filter((e) => e.category?.flowType !== "COLLECT_MONEY")
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  return (
    <span className="board-info-icons">
      {hasNote && (
        <Popover
          trigger="click"
          placement="leftTop"
          title="Booking note"
          content={
            <div style={{ maxWidth: 280, minWidth: 200 }}>
              <Text style={{ fontSize: 12 }}>{b.notes?.trim()}</Text>
            </div>
          }
        >
          <span
            className="board-note-icon"
            aria-label="Booking note"
            title="Booking note"
          >
            <FileTextOutlined />
          </span>
        </Popover>
      )}
      {hasMoney && (
        <Popover
          trigger="click"
          placement="leftTop"
          title="Collect / Refund"
          content={
            <div style={{ maxWidth: 300, minWidth: 220 }}>
              {entries.map((e) => {
                const isCollect = e.category?.flowType === "COLLECT_MONEY";
                return (
                  <Flex
                    key={e.id}
                    justify="space-between"
                    align="center"
                    style={{ marginBottom: 4 }}
                  >
                    <span style={{ fontSize: 12, minWidth: 0 }}>
                      <Text style={{ fontSize: 12 }}>
                        {e.category?.name ?? "—"}
                      </Text>
                      {e.note ? (
                        <Text type="secondary" style={{ fontSize: 11 }}>
                          {" "}
                          · {e.note}
                        </Text>
                      ) : null}
                      {e.createdByName ? (
                        <Text type="secondary" style={{ fontSize: 11 }}>
                          {" "}
                          ({e.createdByName})
                        </Text>
                      ) : null}
                    </span>
                    <Text
                      strong
                      style={{
                        fontSize: 12,
                        color: isCollect ? "#0f766e" : "#b91c1c",
                        whiteSpace: "nowrap",
                        marginLeft: 8,
                      }}
                    >
                      {isCollect ? "+" : "-"}
                      {fmtInfoVnd(Number(e.amount) || 0)}
                    </Text>
                  </Flex>
                );
              })}
              <Flex
                justify="space-between"
                style={{
                  borderTop: "1px solid #f0f0f0",
                  paddingTop: 6,
                  marginTop: 6,
                }}
              >
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Collected:{" "}
                  <Text strong style={{ color: "#0f766e", fontSize: 11 }}>
                    {fmtInfoVnd(collected)}
                  </Text>
                </Text>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Refunded:{" "}
                  <Text strong style={{ color: "#b91c1c", fontSize: 11 }}>
                    {fmtInfoVnd(refunded)}
                  </Text>
                </Text>
              </Flex>
            </div>
          }
        >
          <span
            className="board-money-icon"
            aria-label="Collect or refund"
            title="Collect / Refund"
          >
            <DollarOutlined />
          </span>
        </Popover>
      )}
    </span>
  );
}

// Shared across cards: a row dragged from the regional (REGIONAL) section
// may be dropped onto a bus with free seats.
let draggingFromRegional = false;

export default function BoardCard({
  assignment: a,
  index,
  meta,
  today,
  confirming,
  canConfirm,
  recallCutoff = "06:00",
  dispatchOpenTime = "12:00",
  dispatchCutoffTime = "21:00",
  dispatchWindowEnabled = true,
  readOnly,
  sealed,
  moneyRefreshKey,
  onConfirm,
  onDispatch,
  dispatching,
  recalling,
  onRecall,
  onMoveBooking,
  onCreateNewBus,
  getMoveTargets,
  getMergeTargets,
  onMergeBus,
  onRestoreMovedBookings,
  onTemplate,
  onVerify,
  onReject,
  onAdditions,
  onPartnerHandoff,
  onPartnerReturn,
  crew,
  onCrewChange,
  reminderModeSavingId,
  reminderSendingId,
  onReminderModeChange,
  onSendReminder,
}: {
  assignment: BoardItem;
  index: number;
  meta: TourMeta;
  today: Dayjs;
  confirming: boolean;
  canConfirm: boolean;
  recallCutoff?: string;
  dispatchOpenTime?: string;
  dispatchCutoffTime?: string;
  dispatchWindowEnabled?: boolean;
  readOnly?: boolean;
  sealed?: boolean;
  moneyRefreshKey?: number;
  onConfirm: (assignment: BoardItem) => void;
  onDispatch: (assignment: BoardItem) => void;
  dispatching: boolean;
  recalling: boolean;
  onRecall: (assignment: BoardItem) => void;
  onMoveBooking: (
    bookingId: string,
    toAssignmentId: string,
    beforeBookingId?: string | null,
    position?: "before" | "after",
  ) => void;
  onCreateNewBus?: (bookingId: string) => void;
  getMoveTargets?: (
    booking: BookingItem,
    source: BoardItem,
  ) => MoveTargetOption[];
  getMergeTargets?: (source: BoardItem) => MoveTargetOption[];
  onMergeBus?: (sourceId: string, targetId: string) => void;
  onRestoreMovedBookings?: (
    assignmentId: string,
    sourceCode: string,
    batchId?: string,
  ) => void;
  onTemplate?: (assignment: BoardItem) => void;
  onVerify?: (assignment: BoardItem) => void;
  onReject?: (assignment: BoardItem) => void;
  onAdditions?: (assignment: BoardItem) => void;
  onPartnerHandoff?: (assignment: BoardItem) => void;
  onPartnerReturn?: (assignment: BoardItem) => void;
  crew?: BoardCrew;
  onCrewChange?: (
    assignment: BoardItem,
    field: "guideId",
    userId: string | null,
  ) => void;
  reminderModeSavingId?: string | null;
  reminderSendingId?: string | null;
  onReminderModeChange?: (
    assignment: BoardItem,
    mode: "AUTO" | "MANUAL",
  ) => void;
  onSendReminder?: (assignment: BoardItem) => void;
}) {
  const { token } = antdTheme.useToken();
  const { user } = useApp();
  const isAdmin = user?.role === "ADMIN";
  // Load the trip's money sheet once per bus so the INFO icon can be shown
  // only for bookings that actually have a note or a collect/refund entry.
  const { money } = useTourMoney(a.id, moneyRefreshKey);
  const moneyByBooking = useMemo(() => {
    const map = new Map<string, BookingMoneyEntry[]>();
    for (const row of money?.rows ?? []) {
      if (!row.bookingId) continue;
      const arr = map.get(row.bookingId) ?? [];
      arr.push({
        id: row.id,
        amount: row.amount,
        note: row.note,
        createdByName: row.createdByName,
        category: row.category
          ? { name: row.category.name, flowType: row.category.flowType }
          : null,
      });
      map.set(row.bookingId, arr);
    }
    return map;
  }, [money]);
  const [dragOver, setDragOver] = useState(false);
  const [moveTargetBookingId, setMoveTargetBookingId] = useState<string | null>(
    null,
  );
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [restoreMovedModalOpen, setRestoreMovedModalOpen] = useState(false);
  const [infoBooking, setInfoBooking] = useState<BookingItem | null>(null);
  // The insertion position is shown (above/below the hovered row) instead of
  // highlighting the whole row, which was misleading - it looked like that
  // booking would be replaced. rowId + pos live in one state so they can
  // never drift apart.
  const [dropTarget, setDropTarget] = useState<{
    rowId: string;
    pos: "before" | "after";
  } | null>(null);
  // dragenter/dragleave fire again for every child element the pointer
  // crosses, so a naive onDragLeave={() => setDragOver(false)} flickers the
  // highlight off mid-drag. Count enters/leaves and only clear at zero.
  const dragDepth = useRef(0);
  const { color, accent } = meta;
  // The backend pools every bus at 12 pax even when the assigned vehicle is
  // bigger, so the UI must show the same effective capacity.
  const capacity = Math.min(a.vehicle?.capacity ?? 12, 12);
  const paxOnBus = (a.bookings ?? []).reduce(
    (sum, b) => sum + (b.totalPax ?? 0),
    0,
  );
  const totalPax = paxOnBus;
  const isFull = totalPax >= capacity;
  const reminderEligible = (a.bookings ?? []).filter(
    (b) =>
      (b.channel === "WEBSITE" || b.channel === "MANUAL") &&
      Boolean((b.mail ?? "").trim()),
  ).length;
  const isToday = hcmDateKey(a.startDate) === hcmDateKey(new Date());
  // A bus can only be dispatched in the 12:00–cutoff window on the day BEFORE
  // departure, in HCM time, in both Manual and Auto mode. There is no ADMIN
  // exemption for the window, and a trip that starts today can no longer be
  // dispatched.
  const dispatchDayMs = hcmDayValue(a.startDate) - 24 * 60 * 60 * 1000;
  const [windowOpenHour, windowOpenMinute] = dispatchOpenTime
    .split(":")
    .map(Number);
  const [windowCloseHour, windowCloseMinute] = dispatchCutoffTime
    .split(":")
    .map(Number);
  const toHcmTimestamp = (dayMs: number, hour: number, minute: number) =>
    dayMs + (hour - 7) * 60 * 60 * 1000 + minute * 60 * 1000;
  const windowOpensAt = toHcmTimestamp(
    dispatchDayMs,
    windowOpenHour || 0,
    windowOpenMinute || 0,
  );
  const windowClosesAt = toHcmTimestamp(
    dispatchDayMs,
    windowCloseHour || 0,
    windowCloseMinute || 0,
  );
  const nowMs = Date.now();
  const canDispatchWindow =
    !dispatchWindowEnabled ||
    (nowMs >= windowOpensAt && nowMs <= windowClosesAt);
  const [recallHours, recallMinutes] = recallCutoff.split(":").map(Number);
  const recallLocked =
    Date.now() >
    toHcmTimestamp(
      hcmDayValue(a.startDate),
      recallHours || 0,
      recallMinutes || 0,
    );
  const isEven = index % 2 === 0;
  const tint = isEven ? `${accent}12` : `${accent}1c`;
  const tintStrong = `${accent}2e`;
  const border = `${accent}59`;
  const day = a.startDate ? dayjs(a.startDate).format("DD MMM YYYY") : "—";
  const isRejected = a.tourReport?.status === "REJECTED";
  const procStatus = isRejected ? "REJECTED" : a.status;
  const procColor = isRejected ? "red" : STATUS_COLORS[a.status];
  const isOutsourced =
    a.executionMode === "OUTSOURCED_PARTNER" ||
    a.partnerStatus === "HANDED_OFF";
  const isDriverOnly =
    !isOutsourced && a.executionMode === "COMPANY_DRIVER_ONLY";
  const needsGuide = !isOutsourced && !isDriverOnly;
  const guideAwaitingConfirmation =
    needsGuide &&
    !!a.guide?.id &&
    !a.guideDeclinedAt &&
    a.guide?.guideProfile?.type === "FREELANCE" &&
    !a.guideConfirmedAt;
  // A trip that has already ended (endDate < today) counts as done: it cannot
  // be dragged/dropped, even if someone forgot to press Complete so the status
  // is still PENDING.
  const isPastTour = hcmDayValue(a.endDate) < hcmDayValue(new Date());
  const isRegional = a.status === "REGIONAL";
  const interactive =
    canConfirm &&
    !isOutsourced &&
    a.status !== "COMPLETED" &&
    a.status !== "CANCELED" &&
    a.status !== "REGIONAL" &&
    !isPastTour;
  // Regional buses follow the same board layout but stay visually distinct
  // and cannot be dispatched; their bookings can be dragged to real buses.
  // They are not sortable inside their own bus, so use a separate drag flag.
  const canDragRow =
    interactive || (isRegional && canConfirm && !isPastTour);
  const canAcceptDrop = () => {
    if (
      !canConfirm ||
      isOutsourced ||
      isRegional ||
      a.status === "COMPLETED" ||
      a.status === "CANCELED" ||
      isPastTour
    ) {
      return false;
    }
    // Same-bus drag only reorders the existing seats; a cross-bus drag must fit
    // inside this bus's free seats. The backend repeats this check (TARGET_FULL).
    const sameBus = draggingFromAssignmentId === a.id;
    if (!sameBus && totalPax + (draggingPax ?? 0) > capacity) return false;
    return !sealed || draggingFromRegional;
  };
  // Regional cards use their region's own accent colour (falls back to teal).
  const regionAccent = a.regionColor || "#14b8a6";
  const cardAccent = isRegional ? regionAccent : accent;
  const cardTint = isRegional ? `${regionAccent}12` : tint;
  const cardTintStrong = isRegional ? `${regionAccent}2e` : tintStrong;
  const cardBorder = isRegional ? `${regionAccent}80` : border;
  const regionalBusLabel = a.code.split(" — ")[0];
  const hasMovedBooking =
    a.bookings?.some((b) => b.movedFromBus || b.movedFromBusCode) ?? false;
  const hasRegionalPlacement =
    a.bookings?.some(
      (b) => b.regionalBooking && (b.movedFromBus || b.movedFromBusCode),
    ) ?? false;
  const movedAccent = hasRegionalPlacement ? "#faad14" : "#ff4d4f";

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth.current = 0;
      setDragOver(false);
      setDropTarget(null);
      if (!canAcceptDrop()) return;
      const bookingId = readDraggedBookingId(e);
      clearDraggedBooking();
      draggingFromRegional = false;
      if (!bookingId) {
        message.error("Could not read the dragged assignment - try again");
        return;
      }
      onMoveBooking(bookingId, a.id, null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [interactive, isRegional, sealed, onMoveBooking, a.id],
  );

  const handleRowDrop = useCallback(
    (e: React.DragEvent, beforeBookingId: string) => {
      e.preventDefault();
      e.stopPropagation();
      dragDepth.current = 0;
      setDragOver(false);
      const pos = dropTarget?.rowId === beforeBookingId ? dropTarget.pos : null;
      setDropTarget(null);
      if (!canAcceptDrop()) return;
      const bookingId = readDraggedBookingId(e);
      clearDraggedBooking();
      if (!bookingId) {
        message.error("Could not read the dragged assignment - try again");
        return;
      }
      if (bookingId === beforeBookingId) return;
      onMoveBooking(bookingId, a.id, beforeBookingId, pos ?? "before");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [interactive, isRegional, sealed, onMoveBooking, a.id, dropTarget],
  );

  /** Arrow button: move a booking up/down one slot within the same bus. */
  const nudge = useCallback(
    (bookingId: string, dir: "up" | "down") => {
      if (!interactive || isRegional) return;
      const ids = (a.bookings ?? []).map((b) => b.id);
      const at = ids.indexOf(bookingId);
      if (at === -1) return;
      if (dir === "up") {
        if (at === 0) return;
        onMoveBooking(bookingId, a.id, ids[at - 1], "before");
      } else {
        if (at === ids.length - 1) return;
        onMoveBooking(bookingId, a.id, ids[at + 1], "after");
      }
    },
    [interactive, isRegional, onMoveBooking, a.id, a.bookings],
  );

  /** The top/bottom half of the row decides whether to insert before or after. */
  const rowDropPos = (e: React.DragEvent): "before" | "after" => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? "before" : "after";
  };

  const driverProviderColors = useMemo(() => {
    const map: Record<string, string> = {};
    const names = Array.from(
      new Set(
        (crew?.drivers ?? [])
          .map((d) => d.provider?.name)
          .filter((n): n is string => !!n),
      ),
    ).sort();
    names.forEach((n, i) => {
      map[n] = DRIVER_PALETTE[i % DRIVER_PALETTE.length];
    });
    return map;
  }, [crew]);

  // A guide/driver whose leave overlaps this trip's running dates → own colour.
  const onLeaveForDate = useCallback(
    (leaves?: BoardCrew["guides"][number]["leaves"]): string | null => {
      if (!leaves?.length) return null;
      const hit = leaves.find((l) =>
        hcmDayRangesOverlap(
          a.startDate,
          a.endDate,
          l.startDate,
          l.endDate,
        ),
      );
      return hit
        ? `${dayjs(hit.startDate).format("DD MMM")} → ${dayjs(hit.endDate).format("DD MMM")} (${hit.status})`
        : null;
    },
    [a.startDate, a.endDate],
  );

  /**
   * Busy means an overlapping ACTIVE trip on this card's dates, not "has any
   * future trip". A provider driver assigned to another date must still be
   * selectable and visible here.
   */
  const busyTripForDate = useCallback(
    (assignments?: BoardCrew["guides"][number]["assignments"]) => {
      if (!assignments?.length) return null;
      const hit = assignments.find((trip) => {
        if (trip.id === a.id) return false;
        if (trip.status === "CANCELED") return false;
        return hcmDayRangesOverlap(
          a.startDate,
          a.endDate,
          trip.startDate,
          trip.endDate,
        );
      });
      return hit ?? null;
    },
    [a.startDate, a.endDate, a.id],
  );

  /** A manager hold overlapping this card's dates blocks assignment. */
  const holdForDate = useCallback(
    (holds?: BoardCrew["guides"][number]["holds"]) => {
      if (!holds?.length) return null;
      const hit = holds.find((hold) =>
        hcmDayRangesOverlap(
          a.startDate,
          a.endDate,
          hold.startDate,
          hold.endDate,
        ),
      );
      return hit ?? null;
    },
    [a.startDate, a.endDate],
  );

  const guidMembers = useMemo(
    () =>
      (crew?.guides ?? []).map((g) => {
        const leaveText = onLeaveForDate(g.leaves);
        const onLeave = !!leaveText;
        const busyTrip = busyTripForDate(g.assignments);
        const busy = !!busyTrip;
        const busyText = busyTrip
          ? `Busy ${busyTrip.code ?? "trip"}`
          : null;
        const hold = holdForDate(g.holds);
        const held = !!hold;
        const holdText = hold
          ? `Held ${dayjs(hold.startDate).format("DD MMM")} → ${dayjs(hold.endDate).format("DD MMM")}`
          : null;
        const base =
          guideSourceLabel({ guideProfile: { type: g.type } }) ??
          (g.type === "OFFICIAL" ? "Company" : "Freelance");
        const attr = onLeave ? `On leave ${leaveText}` : base;
        return {
          ...g,
          color: onLeave
            ? LEAVE_COLOR
            : held
              ? HOLD_COLOR
              : busy
                ? BUSY_COLOR
                : g.type === "OFFICIAL"
                  ? GUIDE_COMPANY_COLOR
                  : GUIDE_FREELANCE_COLOR,
          attr,
          plain: [
            g.name,
            attr,
            holdText,
            busyText,
            onLeave ? "On leave" : "",
          ]
            .filter(Boolean)
            .join(" "),
          isBusy: busy || (g.assignments ? false : !!g.isBusy),
          busy,
          busyText,
          held,
          holdText,
          onLeave,
          disabled: onLeave || busy || held,
        };
      }),
    [crew, onLeaveForDate, busyTripForDate, holdForDate],
  );

  const currentGuide = guidMembers.find((g) => g.id === a.guide?.id);
  const guideBoxColor = currentGuide?.color ?? GUIDE_FAILBACK;
  const driverProvider = a.driver?.provider;
  const driverProviderExternal = isExternalProvider(driverProvider);
  const driverIsExternal = driverProviderExternal || a.provider?.isCompany === false;
  const driverProviderCompany = driverProvider?.isCompany === true;
  const hasProvider = Boolean(a.providerId);
  const providerLabel =
    a.provider?.name ??
    (driverProviderExternal
      ? driverProvider?.name
      : driverProviderCompany
        ? "Company fleet"
        : "Unassigned");
  const providerBoxColor =
    a.provider?.isCompany === false
      ? (driverProviderColors[a.provider?.name ?? ""] ?? DRIVER_FAILBACK)
      : hasProvider || driverProviderCompany
        ? token.colorPrimary
        : token.colorTextSecondary;
  const providerBorder = `${providerBoxColor}55`;
  const providerBackground = `${providerBoxColor}14`;
  const driverBoxColor = isExternalProvider(a.driver?.provider)
    ? (driverProviderColors[a.driver?.provider?.name ?? ""] ?? DRIVER_FAILBACK)
    : token.colorPrimary;
  const driverBorder = `${driverBoxColor}55`;
  const driverBackground = `${driverBoxColor}14`;
  const currentGuideSource = guideSourceLabel(a.guide);
  const currentDriverSource = driverSourceLabel(a.driver, a.provider);

  const activeBookings = a.bookings?.filter((b) => b.status !== "CANCELED") ?? [];
  const movedOriginGroups = (() => {
    const map = new Map<
      string,
      {
        key: string;
        batchId: string | null;
        code: string;
        bookings: number;
        pax: number;
        tours: Set<string>;
      }
    >();
    for (const b of activeBookings) {
      const rawCode = (b.movedFromBus?.code || b.movedFromBusCode || "").trim();
      const batchId = (b.movedBatchId ?? "").trim() || null;
      if (!rawCode && !batchId) continue;
      const code = rawCode || "Moved bus";
      const key = batchId ? `batch:${batchId}` : `code:${rawCode}`;
      const group = map.get(key) ?? {
        key,
        batchId,
        code,
        bookings: 0,
        pax: 0,
        tours: new Set<string>(),
      };
      group.bookings += 1;
      group.pax += b.totalPax ?? 0;
      const tour = b.tourName ?? a.tourName;
      if (tour) group.tours.add(tour);
      map.set(key, group);
    }
    return [...map.values()].sort((x, y) => y.pax - x.pax);
  })();
  const movedBookingCount = movedOriginGroups.reduce(
    (sum, group) => sum + group.bookings,
    0,
  );
  const busTourNames = Array.from(
    new Set(
      activeBookings
        .map((b) => b.tourName ?? a.tourName)
        .filter((name): name is string => Boolean(name)),
    ),
  );
  const mixedTours = busTourNames.length > 1;

  const providerStatus = ((): ReactNode => {
    if (isOutsourced) {
      return (
        <Tag color="purple" style={{ margin: 0, fontSize: 10 }}>
          Outsourced partner
        </Tag>
      );
    }
    const status = a.providerRequestStatus;
    if (status === "ASSIGNED") {
      return (
        <Tag color="green" style={{ margin: 0, fontSize: 10 }}>
          Confirmed by provider
        </Tag>
      );
    }
    if (status === "DECLINED" || status === "EXPIRED" || status === "CANCELLED") {
      return (
        <Tooltip title={status.charAt(0) + status.slice(1).toLowerCase()}>
          <Tag color="red" style={{ margin: 0, fontSize: 10 }}>
            Provider not available
          </Tag>
        </Tooltip>
      );
    }
    if (status === "REQUESTED" || status === "VIEWED") {
      const deadline = a.providerDeadline
        ? ` Deadline ${dayjs(a.providerDeadline).format("DD MMM HH:mm")}.`
        : "";
      return (
        <Tooltip title={`Waiting for the provider to confirm driver and vehicle.${deadline}`}>
          <Tag color="orange" style={{ margin: 0, fontSize: 10 }}>
            Awaiting provider confirmation
          </Tag>
        </Tooltip>
      );
    }
    if (hasProvider || driverProviderExternal) {
      return (
        <Tag color="blue" style={{ margin: 0, fontSize: 10 }}>
          {status && status !== "NOT_REQUIRED"
            ? status.replace(/_/g, " ")
            : "Chosen at dispatch"}
        </Tag>
      );
    }
    if (status && status !== "NOT_REQUIRED") {
      return (
        <Tag color="orange" style={{ margin: 0, fontSize: 10 }}>
          {status.replace(/_/g, " ")}
        </Tag>
      );
    }
    if (driverProviderCompany || a.provider?.isCompany === true) {
      return (
        <Tag color="blue" style={{ margin: 0, fontSize: 10 }}>
          Company provider
        </Tag>
      );
    }
    return (
      <Tooltip title="An external provider is chosen when Dispatch opens at 12:00 HCM on the day before departure.">
        <Tag color="gold" style={{ margin: 0, fontSize: 10 }}>
          Not chosen at dispatch
        </Tag>
      </Tooltip>
    );
  })();

  return (
    <Card
      size="small"
      // A card that can't accept a drop used to fail silently - the browser
      // just showed the "not allowed" cursor. Say why instead.
      title={
        readOnly || isRegional ? undefined : sealed ? (
          <Text type="secondary" style={{ fontSize: 11 }}>
            <LockOutlined style={{ fontSize: 10 }} /> This board is read-only
          </Text>
        ) : !canConfirm ? (
          <Text type="secondary" style={{ fontSize: 11 }}>
            You do not have permission to move bookings
          </Text>
        ) : isPastTour ? (
          <Text type="secondary" style={{ fontSize: 11 }}>
            This trip has already run - assignments cannot be changed
          </Text>
        ) : a.status === "COMPLETED" || a.status === "CANCELED" ? (
          <Text type="secondary" style={{ fontSize: 11 }}>
            <LockOutlined style={{ fontSize: 10 }} /> This bus is closed, no
            one can change anymore
          </Text>
        ) : undefined
      }
      onDragEnter={(e) => {
        if (!canAcceptDrop()) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragOver(true);
      }}
      onDragOver={(e) => {
        if (!canAcceptDrop()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragOver(true);
      }}
      onDragLeave={() => {
        if (!canAcceptDrop()) return;
        dragDepth.current -= 1;
        if (dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragOver(false);
        }
      }}
      onDrop={handleDrop}
      style={{
        marginBottom: 12,
        borderRadius: 12,
        border: `1px solid ${dragOver ? cardAccent : cardBorder}`,
        borderLeft: `4px solid ${
          isRegional
            ? regionAccent
            : isToday
              ? "#ff4d4f"
              : hasMovedBooking
                ? movedAccent
                : cardAccent
        }`,
        background: dragOver ? `${cardAccent}26` : cardTint,
        boxShadow: isRegional
          ? `0 0 0 2px ${regionAccent}33, 0 2px 6px ${regionAccent}22`
          : hasMovedBooking
            ? hasRegionalPlacement
              ? "0 0 0 2px rgba(250, 173, 20, 0.5), 0 2px 6px rgba(250, 173, 20, 0.25)"
              : "0 0 0 2px rgba(255, 77, 79, 0.5), 0 2px 6px rgba(255, 77, 79, 0.25)"
            : dragOver
              ? `0 0 0 2px ${cardAccent}40`
              : `0 2px 6px ${cardAccent}22`,
        transition: "box-shadow 0.15s ease, background 0.15s ease",
        position: "relative",
      }}
    >
      {/* Corner seals, flush in the top-right curve of the card (matches
          its 12px radius). SEALED = trip immutable; PAID = Accounting
          exported this bus in a payment period for the crew date range. */}
      {(a.status === "COMPLETED" ||
        (a.paymentLines && a.paymentLines.length > 0)) && (
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            zIndex: 3,
            display: "flex",
            alignItems: "flex-start",
          }}
        >
          {a.paymentLines && a.paymentLines.length > 0 && (
            <Tooltip
              title={`Paid in period(s): ${a.paymentLines
                .map(
                  (l) =>
                    `${l.payableTo?.name ?? "—"} · ${new Date(l.tourDate).toLocaleDateString("vi-VN")}`,
                )
                .join(" · ")}`}
            >
              <Tag
                icon={<CheckCircleOutlined />}
                style={{
                  margin: 0,
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: 11,
                  letterSpacing: 1.5,
                  padding: "4px 12px",
                  border: "none",
                  borderRadius:
                    a.status === "COMPLETED" ? "0 0 0 8px" : "0 12px 0 8px",
                  background:
                    "linear-gradient(135deg, #52c41a 0%, #135200 100%)",
                  boxShadow: "0 2px 6px rgba(19, 82, 0, 0.45)",
                }}
              >
                PAID
              </Tag>
            </Tooltip>
          )}
          {a.status === "COMPLETED" && (
            <Tooltip title="Sealed — trip completed and money locked. No further changes allowed.">
              <Tag
                icon={<LockOutlined />}
                style={{
                  margin: 0,
                  color: "#fff",
                  fontWeight: 800,
                  fontSize: 11,
                  letterSpacing: 1.5,
                  padding: "4px 12px",
                  border: "none",
                  borderRadius: "0 12px 0 8px",
                  background:
                    "linear-gradient(135deg, #f5222d 0%, #a8071a 100%)",
                  boxShadow: "0 2px 6px rgba(168, 7, 26, 0.45)",
                }}
              >
                SEALED
              </Tag>
            </Tooltip>
          )}
        </div>
      )}

      <div
        className="board-card-heading"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 10,
          padding: "8px 12px",
          background: `linear-gradient(90deg, ${cardAccent}38 0%, ${cardAccent}14 100%)`,
          border: `1px solid ${cardBorder}`,
          borderRadius: 8,
          flexWrap: "wrap",
        }}
      >
        {isRegional && (
          <Tooltip title="Regional booking — handled from the region table. Place it on a matching in-time bus with free seats when ready.">
            <Tag color="gold" style={{ margin: 0, fontWeight: 700 }}>
              REGION
            </Tag>
          </Tooltip>
        )}
        <Tag
          className="board-card-code"
          color={isRegional ? undefined : color}
          title={a.code}
          style={{
            margin: 0,
            fontWeight: 600,
            maxWidth: "100%",
            whiteSpace: "normal",
            overflowWrap: "anywhere",
            ...(isRegional
              ? {
                  color: regionAccent,
                  background: `${regionAccent}12`,
                  borderColor: `${regionAccent}55`,
                }
              : {}),
          }}
        >
          {isRegional ? regionalBusLabel : a.code}
        </Tag>
        {(() => {
          const time = (a.departureTime ?? "").trim();
          const label = time || "No time";
          const highlight = time ? timeSlotColor(time) : "#8c8c8c";
          return (
            <Tag
              className="board-card-time"
              icon={<ClockCircleOutlined />}
              title={`Departure time: ${label}`}
              style={{
                margin: 0,
                fontWeight: 800,
                color: "#fff",
                background: highlight,
                borderColor: highlight,
                boxShadow: `0 0 0 2px ${highlight}33, 0 2px 7px ${highlight}66`,
                letterSpacing: 0.3,
              }}
            >
              {label}
            </Tag>
          );
        })()}
        {a.vehicle?.plateNumber && (
          <Tag
            className="board-card-plate"
            icon={<CarOutlined />}
            color="default"
            style={{ margin: 0, fontWeight: 600 }}
          >
            {a.vehicle.plateNumber}
          </Tag>
        )}
        <span
          className={`board-card-tour${isRegional ? " board-card-regional-tour" : ""}`}
          title={a.tourName}
          style={{
            flex: "1 1 200px",
            minWidth: 0,
            maxWidth: "100%",
            background: `${cardAccent}14`,
            borderLeft: `3px solid ${cardAccent}`,
            borderRadius: 6,
            padding: "2px 10px",
          }}
        >
          {mixedTours ? (
            <Flex wrap gap={4}>
              {busTourNames.map((name) => {
                const color = tourColor(name);
                return (
                  <Tag
                    key={name}
                    style={{
                      margin: 0,
                      color,
                      background: `${color}18`,
                      borderColor: `${color}66`,
                      fontWeight: 700,
                      fontSize: 11,
                      whiteSpace: "normal",
                      lineHeight: 1.35,
                    }}
                  >
                    {name}
                  </Tag>
                );
              })}
            </Flex>
          ) : (
            <Text
              strong
              style={{
                display: "block",
                fontSize: 14,
                lineHeight: 1.3,
                whiteSpace: "normal",
                overflow: "visible",
                textOverflow: "clip",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              {a.tourName}
            </Text>
          )}
        </span>
        {isToday && (
          <Tag
            className="board-card-today"
            color="red"
            style={{ fontSize: 10, margin: 0 }}
          >
            Today
          </Tag>
        )}
        {onTemplate && (
          <Tooltip title="Print the tour manifest (stamp for year-end audit)">
            <Button
              className="board-card-print"
              type="text"
              size="small"
              icon={<PrinterOutlined />}
              style={{ margin: 0, height: 28, width: 28 }}
              onClick={() => onTemplate(a)}
            />
          </Tooltip>
        )}
        <Tag
          className="board-card-pax"
          color={isRegional ? undefined : color === "blue" ? "geekblue" : "magenta"}
          style={{
            margin: 0,
            ...(isRegional
              ? {
                  color: regionAccent,
                  background: `${regionAccent}12`,
                  borderColor: `${regionAccent}55`,
                }
              : {}),
          }}
        >
          {totalPax}/{capacity} pax
        </Tag>
        <Tag
          className="board-card-status"
          color={procColor ?? "default"}
          style={{ fontSize: 10, margin: 0 }}
        >
          {assignmentStatusLabel(procStatus)}
        </Tag>
      </div>

      {/* Verification + money tags below the tour name: no box, just the tags. */}
      {(a.tourReport?.status === "VERIFIED" ||
        a.tourReport?.status === "REJECTED" ||
        a.tourReport?.moneyVerifiedAt ||
        (a.paymentLines && a.paymentLines.length > 0)) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 10,
          }}
        >
          {a.tourReport?.status === "VERIFIED" && a.reportVerifier?.name && (
            <Tag
              icon={<SafetyCertificateOutlined />}
              color="success"
              style={{ margin: 0, fontWeight: 600 }}
            >
              Verified by {a.reportVerifier.name}
            </Tag>
          )}
          {a.tourReport?.status === "REJECTED" && (
            <Tag color="error" style={{ margin: 0, fontWeight: 600 }}>
              Need to verify again
            </Tag>
          )}
          {/* Watermark Accounting: money locked = no longer editable.
              Exported period = already paid, gone from the queue entirely. */}
          {a.tourReport?.moneyVerifiedAt && (
            <Tooltip
              title={
                a.tourReport.moneyVerifiedByName
                  ? `Money locked by ${a.tourReport.moneyVerifiedByName} — ${new Date(
                      a.tourReport.moneyVerifiedAt,
                    ).toLocaleDateString("vi-VN")}. Amounts are now immutable.`
                  : "Money locked by Accounting — amounts are now immutable."
              }
            >
              <Tag
                icon={<LockOutlined />}
                color="purple"
                style={{ margin: 0, fontWeight: 600 }}
              >
                Money locked
              </Tag>
            </Tooltip>
          )}
          {a.tourReport?.moneyVerifiedAt && a.tourReport.netAmount != null && (
            <Tag
              color={
                Number(a.tourReport.netAmount) > 0 ? "orange" : "blue"
              }
              style={{ margin: 0, fontSize: 10, fontWeight: 600 }}
            >
              {Number(a.tourReport.netAmount) > 0
                ? "Guide/Driver pays company"
                : Number(a.tourReport.netAmount) < 0
                  ? "Company pays Guide/Driver"
                  : "Settled"}
            </Tag>
          )}
          {a.paymentLines && a.paymentLines.length > 0 && (
            <Tooltip
              title={`Paid in period(s): ${a.paymentLines
                .map(
                  (l) =>
                    `${l.payableTo?.name ?? "—"} · ${new Date(l.tourDate).toLocaleDateString("vi-VN")}`,
                )
                .join(" · ")}`}
            >
              <Tag
                icon={<CheckCircleOutlined />}
                color="success"
                style={{ margin: 0, fontWeight: 600 }}
              >
                Paid
              </Tag>
            </Tooltip>
          )}
        </div>
      )}
      <Flex wrap gap={6} align="center" style={{ marginBottom: 10 }}>
        <Tag icon={<CalendarOutlined />} style={{ marginInlineEnd: 0 }}>
          {day} · {a.durationDays} day{a.durationDays > 1 ? "s" : ""}
        </Tag>
        {isFull && (
          <Tag color="red" style={{ marginInlineEnd: 0 }}>
            FULL
          </Tag>
        )}
        {a.origin && (
          <Tag
            color={a.origin === "AUTO_ASSIGN" ? "geekblue" : "green"}
            style={{ marginInlineEnd: 0, fontSize: 10 }}
          >
            {a.origin === "AUTO_ASSIGN" ? "Automatic System" : "Manual"}
          </Tag>
        )}
        {a.status === "COMPLETED" &&
          !isOutsourced &&
          !a.driver?.id &&
          (!needsGuide || !a.guide?.id) && (
            <Tooltip title="Historical demo trip: it was completed without crew recorded. New trips cannot be dispatched or completed without a guide/driver.">
              <Tag color="warning" style={{ marginInlineEnd: 0, fontSize: 10 }}>
                NO CREW RECORDED
              </Tag>
            </Tooltip>
          )}
        {isOutsourced && (
          <Tag color="purple" style={{ marginInlineEnd: 0, fontSize: 10 }}>
            OUTSOURCED · {a.partner?.name ?? "Partner"}
          </Tag>
        )}
        {a.groupRef && (
          <Tag color="purple" style={{ marginInlineEnd: 0, fontSize: 10 }}>
            GROUP · {a.groupRef}
          </Tag>
        )}
        {isDriverOnly && (
          <Tag color="cyan" style={{ marginInlineEnd: 0, fontSize: 10 }}>
            DRIVER ONLY
          </Tag>
        )}
        {a.partnerStatus === "RETURNED" && (
          <Tag color="volcano" style={{ marginInlineEnd: 0, fontSize: 10 }}>
            RETURNED BY PARTNER
          </Tag>
        )}
      </Flex>

      {isOutsourced ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 10 }}
          message={`Handled by ${a.partner?.name ?? "partner agency"}`}
          description={
            a.partnerMoneyFlow === "COMPANY_PAYS_PARTNER"
              ? "We pay the partner agency. Dispatched directly to Accounting."
              : "The partner collects from customers and remits to us. Dispatched directly to Accounting."
          }
        />
      ) : (
        <>
          <div
            className="board-card-crew"
            style={{
              display: "flex",
              gap: 8,
              marginBottom: 10,
              flexWrap: "wrap",
            }}
          >
            {needsGuide && (
              <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                <PersonSelect
                  label="Guide"
                  icon={<UserOutlined />}
                  boxColor={guideBoxColor}
                  currentId={a.guide?.id}
                  currentName={a.guide?.name}
                  currentAttr={currentGuideSource}
                  options={guidMembers}
                  canEdit={["PENDING", "DRAFT_ASSIGNED", "TRANSFERRED"].includes(a.status) && !!onCrewChange}
                  onChange={(id) => onCrewChange?.(a, "guideId", id)}
                />
                {a.guide?.id &&
                  (a.guideDeclinedAt ||
                    a.guideConfirmedAt ||
                    a.guide.guideProfile?.type === "OFFICIAL" ||
                    a.guideConfirmationRequestedAt) && (
                    <div style={{ marginTop: 4 }}>
                      {a.guideDeclinedAt ? (
                        <Tooltip
                          title={
                            a.guideDeclineReason ||
                            "The guide marked this trip as not available"
                          }
                        >
                          <Tag color="red" style={{ margin: 0, fontSize: 10 }}>
                            Guide not available
                          </Tag>
                        </Tooltip>
                      ) : a.guideConfirmedAt ||
                        a.guide.guideProfile?.type === "OFFICIAL" ? (
                        <Tag color="green" style={{ margin: 0, fontSize: 10 }}>
                          Guide confirmed
                        </Tag>
                      ) : (
                        <Tag color="orange" style={{ margin: 0, fontSize: 10 }}>
                          Guide awaiting confirmation
                        </Tag>
                      )}
                    </div>
                  )}
              </div>
            )}
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <div
                className="board-crew-box"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: `1px solid ${providerBorder}`,
                  background: providerBackground,
                  minWidth: 0,
                }}
              >
                <span style={{ color: providerBoxColor, fontSize: 14, display: "inline-flex" }}>
                  <SafetyCertificateOutlined />
                </span>
                <Text type="secondary" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                  Provider
                </Text>
                <MarqueeText strong fill>
                  <span>{providerLabel}</span>
                </MarqueeText>
              </div>
              <div style={{ marginTop: 4 }}>{providerStatus}</div>
            </div>
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <div
                className="board-crew-box"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: `1px solid ${driverBorder}`,
                  background: driverBackground,
                  minWidth: 0,
                }}
              >
                <span style={{ color: driverBoxColor, fontSize: 14, display: "inline-flex" }}>
                  <CarOutlined />
                </span>
                <Text type="secondary" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                  Driver
                </Text>
                <MarqueeText strong fill>
                  <span>{a.driver?.name ?? "Unassigned"}</span>
                  {a.driver?.name && currentDriverSource ? (
                    <Text type="secondary" style={{ fontSize: 10, marginInlineStart: 6 }}>
                      {currentDriverSource}
                    </Text>
                  ) : null}
                </MarqueeText>
                {a.vehicle?.plateNumber ? (
                  <Tag style={{ margin: 0, fontSize: 10 }}>{a.vehicle.plateNumber}</Tag>
                ) : null}
              </div>
              {a.driver?.id && !driverIsExternal && (
                <div style={{ marginTop: 4 }}>
                  <Tag color="green" style={{ margin: 0, fontSize: 10 }}>
                    Company driver
                  </Tag>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <Text
        type="secondary"
        style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.4 }}
      >
        BOOKING LIST ({activeBookings.length})
      </Text>
      <div className="board-booking-table" style={{ marginTop: 6 }}>
        {activeBookings.length ? (
          <>
<div
                className="board-bk-grid board-bk-header"
                style={{
                  display: "grid",
                  // Must match the template of the rows below, otherwise the
                  // column labels drift away from the data.
                  gridTemplateColumns:
                    (interactive && activeBookings.length > 1
                      ? "18px "
                      : "") +
                    "20px minmax(0,1.05fr) 90px minmax(0,1.55fr) 56px 32px 30px 74px",
                  alignItems: "center",
                  gap: 8,
                  padding: "2px 8px",
                }}
              >
              {interactive && activeBookings.length > 1 && <span />}
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                #
              </Text>
              <Text type="secondary" style={{ fontSize: 9, fontWeight: 700 }}>
                CUSTOMER
              </Text>
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                REF
              </Text>
              <Text type="secondary" style={{ fontSize: 9, fontWeight: 700 }}>
                HOTEL / PICKUP / PHONE
              </Text>
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                DISTANCE
              </Text>
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                PAX
              </Text>
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                INFO
              </Text>
              <Text
                type="secondary"
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  display: "block",
                  width: "100%",
                  textAlign: "center",
                }}
              >
                ACTION
              </Text>
            </div>
            <List
              size="small"
              dataSource={a.bookings?.filter((b) => b.status !== "CANCELED") ?? []}
              renderItem={(b, i) => {
              const fromLabel =
                b.movedFromBus?.code ||
                b.movedFromBusCode ||
                b.movedFromBus?.vehicle?.plateNumber ||
                null;
              const rowTourName = b.tourName ?? a.tourName ?? "";
              const rowTourColor = tourColor(rowTourName);
              const isMoved = !!fromLabel;
              const isRegionalPlacement = Boolean(
                b.regionalBooking && fromLabel,
              );
              const displayFromLabel = isRegionalPlacement
                ? (fromLabel ?? "").split(" — ")[0]
                : fromLabel;
              const rowMovedAccent = isRegionalPlacement ? "#faad14" : "#ff4d4f";
              const mapLink = mapsHref(
                b.hotelName,
                b.address,
                b.latitude,
                b.longitude,
              );
              const waLink = whatsAppHref(b.phone);
              return (
              <List.Item
                key={b.id}
                draggable={canDragRow}
                onDragStart={(e) => {
                  draggingBookingId = b.id;
                  draggingFromAssignmentId = a.id;
                  draggingPax = b.totalPax ?? 0;
                  draggingFromRegional = isRegional;
                  e.dataTransfer.setData("text/plain", b.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => {
                  clearDraggedBooking();
                  draggingFromRegional = false;
                  dragDepth.current = 0;
                  setDragOver(false);
                  setDropTarget(null);
                }}
                onDragEnter={(e) => {
                  if (!canAcceptDrop()) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTarget({ rowId: b.id, pos: rowDropPos(e) });
                  setDragOver(true);
                }}
                onDragOver={(e) => {
                  if (!canAcceptDrop()) return;
                  // No stopPropagation here: the card-level handler still needs
                  // to run so the bus highlight stays lit while over a row.
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDropTarget({ rowId: b.id, pos: rowDropPos(e) });
                }}
                onDragLeave={(e) => {
                  if (!canAcceptDrop()) return;
                  e.stopPropagation();
                  setDropTarget((d) => (d?.rowId === b.id ? null : d));
                }}
                onDrop={(e) => handleRowDrop(e, b.id)}
                style={{
                  padding: "8px 4px",
                  borderBottom: `1px solid ${isMoved ? rowMovedAccent : token.colorSplit}`,
                  borderTop: "2px solid transparent",
                  borderRadius: 4,
                  background: isMoved
                    ? isRegionalPlacement
                      ? "rgba(250, 173, 20, 0.18)"
                      : "rgba(255, 77, 79, 0.14)"
                    : "transparent",
                  position: "relative",
                  cursor: canDragRow ? "grab" : "default",
                  opacity: canDragRow ? 1 : 0.75,
                  transition: "background 0.15s ease",
                }}
              >
                {/* Insertion line: shows exactly where the booking will land. */}
                {dropTarget?.rowId === b.id && (
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      height: 3,
                      borderRadius: 2,
                      background: accent,
                      boxShadow: `0 0 0 1px ${accent}55`,
                      pointerEvents: "none",
                      zIndex: 2,
                      [dropTarget.pos === "before" ? "top" : "bottom"]: -2,
                    }}
                  />
                )}
                <div
                  className={`board-bk-grid board-bk-row${
                    interactive && !isRegional && activeBookings.length > 1
                      ? " board-bk-row-sortable"
                      : ""
                  }`}
                  style={{
                    flex: 1,
                    display: "grid",
                    // The first column is the up/down arrow. The "fr" columns use minmax(0)
                    // so they can shrink - hard minimums used to make the grid
                    // overflow and wrap the text, making rows taller and
                    // pushing the buses below down on every reorder.
                    // The first column only exists when the arrows are
                    // rendered, so the column count always matches the child
                    // count.
                    gridTemplateColumns:
                      (interactive && !isRegional && activeBookings.length > 1
                        ? "18px "
                        : "") +
                      "20px minmax(0,1.05fr) 90px minmax(0,1.55fr) 56px 32px 30px 74px",
                    alignItems: "center",
                    gap: 8,
                    padding: "4px 4px",
                    borderBottom: `1px solid ${token.colorBorderSecondary}`,
                    fontSize: 12,
                    borderRadius: 6,
                  }}
                  title={
                    [
                      `${b.customerName ?? "no name"} · ${b.bookingRef}`,
                      b.hotelName || b.address || "No pickup",
                      b.address,
                      b.phone,
                      b.latitude != null && b.longitude != null
                        ? `${b.latitude.toFixed(6)}, ${b.longitude.toFixed(6)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join("\n")
                  }
                >
                  {/* Up/down arrow: fine-tune one slot at a time, no drag and drop
                      needed. Lives inside the grid (not as a flex sibling) so it
                      cannot shift the layout; disabled at both ends of the
                      list. */}
                  {interactive && !isRegional && activeBookings.length > 1 && (
                    <div
                      className="board-bk-field board-bk-arrow"
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        gap: 0,
                      }}
                    >
                      <Button
                        size="small"
                        type="text"
                        aria-label="Move booking up"
                        disabled={i === 0}
                        onClick={() => nudge(b.id, "up")}
                        style={{
                          height: 13,
                          width: 18,
                          minWidth: 0,
                          padding: 0,
                          lineHeight: 1,
                        }}
                        icon={<UpOutlined style={{ fontSize: 8 }} />}
                      />
                      <Button
                        size="small"
                        type="text"
                        aria-label="Move booking down"
                        disabled={i === activeBookings.length - 1}
                        onClick={() => nudge(b.id, "down")}
                        style={{
                          height: 13,
                          width: 18,
                          minWidth: 0,
                          padding: 0,
                          lineHeight: 1,
                        }}
                        icon={<DownOutlined style={{ fontSize: 8 }} />}
                      />
                    </div>
                  )}
                  {interactive ? (
                    <Text
                      className="board-bk-field board-bk-index"
                      strong
                      style={{
                        fontSize: 11,
                        width: "100%",
                        textAlign: "center",
                        color: token.colorTextTertiary,
                      }}
                    >
                      {i + 1}
                    </Text>
                  ) : (
                    <Text
                      className="board-bk-field board-bk-index"
                      strong
                      style={{
                        fontSize: 11,
                        width: "100%",
                        textAlign: "center",
                        color: token.colorTextTertiary,
                      }}
                    >
                      {i + 1}
                    </Text>
                  )}

                  <Flex
                    className="board-bk-field board-bk-customer"
                    data-label="CUSTOMER"
                    vertical
                    gap={2}
                    style={{ minWidth: 0 }}
                  >
                    <Text
                      strong
                      ellipsis
                      style={{ fontSize: 12, flex: 1, minWidth: 0 }}
                    >
                      {b.customerName ?? "no name"}
                    </Text>
                    {mixedTours && (
                      <Tag
                        title={`Tour: ${rowTourName}`}
                        style={{
                          margin: 0,
                          maxWidth: "100%",
                          fontSize: 9,
                          lineHeight: "16px",
                          padding: "0 4px",
                          width: "fit-content",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          color: rowTourColor,
                          background: `${rowTourColor}14`,
                          borderColor: `${rowTourColor}66`,
                          fontWeight: 700,
                        }}
                      >
                        {rowTourName}
                      </Tag>
                    )}
                    {b.regionalBooking && (
                      <Tag
                        color="orange"
                        title="Regional booking from the region table"
                        style={{
                          margin: 0,
                          fontSize: 9,
                          lineHeight: "16px",
                          padding: "0 4px",
                          width: "fit-content",
                        }}
                      >
                        REGION
                      </Tag>
                    )}
                    {isUnpaidPayPalBooking(b) && (
                      <Tag
                        color="volcano"
                        title="PayPal payment not completed — this bus cannot be dispatched"
                        style={{
                          margin: 0,
                          fontSize: 9,
                          lineHeight: "16px",
                          padding: "0 4px",
                          width: "fit-content",
                        }}
                      >
                        UNPAID
                      </Tag>
                    )}
                    {isMoved && (
                      <Tag
                        color={isRegionalPlacement ? "gold" : "red"}
                        title={`${isRegionalPlacement ? "Placed from the region table" : "Moved from"} ${displayFromLabel}`}
                        style={{
                          margin: 0,
                          fontSize: 9,
                          lineHeight: "16px",
                          padding: "0 4px",
                          width: "fit-content",
                          maxWidth: "100%",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isRegionalPlacement ? "PLACED from" : "MOVED from"}{" "}
                        {displayFromLabel}
                      </Tag>
                    )}
                  </Flex>

                  <span
                    className="board-bk-field board-bk-ref"
                    data-label="REF"
                    style={{
                      fontSize: 10,
                      width: "100%",
                      maxWidth: "100%",
                      minWidth: 0,
                      textAlign: "center",
                    }}
                  >
                    <MarqueeText
                      fill
                      tip={b.bookingRef}
                      style={{
                        fontSize: 10,
                        color: token.colorTextSecondary,
                        verticalAlign: "bottom",
                      }}
                    >
                      {b.bookingRef}
                    </MarqueeText>
                  </span>

                  <span
                    className="board-bk-field board-bk-pickup"
                    data-label="PICKUP"
                    style={{
                      display: "inline-flex",
                      flexDirection: "column",
                      gap: 3,
                      minWidth: 0,
                    }}
                  >
                    <MapsLink
                      href={mapLink}
                      title="Open directions in Google Maps"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        minWidth: 0,
                        color: token.colorTextSecondary,
                      }}
                    >
                      <EnvironmentOutlined
                        style={{
                          color: "#ff4d4f",
                          flexShrink: 0,
                          fontSize: 11,
                        }}
                      />
                      <MarqueeText
                        strong
                        style={{ color: token.colorText }}
                        tip={b.hotelName || undefined}
                      >
                        {b.hotelName || "No pickup"}
                      </MarqueeText>
                    </MapsLink>
                      {b.address &&
                        (!b.hotelName || b.address !== b.hotelName) && (
                          <MapsLink
                            href={mapLink}
                            title="Open directions in Google Maps"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              color: token.colorTextSecondary,
                              fontSize: 11,
                              paddingLeft: 16,
                              minWidth: 0,
                            }}
                          >
                            <MarqueeText tip={b.address}>
                              {b.address}
                            </MarqueeText>
                          </MapsLink>
                        )}
                    {b.phone && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          minWidth: 0,
                        }}
                      >
                        <a
                          href={`tel:${b.phone}`}
                          title={`Call ${b.phone}`}
                          draggable={false}
                          style={{
                            display: "inline-flex",
                            color: "#52c41a",
                            flexShrink: 0,
                          }}
                        >
                          <PhoneOutlined style={{ fontSize: 11 }} />
                        </a>
                        <a
                          href={waLink ?? `tel:${b.phone}`}
                          target={waLink ? "_blank" : undefined}
                          rel={waLink ? "noopener noreferrer" : undefined}
                          draggable={false}
                          title={
                            waLink
                              ? "Chat on WhatsApp"
                              : `Call ${b.phone}`
                          }
                          style={{
                            color: "#389e0d",
                            fontWeight: 600,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            minWidth: 0,
                            padding: "2px 0",
                            touchAction: "manipulation",
                          }}
                        >
                          {b.phone}
                        </a>
                      </span>
                    )}
                  </span>

                  <Text
                    className="board-bk-field board-bk-distance"
                    data-label="DISTANCE"
                    type="secondary"
                    style={{
                      fontSize: 10,
                      width: "100%",
                      textAlign: "center",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {bookingKm(b.latitude, b.longitude)}
                  </Text>

                  <Tag
                    className="board-bk-field board-bk-pax"
                    data-label="PAX"
                    color="orange"
                    style={{
                      margin: 0,
                      fontSize: 10,
                      justifySelf: "center",
                      textAlign: "center",
                      minWidth: "100%",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {b.totalPax}
                  </Tag>

                  <span className="board-bk-info-action">
                    <span
                      className="board-bk-field board-bk-info"
                      data-label="INFO"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                        justifySelf: "center",
                        width: "100%",
                      }}
                    >
                      <BookingInfoCell
                        booking={b}
                        entries={moneyByBooking.get(b.id) ?? []}
                      />
                    </span>

                    <span
                      className="board-bk-field board-bk-action"
                      data-label="ACTION"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        justifySelf: "center",
                        width: "100%",
                      }}
                    >
                      <Flex
                        className="board-bk-actions"
                        vertical
                        gap={4}
                        align="center"
                        style={{ width: 70 }}
                      >
                        <Tooltip title="View booking info">
                          <Button
                            className="board-bk-action-btn"
                            size="small"
                            icon={<InfoCircleOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              setInfoBooking(b);
                            }}
                            style={{
                              width: 70,
                              height: 22,
                              padding: "0 4px",
                              fontSize: 10,
                              borderRadius: 6,
                              whiteSpace: "nowrap",
                              justifyContent: "center",
                            }}
                          >
                            Info
                          </Button>
                        </Tooltip>
                        {canConfirm &&
                          a.status !== "COMPLETED" &&
                          a.status !== "CANCELED" &&
                          a.status !== "VERIFYING" &&
                          !isPastTour && (
                            <>
                              {onCreateNewBus && (
                                <Tooltip title="Create a new bus for this booking (named after its tour)">
                                  <Button
                                    className="board-bk-action-btn"
                                    size="small"
                                    icon={<PlusOutlined />}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onCreateNewBus(b.id);
                                    }}
                                    style={{
                                      width: 70,
                                      height: 22,
                                      padding: "0 4px",
                                      fontSize: 10,
                                      borderRadius: 6,
                                      whiteSpace: "nowrap",
                                      justifyContent: "center",
                                    }}
                                  >
                                    New bus
                                  </Button>
                                </Tooltip>
                              )}
                              {getMoveTargets && (
                                <Button
                                  className="board-bk-action-btn"
                                  size="small"
                                  icon={<PlusOutlined />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMoveTargetBookingId(b.id);
                                  }}
                                  style={{
                                    width: 70,
                                    height: 22,
                                    padding: "0 4px",
                                    fontSize: 10,
                                    borderRadius: 6,
                                    whiteSpace: "nowrap",
                                    justifyContent: "center",
                                  }}
                                >
                                  Add to
                                </Button>
                              )}
                            </>
                          )}
                      </Flex>
                    </span>
                  </span>
                </div>
              </List.Item>
              );
            }}
          />
          </>
        ) : (
          <Text type="secondary">No bookings</Text>
        )}
      </div>

      {interactive && a.status === "PENDING" ? (
        <Flex gap={8} style={{ marginTop: 12 }}>
          <Tooltip
            title={
              (needsGuide && !a.guide?.id) || !a.driver?.id
                ? needsGuide
                  ? "Assign a tour guide and a driver first — a bus cannot depart without crew."
                  : "Assign a driver first — driver-only trips do not need a guide."
                : !canDispatchWindow
                  ? `Dispatch is open ${dispatchOpenTime}–${dispatchCutoffTime} HCM on the day before departure only (no ADMIN override).`
                  : undefined
            }
          >
            <Button
              type="primary"
              size="small"
              style={{ flex: 1 }}
              icon={<SendOutlined />}
              loading={dispatching}
              disabled={
                !canDispatchWindow ||
                (needsGuide && !a.guide?.id) ||
                !a.driver?.id
              }
              onClick={() => onDispatch(a)}
            >
              Dispatch bus
            </Button>
          </Tooltip>
          <Tooltip title="Dispatch the bus first to confirm finished">
            <Button
              type="default"
              size="small"
              style={{ flex: 1 }}
              icon={<CheckOutlined />}
              disabled
            >
              Confirm finished
            </Button>
          </Tooltip>
        </Flex>
      ) : isOutsourced && a.partnerStatus === "HANDED_OFF" ? (
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 8,
            background: "rgba(114, 46, 209, 0.08)",
            border: "1px solid rgba(114, 46, 209, 0.25)",
          }}
        >
          <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
            <Text strong style={{ fontSize: 12 }}>
              Handed off to {a.partner?.name ?? "partner agency"}
            </Text>
            <Tag color="purple" style={{ margin: 0, fontSize: 10 }}>
              IN ACCOUNTING
            </Tag>
          </Flex>
          <Text type="secondary" style={{ fontSize: 11, display: "block" }}>
            {a.partnerMoneyFlow === "COMPANY_PAYS_PARTNER"
              ? "Company pays the partner"
              : "Partner collects and remits to the company"}
            {a.partnerAmount != null
              ? ` · ${new Intl.NumberFormat("en-US", {
                  maximumFractionDigits: 0,
                }).format(Number(a.partnerAmount))} ${a.partnerCurrency ?? "VND"}`
              : ""}
          </Text>
          {a.partnerContractRef && (
            <Text type="secondary" style={{ fontSize: 11, display: "block" }}>
              Contract: {a.partnerContractRef}
            </Text>
          )}
          {canConfirm && (
            <Button
              size="small"
              danger
              block
              icon={<UndoOutlined />}
              style={{ marginTop: 8 }}
              onClick={() => onPartnerReturn?.(a)}
            >
              Return from partner
            </Button>
          )}
        </div>
      ) : a.status === "VERIFYING" ? (
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 8,
            background: a.tourReport?.status === "REJECTED"
              ? "rgba(220,38,38,0.08)"
              : "rgba(114, 46, 209, 0.08)",
            border: `1px solid ${a.tourReport?.status === "REJECTED"
              ? "rgba(220,38,38,0.25)"
              : "rgba(114, 46, 209, 0.25)"}`,
          }}
        >
          <Flex justify="space-between" align="center" style={{ marginBottom: 6 }}>
            <Text strong style={{ fontSize: 12 }}>
              {a.tourReport?.status === "REJECTED"
                ? "⚠️ Report rejected. The submitter must submit again."
                : a.tourReport?.status === "VERIFIED" && !a.tourReport?.moneyVerifiedAt
                  ? "✅ Report verified — waiting for Accounting to lock money"
                  : a.tourReport?.moneyVerifiedAt
                    ? "💰 Money locked — waiting for Admin to verify the report"
                    : "⏳ Waiting for Admin verification"}
            </Text>
            <Tag color={a.tourReport?.status === "REJECTED" ? "red" : "purple"} style={{ margin: 0, fontSize: 10 }}>
              {a.tourReport?.status === "REJECTED" ? "REJECTED" : "VERIFYING"}
            </Tag>
          </Flex>
          <Progress
            percent={a.tourReport?.status === "REJECTED" ? 30 : 60}
            size="small"
            status="active"
            strokeColor={
              a.tourReport?.status === "REJECTED"
                ? "#ff4d4f"
                : { from: "#722ed1", to: "#1677ff" }
            }
          />
          <Text type="secondary" style={{ fontSize: 11 }}>
            {a.tourReport?.status === "REJECTED"
              ? "The submitter must resend the report and its evidence."
              : a.tourReport?.status === "VERIFIED" && !a.tourReport?.moneyVerifiedAt
                ? "Admin confirmed the report. Accounting must now verify & lock the money before the trip can complete."
                : a.tourReport?.moneyVerifiedAt
                  ? "Accounting locked the money. An administrator still needs to verify the report to complete the trip."
                  : "The report has been submitted. Waiting for an administrator to verify it…"}
          </Text>
          {canConfirm && a.tourReport?.status !== "VERIFIED" && (
            <Space wrap style={{ marginTop: 8 }}>
              <Button
                type="primary"
                size="small"
                icon={<CheckOutlined />}
                onClick={() => onVerify?.(a)}
              >
                {a.tourReport?.status === "REJECTED" ? "Review resubmitted report" : "Verify report"}
              </Button>
              <Button
                size="small"
                danger
                icon={<CloseOutlined />}
                onClick={() => onReject?.(a)}
              >
                Reject report
              </Button>
            </Space>
          )}
        </div>
      ) : a.status === "DISPATCHED" && canConfirm ? (
        <Space.Compact block style={{ marginTop: 12 }}>
          <Tooltip
            title={
              guideAwaitingConfirmation
                ? "Confirm the freelance guide first (or reassign) before finishing this trip."
                : undefined
            }
          >
            <Button
              type="primary"
              size="small"
              block
              icon={<CheckOutlined />}
              loading={confirming}
              disabled={guideAwaitingConfirmation}
              onClick={() => onConfirm(a)}
            >
              {isDriverOnly ? "Send to Accounting" : "Confirm tour finished"}
            </Button>
          </Tooltip>
          <Tooltip
            title={
              recallLocked
                ? `Recall is locked — the ${recallCutoff} cutoff has passed. The crew may already have seen the assignment.`
                : undefined
            }
          >
            <Button
              type="default"
              size="small"
              danger
              icon={<UndoOutlined />}
              loading={recalling}
              disabled={recallLocked}
              onClick={() => onRecall(a)}
              style={{ borderRadius: 8 }}
            >
              Recall
            </Button>
          </Tooltip>
        </Space.Compact>
      ) : null}
      {canConfirm &&
        !isOutsourced &&
        (a.status === "PENDING" ||
          a.status === "DRAFT_ASSIGNED" ||
          a.status === "TRANSFERRED") && (
          <Button
            type="dashed"
            size="small"
            block
            icon={<SendOutlined />}
            style={{
              marginTop: 12,
              borderRadius: 8,
              color: "#722ed1",
              borderColor: "#b37feb",
            }}
            onClick={() => onPartnerHandoff?.(a)}
          >
            Outsource to partner agency
          </Button>
        )}
      {canConfirm && reminderEligible > 0 && (
        <div
          style={{
            marginTop: 12,
            padding: "8px 10px",
            borderRadius: 8,
            background: "rgba(34,211,238,0.06)",
            border: "1px solid rgba(34,211,238,0.25)",
          }}
        >
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Space size={6} align="center">
              <MailOutlined style={{ color: "#0891b2" }} />
              <Text strong style={{ fontSize: 12 }}>
                Pickup reminder
              </Text>
              {a.pickupReminderLastSentAt && (
                <Tag color="success" style={{ margin: 0, fontSize: 10 }}>
                  Sent
                </Tag>
              )}
            </Space>
            <Space size={6} align="center" wrap>
              <Segmented
                size="small"
                value={a.pickupReminderMode ?? "AUTO"}
                disabled={reminderModeSavingId === a.id}
                options={[
                  { label: "Auto", value: "AUTO" },
                  { label: "Manual", value: "MANUAL" },
                ]}
                onChange={(value) =>
                  onReminderModeChange?.(a, value as "AUTO" | "MANUAL")
                }
              />
              <Popconfirm
                title="Send the pickup reminder now?"
                description={`This sends an email to ${reminderEligible} guest(s) on this trip.`}
                okText="Send"
                onConfirm={() => onSendReminder?.(a)}
              >
                <Button
                  size="small"
                  icon={<MailOutlined />}
                  loading={reminderSendingId === a.id}
                >
                  {a.pickupReminderLastSentAt ? "Resend" : "Send"}
                </Button>
              </Popconfirm>
            </Space>
          </Flex>
          <Text
            type="secondary"
            style={{ fontSize: 10, display: "block", marginTop: 4 }}
          >
            {a.pickupReminderMode === "MANUAL"
              ? "Manual — only this button sends the reminder."
              : "Auto — sent before pickup; this button sends immediately."}
          </Text>
        </div>
      )}
      {canConfirm &&
        getMergeTargets &&
        onMergeBus &&
        !isOutsourced &&
        a.status !== "COMPLETED" &&
        a.status !== "CANCELED" &&
        a.status !== "VERIFYING" &&
        !isPastTour &&
        activeBookings.length > 0 && (
          <Button
            type="dashed"
            size="small"
            block
            icon={<SwapOutlined />}
            style={{ marginTop: 12, borderRadius: 8 }}
            onClick={() => setMergeModalOpen(true)}
          >
            Merge into another bus
          </Button>
        )}
      {canConfirm &&
        onRestoreMovedBookings &&
        !isOutsourced &&
        a.status !== "COMPLETED" &&
        a.status !== "CANCELED" &&
        a.status !== "VERIFYING" &&
        !isPastTour &&
        movedOriginGroups.length > 0 && (
          <Button
            type="dashed"
            size="small"
            block
            icon={<UndoOutlined />}
            style={{ marginTop: 8, borderRadius: 8 }}
            onClick={() => setRestoreMovedModalOpen(true)}
            title="Take out bookings that were moved in from another bus — undo a merge/move in one step"
          >
            Take out moved bookings ({movedBookingCount})
          </Button>
        )}
      {canConfirm && (!a.tourReport?.locked || isAdmin) && (
        <Button
          type="dashed"
          size="small"
          block
          icon={a.tourReport?.locked ? <LockOutlined /> : <PlusOutlined />}
          style={{ marginTop: 12, borderRadius: 8 }}
          onClick={() => onAdditions?.(a)}
        >
          {a.tourReport?.locked
            ? "Booking details — locked, admin override"
            : "Booking details — notes, collect & refund"}
        </Button>
      )}
      {canConfirm && a.tourReport?.locked && !isAdmin && (
        <Button
          type="dashed"
          size="small"
          block
          icon={<LockOutlined />}
          style={{ marginTop: 12, borderRadius: 8 }}
          disabled
        >
          Booking details locked — report submitted for verification
        </Button>
      )}

      <BookingInfoDrawer
        booking={infoBooking}
        assignment={a}
        open={Boolean(infoBooking)}
        onClose={() => setInfoBooking(null)}
      />

      <Modal
        open={mergeModalOpen}
        onCancel={() => setMergeModalOpen(false)}
        footer={null}
        title="Merge this bus into another bus"
        width={480}
        style={{ maxWidth: "calc(100vw - 24px)" }}
        wrapClassName="merge-bus-modal"
        destroyOnClose
      >
        {(() => {
          const sourceBookings = activeBookings;
          const sourcePax = sourceBookings.reduce(
            (sum, b) => sum + (b.totalPax ?? 0),
            0,
          );
          const targets = getMergeTargets ? getMergeTargets(a) : [];
          return (
            <Flex vertical gap={12}>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "var(--ant-color-fill-tertiary)",
                  border: "1px solid var(--ant-color-border-secondary)",
                }}
              >
                <Text strong>
                  {a.code} · {a.tourName}
                </Text>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--ant-color-text-secondary)",
                    marginTop: 2,
                  }}
                >
                  {sourceBookings.length} booking(s) · {sourcePax} pax ·{" "}
                  {a.departureTime || "No departure time"}
                </div>
              </div>
              {targets.length === 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  message="No bus can accept this whole bus"
                  description="No other bus has the same date, tour type, departure time, and enough free seats for all bookings on this bus."
                />
              ) : (
                <Flex vertical gap={8}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    All buses for this date are listed. Buses that cannot
                    accept this whole bus are disabled with the reason — scroll
                    for more.
                  </Text>
                  {targets.map((target) => {
                    const unavailable = target.available === false;
                    return (
                    <Button
                      key={target.id}
                      block
                      disabled={unavailable}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (unavailable) return;
                        setMergeModalOpen(false);
                        onMergeBus?.(a.id, target.id);
                      }}
                      style={{
                        height: "auto",
                        padding: "10px 12px",
                        textAlign: "left",
                        whiteSpace: "normal",
                        borderColor: unavailable
                          ? "var(--ant-color-border-secondary)"
                          : target.sameTour
                            ? "var(--ant-color-border)"
                            : "#fa8c16",
                        opacity: unavailable ? 0.65 : 1,
                      }}
                    >
                      <Flex justify="space-between" align="center" gap={8} wrap>
                        <Text strong style={{ fontSize: 14 }}>
                          {target.code}
                        </Text>
                        <Tag
                          color={unavailable ? "default" : "green"}
                          style={{ margin: 0 }}
                        >
                          {unavailable
                            ? "Unavailable"
                            : `${target.freeSeats} seats free`}
                        </Tag>
                      </Flex>
                      <Flex
                        gap={6}
                        wrap
                        align="center"
                        style={{
                          fontSize: 12,
                          color: "var(--ant-color-text-secondary)",
                          marginTop: 4,
                        }}
                      >
                        {unavailable ? (
                          <Tag color="red" style={{ margin: 0, fontSize: 10 }}>
                            {target.reason ?? "Cannot merge into this bus"}
                          </Tag>
                        ) : target.sameTour ? (
                          <span>Same tour</span>
                        ) : (
                          <Tag color="orange" style={{ margin: 0, fontSize: 10 }}>
                            Different tour — confirm
                          </Tag>
                        )}
                        {target.departureTime && (
                          <Tag style={{ margin: 0 }}>{target.departureTime}</Tag>
                        )}
                        {!unavailable && (
                          <span>· fits all {sourcePax} pax</span>
                        )}
                      </Flex>
                      {(!target.sameTour || unavailable) && target.tourName && (
                        <div
                          style={{
                            fontSize: 11,
                            color: unavailable
                              ? "var(--ant-color-text-secondary)"
                              : "#fa8c16",
                            marginTop: 4,
                            fontWeight: 600,
                            whiteSpace: "normal",
                          }}
                        >
                          {target.tourName}
                        </div>
                      )}
                    </Button>
                    );
                  })}
                </Flex>
              )}
            </Flex>
          );
        })()}
      </Modal>

      <Modal
        open={restoreMovedModalOpen}
        onCancel={() => setRestoreMovedModalOpen(false)}
        footer={null}
        title="Take out moved bookings"
        width={460}
        style={{ maxWidth: "calc(100vw - 24px)" }}
        styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
        destroyOnClose
      >
        <Flex vertical gap={12}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Move all bookings that came from the same bus back together into
            their own bus. If the original bus still exists they go back to it;
            otherwise a bus is recreated with the same code when available.
          </Text>
          {movedOriginGroups.map((group) => (
            <div
              key={group.key}
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                border: "1px solid var(--ant-color-border-secondary)",
                background: "var(--ant-color-fill-tertiary)",
              }}
            >
              <Flex justify="space-between" align="center" gap={8} wrap>
                <div>
                  <Text strong>{group.code}</Text>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--ant-color-text-secondary)",
                      marginTop: 2,
                    }}
                  >
                    {group.bookings} booking(s) · {group.pax} pax
                  </div>
                </div>
                <Button
                  type="primary"
                  size="small"
                  onClick={() => {
                    setRestoreMovedModalOpen(false);
                    onRestoreMovedBookings?.(
                      a.id,
                      group.code,
                      group.batchId ?? undefined,
                    );
                  }}
                >
                  Take out all
                </Button>
              </Flex>
              {group.tours.size > 0 && (
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--ant-color-text-secondary)",
                    marginTop: 6,
                    whiteSpace: "normal",
                  }}
                >
                  {[...group.tours].join(", ")}
                </div>
              )}
            </div>
          ))}
        </Flex>
      </Modal>

      <Modal
        open={moveTargetBookingId != null}
        onCancel={() => setMoveTargetBookingId(null)}
        footer={null}
        title="Move booking to another bus"
        width={460}
        style={{ maxWidth: "calc(100vw - 24px)" }}
        styles={{ body: { maxHeight: "70vh", overflowY: "auto" } }}
        destroyOnClose
      >
        {(() => {
          const booking = (a.bookings ?? []).find(
            (x) => x.id === moveTargetBookingId,
          );
          if (!booking) return null;
          const targets = getMoveTargets ? getMoveTargets(booking, a) : [];
          return (
            <Flex vertical gap={12}>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "var(--ant-color-fill-tertiary)",
                  border: "1px solid var(--ant-color-border-secondary)",
                }}
              >
                <Text strong>{booking.bookingRef}</Text> ·{" "}
                {booking.customerName ?? "No name"}
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--ant-color-text-secondary)",
                    marginTop: 2,
                  }}
                >
                  {booking.totalPax ?? 0} pax
                  {booking.departureTime
                    ? ` · Departure ${booking.departureTime}`
                    : ""}
                </div>
              </div>
              {targets.length === 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  message="No matching bus available"
                  description="No other bus has the same tour, same departure time, and enough free seats."
                />
              ) : (
                <Flex vertical gap={8}>
                  {targets.map((target) => (
                    <Button
                      key={target.id}
                      block
                      onClick={(e) => {
                        e.stopPropagation();
                        setMoveTargetBookingId(null);
                        onMoveBooking(booking.id, target.id);
                      }}
                      style={{
                        height: "auto",
                        padding: "10px 12px",
                        textAlign: "left",
                        whiteSpace: "normal",
                        borderColor: target.sameTour
                          ? "var(--ant-color-border)"
                          : "#fa8c16",
                      }}
                    >
                      <Flex
                        justify="space-between"
                        align="center"
                        gap={8}
                        wrap
                      >
                        <Text strong style={{ fontSize: 14 }}>
                          {target.code}
                        </Text>
                        <Tag color="green" style={{ margin: 0 }}>
                          {target.freeSeats} seats free
                        </Tag>
                      </Flex>
                      <Flex
                        gap={6}
                        wrap
                        align="center"
                        style={{
                          fontSize: 12,
                          color: "var(--ant-color-text-secondary)",
                          marginTop: 4,
                        }}
                      >
                        {target.sameTour ? (
                          <span>Same tour</span>
                        ) : (
                          <Tag
                            color="orange"
                            style={{ margin: 0, fontSize: 10 }}
                          >
                            Different tour — confirm
                          </Tag>
                        )}
                        {target.departureTime && (
                          <Tag style={{ margin: 0 }}>
                            {target.departureTime}
                          </Tag>
                        )}
                        <span>· enough seats for {booking.totalPax ?? 0} pax</span>
                      </Flex>
                      {!target.sameTour && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "#fa8c16",
                            marginTop: 4,
                            fontWeight: 600,
                            whiteSpace: "normal",
                          }}
                        >
                          {target.tourName}
                        </div>
                      )}
                    </Button>
                  ))}
                </Flex>
              )}
            </Flex>
          );
        })()}
      </Modal>
    </Card>
  );
}
