"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Drawer,
  Empty,
  Flex,
  Modal,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Tag,
  TimePicker,
  Tooltip,
  Typography,
  theme as antdTheme,
} from "antd";
import { message } from "@/lib/antd-message";
import type { DatePickerProps } from "antd";
import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  FilterOutlined,
  GlobalOutlined,
  LoadingOutlined,
  MailOutlined,
  PlusOutlined,
  SendOutlined,
  ThunderboltOutlined,
  ScheduleOutlined,
  SyncOutlined,
  TeamOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import dayjs, { Dayjs } from "dayjs";
import isSameOrBefore from "dayjs/plugin/isSameOrBefore";
import isSameOrAfter from "dayjs/plugin/isSameOrAfter";

dayjs.extend(isSameOrBefore);
dayjs.extend(isSameOrAfter);
import { api, getErrorMessage } from "@/lib/api";
import { useApp } from "@/lib/app-context";
import { hcmDateKey } from "@/lib/hcm-date";
import type {
  BoardCrew,
  BoardItem,
  BookingItem,
  MoveTargetOption,
} from "./types";
import { TYPE_META, sortByDate, timeSlotColor } from "./types";
import AssignmentListDrawer from "./AssignmentListDrawer";
import BoardColumn from "./BoardColumn";
import { getDraggingBookingId } from "./BoardCard";
import BookingAdditionsModal from "./BookingAdditionsModal";
import ConfirmFinishedModal from "./ConfirmFinishedModal";
import CrewAvailabilityDrawer from "./CrewAvailabilityDrawer";
import VerifyReportModal from "./VerifyReportModal";
import TourTemplateModal from "./TourTemplateModal";
import RegionManagerModal from "./RegionManagerModal";
import {
  PartnerHandoffModal,
  PartnerReturnModal,
} from "./PartnerHandoffModal";
import { useSocket } from "@/lib/use-socket";

const { Text } = Typography;
const GENERAL_REGION_KEY = "__general__";

/** Normalize "7:30" / "07:30" / "07:30:00" to "07:30" for slot checks. */
function normalizeSlot(value?: string | null): string {
  const raw = String(value ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw);
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : raw;
}
const TOUR_FILTER_PALETTE = [
  "#1677ff",
  "#fa8c16",
  "#52c41a",
  "#722ed1",
  "#eb2f96",
  "#13c2c2",
  "#faad14",
  "#2f54eb",
  "#a0d911",
  "#f5222d",
];
function tourFilterColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return TOUR_FILTER_PALETTE[hash % TOUR_FILTER_PALETTE.length];
}

type AutoDispatchSettings = {
  enabled: boolean;
  cron: string;
  timezone: string;
  nextRun: string | null;
};

type PickupReminderSettings = {
  enabled: boolean;
  time: string;
  timezone: string;
};

const DAILY_CRON = /^\s*(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*\s*$/;

function cronToTime(cron: string): Dayjs | null {
  const match = DAILY_CRON.exec(cron);
  if (!match) return null;
  return dayjs().hour(Number(match[2])).minute(Number(match[1])).second(0);
}

function timeToCron(time: Dayjs): string {
  return `${time.minute()} ${time.hour()} * * *`;
}

function hhmmToTime(value: string): Dayjs {
  const [hours, minutes] = value.split(":").map(Number);
  return dayjs().hour(hours).minute(minutes).second(0);
}

function BoardLoadingOverlay({ text }: { text: string }) {
  const { token } = antdTheme.useToken();
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        background: "rgba(255, 255, 255, 0.55)",
        backdropFilter: "blur(2px)",
      }}
    >
      <LoadingOutlined
        spin
        style={{ fontSize: 42, color: token.colorPrimary }}
      />
      <Text type="secondary" style={{ fontSize: 14, letterSpacing: 0.3 }}>
        {text}
      </Text>
    </div>
  );
}

export default function DispatchBoard({
  open,
  onClose,
  onChanged,
  canUpdateAssignment,
}: {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
  canUpdateAssignment: boolean;
}) {
  const { token } = antdTheme.useToken();
  const { on } = useSocket();
  const { user } = useApp();
  const isAdmin = user?.role === "ADMIN";
  const canManageRegions =
    isAdmin || (user?.permissions ?? []).includes("region.manage");

  const [boardData, setBoardData] = useState<BoardItem[]>([]);
  const [boardLoading, setBoardLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sealInfo, setSealInfo] = useState<{
    sealed: boolean;
    urgent: boolean;
    autoMode: boolean;
    cutoffTime: string;
    cutoffAt: string;
    openTime: string;
    windowOpen: boolean;
    windowOpensAt: string;
  } | null>(null);
  const [templateTarget, setTemplateTarget] = useState<BoardItem | null>(null);
  const [crew, setCrew] = useState<BoardCrew>({ guides: [], drivers: [] });
  const [confirmingId] = useState<string | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [finishing, setFinishing] = useState<BoardItem | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<BoardItem | null>(null);
  const [filterDate, setFilterDate] = useState<Dayjs>(() => dayjs().add(7, "hour").startOf("day"));
  const [tourFilter, setTourFilter] = useState<string[]>([]);
  const [timeFilter, setTimeFilter] = useState<string | null>(null);
  const [regionFilter, setRegionFilter] = useState<string | null>(null);
  const [regionsOpen, setRegionsOpen] = useState(false);
  useEffect(() => {
    setTourFilter([]);
    setTimeFilter(null);
    setRegionFilter(null);
  }, [filterDate]);
  const [additionsTarget, setAdditionsTarget] = useState<BoardItem | null>(null);
  const [moneyVersion, setMoneyVersion] = useState(0);
  const [partnerTarget, setPartnerTarget] = useState<BoardItem | null>(null);
  const [partnerReturnTarget, setPartnerReturnTarget] =
    useState<BoardItem | null>(null);
  const [crewAvailOpen, setCrewAvailOpen] = useState(false);
  const [assignmentListOpen, setAssignmentListOpen] = useState(false);
  const [autoAssign, setAutoAssign] = useState(false);
  const [autoDispatch, setAutoDispatch] =
    useState<AutoDispatchSettings | null>(null);
  const [autoDispatchSaving, setAutoDispatchSaving] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState("12:00");
  const [dispatchOpenSaving, setDispatchOpenSaving] = useState(false);
  const [dispatchWindowEnabled, setDispatchWindowEnabled] = useState(true);
  const [dispatchWindowEnabledSaving, setDispatchWindowEnabledSaving] =
    useState(false);
  const [recallCutoff, setRecallCutoff] = useState("06:00");
  const [recallCutoffSaving, setRecallCutoffSaving] = useState(false);
  const [pickupReminder, setPickupReminder] =
    useState<PickupReminderSettings | null>(null);
  const [pickupReminderSaving, setPickupReminderSaving] = useState(false);
  const [reminderModeSavingId, setReminderModeSavingId] = useState<
    string | null
  >(null);
  const [reminderSendingId, setReminderSendingId] = useState<string | null>(
    null,
  );

  const loadBoard = useCallback((background = false) => {
    if (background) setRefreshing(true);
    else setBoardLoading(true);
    api
      .get("/assignments/board")
      .then((r) => {
        const data: BoardItem[] = r.data ?? [];
        console.log('[DispatchBoard] API returned:', data.map(a => ({
          id: a.id,
          code: a.code,
          tourName: a.tourName,
          startDate: a.startDate,
          endDate: a.endDate,
          status: a.status,
          tourType: a.tourType,
          totalPax: a.totalPax,
          guide: a.guide?.name,
          driver: a.driver?.name,
          bookings: a.bookings?.length
        })));
        console.log('[DispatchBoard] Filter date:', dayjs().format('YYYY-MM-DD'));
        setBoardData(data);
      })
      .catch((e) => message.error(getErrorMessage(e, "Failed to load board")))
      .finally(() => {
        setBoardLoading(false);
        setRefreshing(false);
      });
  }, []);

  // Real-time board updates via WebSocket
  useEffect(() => {
    const cleanup = on('board:refresh', () => {
      console.log('[DispatchBoard] Real-time refresh triggered');
      loadBoard(true);
    });
    return cleanup;
  }, [on, loadBoard]);

  useEffect(() => {
    if (open) {
      setFilterDate(dayjs().startOf("day"));
      loadBoard();
      api
        .get("/assignments/board/mode")
        .then((r) => setAutoAssign(r.data?.mode === "AUTO_ASSIGN"))
        .catch(() => {});
      api
        .get("/assignments/board/crew")
        .then((r) => setCrew(r.data ?? { guides: [], drivers: [] }))
        .catch(() => setCrew({ guides: [], drivers: [] }));
      api
        .get("/assignments/board/auto-dispatch")
        .then((r) => setAutoDispatch(r.data ?? null))
        .catch(() => setAutoDispatch(null));
      api
        .get("/assignments/board/dispatch-window")
        .then((r) => {
          setDispatchOpen(r.data?.time ?? "12:00");
          setDispatchWindowEnabled(r.data?.enabled ?? true);
        })
        .catch(() => {
          setDispatchOpen("12:00");
          setDispatchWindowEnabled(true);
        });
      api
        .get("/assignments/board/recall-cutoff")
        .then((r) => setRecallCutoff(r.data?.time ?? "06:00"))
        .catch(() => setRecallCutoff("06:00"));
      api
        .get("/assignments/board/pickup-reminder")
        .then((r) => setPickupReminder(r.data ?? null))
        .catch(() => setPickupReminder(null));
    }
  }, [open, loadBoard]);

  const refreshSeal = useCallback(async () => {
    try {
      const { data } = await api.get("/assignments/board/seal", {
        params: { date: filterDate.format("YYYY-MM-DD") },
      });
      setSealInfo(data ?? null);
    } catch {
      setSealInfo(null);
    }
  }, [filterDate]);

  useEffect(() => {
    void refreshSeal();
  }, [refreshSeal]);

  const saveAutoDispatch = async (patch: {
    enabled?: boolean;
    cron?: string;
  }) => {
    if (!canUpdateAssignment) return;
    setAutoDispatchSaving(true);
    try {
      const r = await api.put("/assignments/board/auto-dispatch", patch);
      setAutoDispatch(r.data ?? null);
      message.success("Scheduled auto-dispatch updated");
      void refreshSeal();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update auto-dispatch"));
    } finally {
      setAutoDispatchSaving(false);
    }
  };

  const saveDispatchOpen = async (time: Dayjs) => {
    if (!canUpdateAssignment) return;
    const value = time.format("HH:mm");
    setDispatchOpenSaving(true);
    try {
      const r = await api.put("/assignments/board/dispatch-window", {
        time: value,
      });
      setDispatchOpen(r.data?.time ?? value);
      if (typeof r.data?.enabled === "boolean") {
        setDispatchWindowEnabled(r.data.enabled);
      }
      message.success("Dispatch window opening time updated");
      void refreshSeal();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update dispatch opening time"));
    } finally {
      setDispatchOpenSaving(false);
    }
  };

  const saveDispatchWindowEnabled = async (enabled: boolean) => {
    if (!canUpdateAssignment) return;
    setDispatchWindowEnabledSaving(true);
    try {
      const r = await api.put("/assignments/board/dispatch-window", {
        enabled,
      });
      setDispatchWindowEnabled(r.data?.enabled ?? enabled);
      if (r.data?.time) setDispatchOpen(r.data.time);
      message.success(
        enabled
          ? "Dispatch window ON — time window enforced"
          : "Dispatch window OFF — dispatch and crew changes allowed anytime",
      );
      void refreshSeal();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update dispatch window"));
    } finally {
      setDispatchWindowEnabledSaving(false);
    }
  };

  const saveRecallCutoff = async (time: Dayjs) => {
    if (!canUpdateAssignment) return;
    const value = time.format("HH:mm");
    setRecallCutoffSaving(true);
    try {
      const r = await api.put("/assignments/board/recall-cutoff", {
        time: value,
      });
      setRecallCutoff(r.data?.time ?? value);
      message.success("Recall cutoff updated");
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update recall cutoff"));
    } finally {
      setRecallCutoffSaving(false);
    }
  };

  const savePickupReminder = async (patch: {
    enabled?: boolean;
    time?: string;
  }) => {
    if (!canUpdateAssignment) return;
    setPickupReminderSaving(true);
    try {
      const r = await api.put("/assignments/board/pickup-reminder", patch);
      setPickupReminder(r.data ?? null);
      message.success("Pickup reminder schedule updated");
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update pickup reminders"));
    } finally {
      setPickupReminderSaving(false);
    }
  };

  const changeReminderMode = async (
    assignment: BoardItem,
    mode: "AUTO" | "MANUAL",
  ) => {
    if (!canUpdateAssignment) return;
    setReminderModeSavingId(assignment.id);
    try {
      await api.put(`/assignments/${assignment.id}/pickup-reminder-mode`, {
        mode,
      });
      setBoardData((prev) =>
        prev.map((a) =>
          a.id === assignment.id ? { ...a, pickupReminderMode: mode } : a,
        ),
      );
      message.success(
        mode === "AUTO"
          ? "Reminder set to Auto — it will send before pickup."
          : "Reminder set to Manual — use Send reminder when ready.",
      );
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update reminder mode"));
    } finally {
      setReminderModeSavingId(null);
    }
  };

  const sendPickupReminder = async (assignment: BoardItem) => {
    if (!canUpdateAssignment) return;
    setReminderSendingId(assignment.id);
    try {
      const r = await api.post(`/assignments/${assignment.id}/pickup-reminder`);
      const sent = Number(r.data?.sent ?? 0);
      const failed = Number(r.data?.failed ?? 0);
      const eligible = Number(r.data?.eligible ?? 0);
      if (sent === 0 && eligible === 0) {
        message.warning("No guest on this trip has a reminder email.");
      } else if (failed > 0) {
        message.warning(
          `Reminder sent to ${sent} guest(s); ${failed} failed and will retry automatically.`,
        );
      } else {
        message.success(`Reminder sent to ${sent} guest(s).`);
      }
      loadBoard(true);
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to send pickup reminder"));
    } finally {
      setReminderSendingId(null);
    }
  };

  const changeCrew = async (
    assignment: BoardItem,
    field: "guideId",
    userId: string | null,
  ) => {
    if (!canUpdateAssignment) return;
    try {
      await api.put(`/assignments/${assignment.id}`, { [field]: userId });
      message.success(
        userId
          ? `Reassigned guide for bus "${assignment.code}"`
          : `Removed guide from bus "${assignment.code}"`,
      );
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update guide"));
    }
  };

  const confirmTour = (assignment: BoardItem) => {
    setFinishing(assignment);
  };

  const openVerify = (assignment: BoardItem) => {
    setVerifyTarget(assignment);
  };

  const openReject = (assignment: BoardItem) => {
    // We'll use the same modal but with a different action
    // For now, we'll just use a simple confirm with message
    // In a more complete implementation, this would open a modal with a message input
    // For now, we'll use the browser's prompt for simplicity
    const message = prompt("Enter rejection reason (required):");
    if (!message?.trim()) {
      message?.trim() ? null : message === null || alert("Rejection reason is required");
      return;
    }
    rejectTourReport(assignment.id, message.trim());
  };

  const rejectTourReport = async (id: string, reason: string) => {
    try {
      await api.put(`/assignments/${id}/tour-report/verify`, {
        status: "REJECTED",
        verificationNotes: reason,
      });
      message.success("Report rejected — guide can resubmit");
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to reject report"));
    }
  };

  const [dispatchProviderTarget, setDispatchProviderTarget] =
    useState<BoardItem | null>(null);
  const [dispatchProviderId, setDispatchProviderId] = useState<string>();
  const [providerOptions, setProviderOptions] = useState<
    { id: string; name: string }[]
  >([]);
  const [providerOptionsLoading, setProviderOptionsLoading] = useState(false);

  const loadProviderOptions = async () => {
    if (providerOptions.length > 0 || providerOptionsLoading) return;
    setProviderOptionsLoading(true);
    try {
      const r = await api.get("/transportation-providers");
      const list = Array.isArray(r.data) ? r.data : r.data?.data ?? [];
      setProviderOptions(
        list.map((p: any) => ({ id: String(p.id), name: p.name ?? "Provider" })),
      );
    } catch {
      setProviderOptions([]);
    } finally {
      setProviderOptionsLoading(false);
    }
  };

  const needsDispatchProvider = useCallback((assignment: BoardItem) => {
    if (assignment.providerId) return false;
    const driverCompany = assignment.driver?.provider?.isCompany === true;
    return !driverCompany;
  }, []);

  const dispatchAssignment = async (
    assignment: BoardItem,
    providerId?: string,
  ) => {
    if (!providerId && needsDispatchProvider(assignment)) {
      setDispatchProviderTarget(assignment);
      setDispatchProviderId(undefined);
      void loadProviderOptions();
      return;
    }
    setDispatchingId(assignment.id);
    try {
      await api.put(`/assignments/${assignment.id}/status`, {
        status: "DISPATCHED",
        ...(providerId ? { providerId } : {}),
      });
      message.success(
        `Bus "${assignment.code}" dispatched — bookings set to ASSIGNED`,
      );
      setDispatchProviderTarget(null);
      setDispatchProviderId(undefined);
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to dispatch bus"));
    } finally {
      setDispatchingId(null);
    }
  };

  const [recallingId, setRecallingId] = useState<string | null>(null);

  const recallAssignment = async (assignment: BoardItem) => {
    setRecallingId(assignment.id);
    try {
      await api.put(`/assignments/${assignment.id}/status`, {
        status: "PENDING",
      });
      message.success(
        `Bus "${assignment.code}" recall dispatched — bookings back to PENDING`,
      );
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to recall dispatch"));
    } finally {
      setRecallingId(null);
    }
  };

  const onRecall = (assignment: BoardItem) => {
    // Server-enforced: recall is blocked after the configured cutoff on the
    // departure day. Before that we recall immediately.
    recallAssignment(assignment);
  };

  const [dispatchingAll, setDispatchingAll] = useState(false);

  const [bulkProviderTargetOpen, setBulkProviderTargetOpen] = useState(false);
  const [bulkProviderId, setBulkProviderId] = useState<string>();

  const dispatchAllBuses = async (providerIds?: Record<string, string>) => {
    if (!providerIds) {
      const driverless = filtered.filter(
        (a) =>
          (a.status === "PENDING" ||
            a.status === "DRAFT_ASSIGNED" ||
            a.status === "TRANSFERRED") &&
          needsDispatchProvider(a),
      );
      if (driverless.length > 0) {
        setBulkProviderTargetOpen(true);
        setBulkProviderId(undefined);
        void loadProviderOptions();
        return;
      }
    }
    setDispatchingAll(true);
    try {
      const r = await api.post(`/assignments/board/dispatch-all`, {
        date: filterDate.format("YYYY-MM-DD"),
        ...(providerIds ? { providerIds } : {}),
      });
      const dispatched = r.data?.dispatched ?? 0;
      const skipped = r.data?.skipped ?? 0;
      const skippedOnLeave = r.data?.skippedOnLeave ?? 0;
      const skippedUnpaid = r.data?.skippedUnpaid ?? 0;
      const skippedUnconfirmed = r.data?.skippedUnconfirmed ?? 0;
      const skippedProvider = r.data?.skippedProvider ?? 0;
      const providerRequested = r.data?.providerRequested ?? 0;
      const skipNotes = [
        skipped > 0 ? `${skipped} no guide/driver` : "",
        skippedOnLeave > 0 ? `${skippedOnLeave} crew unavailable (leave/hold/overlap)` : "",
        skippedUnpaid > 0 ? `${skippedUnpaid} unpaid PayPal` : "",
        skippedUnconfirmed > 0
          ? `${skippedUnconfirmed} freelance guide unconfirmed`
          : "",
        skippedProvider > 0 ? `${skippedProvider} provider incomplete` : "",
      ]
        .filter(Boolean)
        .join(", ");
      if (dispatched > 0) {
        message.success(
          `Dispatched ${dispatched} bus(es)` +
            (providerRequested > 0 ? `, ${providerRequested} provider request(s) sent` : "") +
            (skipNotes ? ` — skipped: ${skipNotes}` : ""),
        );
        setBulkProviderTargetOpen(false);
        setBulkProviderId(undefined);
        loadBoard(true);
        onChanged?.();
      } else if (skipNotes) {
        message.warning(`No bus dispatched — skipped: ${skipNotes}`);
      } else {
        message.info("No buses available to dispatch");
      }
      if (skippedUnconfirmed > 0 || skippedProvider > 0) {
        message.warning(
          `${skippedUnconfirmed} freelance guide(s) unconfirmed and ${skippedProvider} provider/vehicle issue(s). Confirm guides and ensure providers assign driver and vehicle before dispatching those buses.`,
        );
      }
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to dispatch all buses"));
    } finally {
      setDispatchingAll(false);
    }
  };

  const prepareTomorrow = async () => {
    if (!canUpdateAssignment) return;
    setPreparing(true);
    try {
      const r = await api.post("/transport-requests/prepare", {});
      const d = r.data ?? {};
      const summary = [
        `${d.buses ?? 0} bus(es)`,
        `${d.crewAssigned ?? 0} crew assigned`,
        `${d.guideRequestsSent ?? 0} guide request(s)`,
        `${d.companyGuidesAutoConfirmed ?? 0} company guide(s) auto-confirmed`,
        `${d.providersReserved ?? 0} provider(s) reserved`,
        `${d.providerRequestsSent ?? 0} provider request(s)`,
      ].join(" · ");
      const missing = Array.isArray(d.missing) ? d.missing : [];
      if (missing.length > 0) {
        Modal.info({
          title: `Prepared ${d.date ?? "tomorrow"} — review needed`,
          width: 620,
          content: (
            <div>
              <div style={{ marginBottom: 8 }}>{summary}</div>
              <div
                style={{
                  maxHeight: 320,
                  overflowY: "auto",
                  paddingRight: 4,
                }}
              >
                {missing.map((item: any) => (
                  <div key={item.assignmentId} style={{ marginBottom: 8 }}>
                    <strong>{item.code ?? item.assignmentId}</strong>
                    {item.tourName ? ` · ${item.tourName}` : ""}
                    <div style={{ fontSize: 12, color: "#fa8c16" }}>
                      {(item.issues ?? []).join(" · ")}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ),
        });
      } else {
        message.success(`Prepared ${d.date ?? "tomorrow"}: ${summary}`);
      }
      setFilterDate(dayjs().add(1, "day").startOf("day"));
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to prepare tomorrow"));
    } finally {
      setPreparing(false);
    }
  };

  const setAllOrigin = async (origin: "MANUAL" | "AUTO_ASSIGN") => {
    try {
      const { data } = await api.put(`/assignments/board/origin`, { origin });
      // Sync the switch with what the server actually persisted.
      setAutoAssign((data?.mode ?? origin) === "AUTO_ASSIGN");
      message.success(
        `Switched to ${origin === "AUTO_ASSIGN" ? "Auto-assign" : "Manual"}`,
      );
      loadBoard(true);
      void refreshSeal();
      onChanged?.();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to update assignment origins"));
      // Revert the switch to the persisted mode on failure.
      api
        .get("/assignments/board/mode")
        .then((r) => setAutoAssign(r.data?.mode === "AUTO_ASSIGN"))
        .catch(() => {});
    }
  };

  const moveBooking = async (
    bookingId: string,
    toAssignmentId: string,
    beforeBookingId?: string | null,
    position: "before" | "after" = "before",
    options?: { allowDifferentTour?: boolean },
  ) => {
    const source = boardData.find((a) =>
      a.bookings?.some((b) => b.id === bookingId),
    );
    const target = boardData.find((a) => a.id === toAssignmentId);
    const booking = source?.bookings?.find((b) => b.id === bookingId);
    // These used to return silently, so a stale/unknown id looked exactly like
    // drag-and-drop being broken. Say what went wrong instead.
    if (!bookingId || !source || !target) {
      message.error(
        !bookingId
          ? "Could not read the dragged assignment - try again"
          : !source
            ? "That assignment is no longer on the board - refresh and retry"
            : "That bus is no longer on the board - refresh and retry",
      );
      loadBoard(true);
      return;
    }

    // They are not the same tour — cannot put them in the same bus.
    const sourceTourName = source.tourName ?? booking?.tourName;
    const targetTourName =
      target.tourName ?? target.bookings?.[0]?.tourName ?? null;
    if (
      sourceTourName &&
      targetTourName &&
      sourceTourName !== targetTourName &&
      !options?.allowDifferentTour
    ) {
      Modal.confirm({
        title: "Move booking to a different tour?",
        content: (
          <div style={{ fontSize: 13 }}>
            <p style={{ marginBottom: 8 }}>
              Booking <strong>{booking?.bookingRef ?? bookingId}</strong> is
              for <strong>{sourceTourName}</strong>, but bus{" "}
              <strong>{target.code ?? target.id}</strong> is for{" "}
              <strong>{targetTourName}</strong>.
            </p>
            <p style={{ marginBottom: 0 }}>
              Different tours are only merged manually. Continue anyway?
            </p>
          </div>
        ),
        okText: "Move anyway",
        okButtonProps: { danger: true },
        cancelText: "Cancel",
        onOk: () =>
          moveBooking(bookingId, toAssignmentId, beforeBookingId, position, {
            allowDifferentTour: true,
          }),
      });
      return;
    }
    // Tour type mismatch stays blocked (Group vs Private bus).
    if (booking?.tourType && target.tourType && booking.tourType !== target.tourType) {
      message.error(
        `Cannot move booking to a bus with a different tour type. (${booking.tourType} ≠ ${target.tourType})`,
      );
      loadBoard(true);
      return;
    }

    // A bus only accepts bookings with the same departure time slot.
    const bookingSlot = normalizeSlot(booking?.departureTime);
    const targetSlots = new Set(
      (target.bookings ?? [])
        .map((b: any) => normalizeSlot(b.departureTime))
        .filter(Boolean),
    );
    if (
      bookingSlot &&
      targetSlots.size > 0 &&
      !targetSlots.has(bookingSlot)
    ) {
      message.error(
        `Cannot move booking to a bus with a different departure time (${bookingSlot} → ${[...targetSlots].join(", ")}).`,
      );
      loadBoard(true);
      return;
    }

    const sameBus = source.id === toAssignmentId;
    const key = `dd-${bookingId}`;
    message.loading({ content: "Updating bus…", key });

    const insertAt = (order: string[]) => {
      const without = order.filter((id) => id !== bookingId);
      if (beforeBookingId) {
        const at = without.indexOf(beforeBookingId);
        // "after" = insert directly below the anchor; "before" = directly above it.
        if (at === -1) without.push(bookingId);
        else without.splice(position === "after" ? at + 1 : at, 0, bookingId);
      } else {
        without.push(bookingId);
      }
      return without;
    };

    try {
      if (sameBus) {
        const order = insertAt(target.bookings?.map((b) => b.id) ?? []);
        await api.post(`/assignments/${target.id}/bookings/reorder`, {
          bookingIds: order,
        });
        message.success({ content: "Booking reordered in bus", key });
      } else {
        await api.put(
          `/assignments/${source.id}/bookings/${bookingId}/move`,
          {
            toAssignmentId,
            allowDifferentTour: options?.allowDifferentTour === true,
          },
        );
        const updated = await api
          .get(`/assignments/${toAssignmentId}`)
          .then((r) => r.data);
        // The move already appended the booking on the server. Apply the
        // requested drop position as well (buses stay open, no sealing).
        const order = insertAt(updated.bookings?.map((b: any) => b.id) ?? []);
        if (order.length > 1) {
          await api.post(`/assignments/${toAssignmentId}/bookings/reorder`, {
            bookingIds: order,
          });
        }
        message.success({ content: "Booking moved between buses", key });
      }
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error({
        content: getErrorMessage(e, "Failed to update booking"),
        key,
      });
      // A move can succeed before the follow-up reorder fails; reload so the
      // board reflects what is actually stored instead of looking unchanged.
      loadBoard(true);
      onChanged?.();
    }
  };

  /**
   * Buses that can accept this booking: same tour, date, tour type, departure
   * time, open for changes, and enough free seats for the booking's pax.
   */
  const getMoveTargets = (
    booking: BookingItem,
    source: BoardItem,
  ): MoveTargetOption[] => {
    const sourceTour = source.tourName ?? booking.tourName ?? null;
    const sourceType = source.tourType ?? booking.tourType ?? null;
    const sourceDay = source.startDate ? hcmDateKey(source.startDate) : null;
    const bookingSlot = normalizeSlot(booking.departureTime);
    const bookingPax = Number(booking.totalPax ?? 0);
    const targets: MoveTargetOption[] = boardData
      .filter((target) => {
        if (target.id === source.id) return false;
        if (target.status !== "PENDING" && target.status !== "DISPATCHED") {
          return false;
        }
        const targetType =
          target.tourType ?? target.bookings?.[0]?.tourType ?? null;
        if (sourceType && targetType && targetType !== sourceType) return false;
        if (
          sourceDay &&
          target.startDate &&
          hcmDateKey(target.startDate) !== sourceDay
        ) {
          return false;
        }
        const slots = new Set(
          (target.bookings ?? [])
            .map((x) => normalizeSlot(x.departureTime))
            .filter(Boolean),
        );
        if (slots.size > 1) return false;
        if (slots.size === 1) {
          if (!bookingSlot || !slots.has(bookingSlot)) return false;
        }
        const cap = Math.min(Number(target.vehicle?.capacity ?? 12) || 12, 12);
        const used = (target.bookings ?? []).reduce(
          (sum, x) => sum + (x.totalPax ?? 0),
          0,
        );
        return cap - used >= bookingPax;
      })
      .map((target) => {
        const cap = Math.min(Number(target.vehicle?.capacity ?? 12) || 12, 12);
        const used = (target.bookings ?? []).reduce(
          (sum, x) => sum + (x.totalPax ?? 0),
          0,
        );
        const slot =
          (target.bookings ?? [])
            .map((x) => normalizeSlot(x.departureTime))
            .find(Boolean) ?? null;
        const targetTour =
          target.tourName ?? target.bookings?.[0]?.tourName ?? "";
        return {
          id: target.id,
          code: target.code ?? target.id,
          tourName: targetTour,
          sameTour: !sourceTour || !targetTour || sourceTour === targetTour,
          departureTime: slot,
          freeSeats: cap - used,
        };
      });
    // Same-tour buses first; other tours remain available via manual override.
    return targets.sort(
      (a, b) => Number(b.sameTour) - Number(a.sameTour),
    );
  };

  /**
   * Buses that can receive ALL bookings from this source bus: same date, tour
   * type, departure time, and enough free seats for the whole source pax.
   * Different-tour targets are kept and require manual confirmation.
   */
  const getMergeTargets = (source: BoardItem): MoveTargetOption[] => {
    const sourceBookings = (source.bookings ?? []).filter(
      (b) => b.status !== "CANCELED",
    );
    if (sourceBookings.length === 0) return [];
    const sourcePax = sourceBookings.reduce(
      (sum, b) => sum + (b.totalPax ?? 0),
      0,
    );
    const sourceTours = new Set(
      sourceBookings
        .map((b) => b.tourName ?? source.tourName)
        .filter(Boolean),
    );
    const sourceType =
      source.tourType ?? sourceBookings[0]?.tourType ?? null;
    const sourceDay = source.startDate ? hcmDateKey(source.startDate) : null;
    const targets: MoveTargetOption[] = boardData
      .filter((target) => target.id !== source.id)
      .filter(
        (target) =>
          !sourceDay ||
          !target.startDate ||
          hcmDateKey(target.startDate) === sourceDay,
      )
      .map((target) => {
        const cap = Math.min(Number(target.vehicle?.capacity ?? 12) || 12, 12);
        const used = (target.bookings ?? []).reduce(
          (sum, x) => sum + (x.totalPax ?? 0),
          0,
        );
        const slots = new Set(
          (target.bookings ?? [])
            .map((x) => normalizeSlot(x.departureTime))
            .filter(Boolean),
        );
        const slot =
          (target.bookings ?? [])
            .map((x) => normalizeSlot(x.departureTime))
            .find(Boolean) ?? null;
        const targetTour =
          target.tourName ?? target.bookings?.[0]?.tourName ?? "";
        const targetType =
          target.tourType ?? target.bookings?.[0]?.tourType ?? null;
        const sameTour =
          Boolean(targetTour) &&
          sourceTours.size > 0 &&
          [...sourceTours].every((t) => t === targetTour);
        let reason: string | null = null;
        if (
          target.status !== "PENDING" &&
          target.status !== "DISPATCHED"
        ) {
          reason = `Bus is ${target.status}`;
        } else if (
          sourceType &&
          targetType &&
          targetType !== sourceType
        ) {
          reason = `Different tour type (${String(targetType).replace("_", " ")})`;
        } else if (slots.size > 1) {
          reason = "Bus has mixed departure times";
        } else if (
          slots.size === 1 &&
          sourceBookings.some((b) => {
            const s = normalizeSlot(b.departureTime);
            return !s || !slots.has(s);
          })
        ) {
          reason = `Different departure time${slot ? ` (${slot})` : ""}`;
        } else if (used + sourcePax > cap) {
          const free = Math.max(0, cap - used);
          reason = `Only ${free} seats free — needs ${sourcePax} pax`;
        }
        return {
          id: target.id,
          code: target.code ?? target.id,
          tourName: targetTour,
          sameTour,
          departureTime: slot,
          freeSeats: Math.max(0, cap - used),
          available: !reason,
          reason,
        };
      });
    return targets.sort(
      (a, b) =>
        Number(b.available ?? true) - Number(a.available ?? true) ||
        Number(b.sameTour) - Number(a.sameTour) ||
        (a.code ?? "").localeCompare(b.code ?? ""),
    );
  };

  /** Merge all bookings of one bus into another bus (manual). */
  const mergeBusInto = async (
    sourceId: string,
    targetId: string,
    options?: { allowDifferentTour?: boolean },
  ) => {
    const source = boardData.find((a) => a.id === sourceId);
    const target = boardData.find((a) => a.id === targetId);
    if (!source || !target) {
      message.error("That bus is no longer on the board — refresh and retry");
      loadBoard(true);
      return;
    }
    const sourceBookings = (source.bookings ?? []).filter(
      (b) => b.status !== "CANCELED",
    );
    const targetTour =
      target.tourName ?? target.bookings?.[0]?.tourName ?? null;
    const sourceTours = [
      ...new Set(
        sourceBookings
          .map((b) => b.tourName ?? source.tourName)
          .filter(Boolean),
      ),
    ];
    const hasDifferentTour =
      !!targetTour &&
      sourceTours.some((name) => name && name !== targetTour);
    if (hasDifferentTour && !options?.allowDifferentTour) {
      Modal.confirm({
        title: "Merge buses with different tours?",
        content: (
          <div style={{ fontSize: 13 }}>
            <p style={{ marginBottom: 8 }}>
              Bus <strong>{source.code ?? source.id}</strong> has tour(s):{" "}
              <strong>{sourceTours.join(", ")}</strong>.
            </p>
            <p style={{ marginBottom: 8 }}>
              Target bus <strong>{target.code ?? target.id}</strong> is for:{" "}
              <strong>{targetTour}</strong>.
            </p>
            <p style={{ marginBottom: 0 }}>
              All bookings will be moved to the target bus and the source bus
              will be removed if empty. Continue anyway?
            </p>
          </div>
        ),
        okText: "Merge anyway",
        okButtonProps: { danger: true },
        cancelText: "Cancel",
        onOk: () =>
          mergeBusInto(sourceId, targetId, { allowDifferentTour: true }),
      });
      return;
    }
    message.loading({ content: "Merging buses…", key: "merge-bus" });
    try {
      const { data } = await api.post(`/assignments/${sourceId}/merge-into`, {
        targetAssignmentId: targetId,
        allowDifferentTour: options?.allowDifferentTour === true,
      });
      message.success({
        content: `Merged ${source.code ?? source.id} into ${data?.code ?? target.code ?? target.id}`,
        key: "merge-bus",
      });
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error({
        content: getErrorMessage(e, "Could not merge buses"),
        key: "merge-bus",
      });
      loadBoard(true);
    }
  };

  /** Undo a merge/move: take out all bookings that came from one source bus. */
  const restoreMovedBookings = async (
    targetId: string,
    sourceCode: string,
    batchId?: string,
  ) => {
    if (!targetId || !sourceCode || !canUpdateAssignment) return;
    message.loading({
      content: `Taking out bookings from ${sourceCode}…`,
      key: "restore-moved",
    });
    try {
      const { data } = await api.post(`/assignments/${targetId}/restore-moved`, {
        sourceCode,
        ...(batchId ? { batchId } : {}),
      });
      const count = data?.bookings?.length ?? 0;
      message.success({
        content: `Restored ${data?.code ?? sourceCode}${count ? ` (${count} booking${count === 1 ? "" : "s"})` : ""}`,
        key: "restore-moved",
      });
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error({
        content: getErrorMessage(e, "Could not take out moved bookings"),
        key: "restore-moved",
      });
      loadBoard(true);
    }
  };

  /** Manually split one booking out of its current bus into a new bus. */
  const splitBookingToNewBus = async (bookingId: string) => {
    if (!bookingId || !canUpdateAssignment) return;
    message.loading({ content: "Creating new bus…", key: "split-bus" });
    try {
      const { data } = await api.post("/assignments/from-booking", {
        bookingId,
      });
      message.success({
        content: `Created new bus ${data?.code ?? ""} for ${data?.tourName ?? "this booking"}`,
        key: "split-bus",
      });
      loadBoard(true);
      onChanged?.();
    } catch (e) {
      message.error({
        content: getErrorMessage(e, "Could not create a new bus"),
        key: "split-bus",
      });
      loadBoard(true);
    }
  };

  const filtered = useMemo(
    () => {
      const result = boardData.filter((a) => {
        // Only show tours whose DEPARTURE (start) date matches the selected
        // date. Multi-day tours are shown only on the day they start, so the
        // board for today never lists buses from previous days.
        const start = dayjs(a.startDate).add(7, "hour").startOf("day");
        return start.isSame(filterDate.startOf("day"));
      });
      return result;
    },
    [boardData, filterDate],
  );

  // Tour filter buttons: every tour that has buses for the selected date.
  const tourOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of filtered) {
      const name = (a.tourName ?? "").trim() || "Untitled tour";
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [filtered]);

  useEffect(() => {
    if (tourFilter.length === 0) return;
    const available = new Set(tourOptions.map((tour) => tour.name));
    setTourFilter((prev) => {
      const next = prev.filter((name) => available.has(name));
      return next.length === prev.length ? prev : next;
    });
  }, [tourFilter, tourOptions]);

  const tourFiltered = useMemo(() => {
    if (tourFilter.length === 0) return filtered;
    const selected = new Set(tourFilter);
    return filtered.filter((a) =>
      selected.has((a.tourName ?? "").trim() || "Untitled tour"),
    );
  }, [filtered, tourFilter]);

  // Time filter buttons: departure slots present for the selected date/tour.
  const timeOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of tourFiltered) {
      const time = (a.departureTime ?? "").trim();
      if (!time) continue;
      map.set(time, (map.get(time) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([time, count]) => ({ time, count }))
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [tourFiltered]);

  useEffect(() => {
    if (timeFilter && !timeOptions.some((option) => option.time === timeFilter)) {
      setTimeFilter(null);
    }
  }, [timeFilter, timeOptions]);

  const timeFiltered = useMemo(
    () =>
      timeFilter
        ? tourFiltered.filter(
            (a) => (a.departureTime ?? "").trim() === timeFilter,
          )
        : tourFiltered,
    [tourFiltered, timeFilter],
  );

  // Region filter buttons: regions present for the filtered date/tour/time set
  // (the backend already hides regions the current user cannot access).
  const regionOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; color?: string | null; count: number }
    >();
    for (const a of timeFiltered) {
      if (!a.regionId) continue;
      const cur = map.get(a.regionId) ?? {
        id: a.regionId,
        name: a.regionName ?? "Region",
        color: a.regionColor ?? null,
        count: 0,
      };
      cur.count += 1;
      map.set(a.regionId, cur);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [timeFiltered]);

  useEffect(() => {
    if (
      regionFilter &&
      regionFilter !== GENERAL_REGION_KEY &&
      !regionOptions.some((region) => region.id === regionFilter)
    ) {
      setRegionFilter(null);
    }
  }, [regionFilter, regionOptions]);

  const visibleFiltered = useMemo(() => {
    if (!regionFilter || regionFilter === GENERAL_REGION_KEY) {
      return regionFilter === GENERAL_REGION_KEY
        ? timeFiltered.filter((a) => !a.regionId)
        : timeFiltered;
    }
    return timeFiltered.filter((a) => a.regionId === regionFilter);
  }, [timeFiltered, regionFilter]);

  const dispatchableDriverlessBuses = useMemo(
    () =>
      visibleFiltered.filter(
        (a) =>
          (a.status === "PENDING" ||
            a.status === "DRAFT_ASSIGNED" ||
            a.status === "TRANSFERRED") &&
          needsDispatchProvider(a),
      ),
    [visibleFiltered, providerOptions.length],
  );

  // General board = tours that are not assigned to any region.
  const realItems = useMemo(
    () => timeFiltered.filter((a) => !a.regionId).sort(sortByDate),
    [timeFiltered],
  );
  const groupItems = useMemo(
    () => realItems.filter((a) => a.tourType === "GROUP_TOUR"),
    [realItems],
  );
  const privateItems = useMemo(
    () => realItems.filter((a) => a.tourType === "PRIVATE_TOUR"),
    [realItems],
  );
  const otherItems = useMemo(
    () =>
      realItems.filter(
        (a) => a.tourType !== "GROUP_TOUR" && a.tourType !== "PRIVATE_TOUR",
      ),
    [realItems],
  );

  // Region tables: all regional buses grouped by their region/branch.
  const regionTables = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        color?: string | null;
        items: BoardItem[];
      }
    >();
    for (const a of timeFiltered) {
      if (!a.regionId) continue;
      const cur = map.get(a.regionId) ?? {
        id: a.regionId,
        name: a.regionName ?? "Region",
        color: a.regionColor ?? null,
        items: [],
      };
      cur.items.push(a);
      map.set(a.regionId, cur);
    }
    return [...map.values()]
      .map((region) => ({
        ...region,
        items: region.items.sort(sortByDate),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [timeFiltered]);

  const shownRegionTables = useMemo(() => {
    if (!regionFilter) return regionTables;
    if (regionFilter === GENERAL_REGION_KEY) return [];
    return regionTables.filter((table) => table.id === regionFilter);
  }, [regionTables, regionFilter]);
  const showGeneralBoard =
    regionFilter === null || regionFilter === GENERAL_REGION_KEY;

  const bookingDates = useMemo(() => {
    const dates = new Set<string>();
    for (const a of boardData) {
      const start = dayjs(a.startDate).add(7, "hour");
      dates.add(start.format("YYYY-MM-DD"));
    }
    return dates;
  }, [boardData]);
  const today = dayjs().add(7, "hour").startOf("day");
  const isFilterToday = filterDate.startOf("day").isSame(today);
  // The backend preloads trips from 30 days back to 90 days ahead
  // (BOARD_LOOKBACK_DAYS in assignments.service.ts). Picking a date outside that
  // window would show "No tours on this date" even when trips exist → block it.
  const minLoadedDate = today.subtract(30, "day");
  const maxLoadedDate = today.add(90, "day");
  const isOutsideLoadedWindow = (d: Dayjs) =>
    d.startOf("day").isBefore(minLoadedDate) ||
    d.startOf("day").isAfter(maxLoadedDate);

  const stats = useMemo(
    () => ({
      pending: visibleFiltered.filter((a) => a.status === "PENDING").length,
      dispatched: visibleFiltered.filter((a) => a.status === "DISPATCHED").length,
      verifying: visibleFiltered.filter((a) => a.status === "VERIFYING").length,
      group: groupItems.length,
      private: privateItems.length,
      other: otherItems.length,
      regional: visibleFiltered.filter((a) => a.status === "REGIONAL").length,
      total: visibleFiltered.length,
    }),
    [visibleFiltered, groupItems, privateItems, otherItems],
  );

  const renderDateCell: NonNullable<DatePickerProps["cellRender"]> = (
    current,
    info,
  ) => {
    if (info.type !== "date") return info.originNode;
    const dateStr = (current as Dayjs).format("YYYY-MM-DD");
    const hasBookings = bookingDates.has(dateStr);
    const isToday = dateStr === today.format("YYYY-MM-DD");
    const isSelected = dateStr === filterDate.format("YYYY-MM-DD");
    return (
      <div style={{ position: "relative" }}>
        {info.originNode}
        {hasBookings && !isSelected && (
          <div
            style={{
              position: "absolute",
              bottom: 1,
              left: "50%",
              transform: "translateX(-50%)",
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: isToday ? "#52c41a" : "#1677ff",
            }}
          />
        )}
      </div>
    );
  };

  const dispatchProviderModal = (
    <Modal
      open={!!dispatchProviderTarget}
      title="Choose provider for dispatch"
      okText="Dispatch bus"
      okButtonProps={{
        disabled: !dispatchProviderId,
        loading: !!dispatchingId,
      }}
      onCancel={() => {
        if (dispatchingId) return;
        setDispatchProviderTarget(null);
        setDispatchProviderId(undefined);
      }}
      onOk={() => {
        if (dispatchProviderTarget && dispatchProviderId) {
          void dispatchAssignment(dispatchProviderTarget, dispatchProviderId);
        }
      }}
    >
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        <Text type="secondary">
          {dispatchProviderTarget
            ? `Bus "${dispatchProviderTarget.code}" has no company driver. Choose an external provider before dispatch.`
            : "Choose an external provider before dispatch."}
        </Text>
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Select provider"
          loading={providerOptionsLoading}
          value={dispatchProviderId}
          onChange={setDispatchProviderId}
          options={providerOptions.map((p) => ({ value: p.id, label: p.name }))}
          style={{ width: "100%" }}
        />
      </Space>
    </Modal>
  );

  const bulkDispatchProviderModal = (
    <Modal
      open={bulkProviderTargetOpen}
      title="Choose provider for driverless buses"
      okText="Dispatch all"
      okButtonProps={{ disabled: !bulkProviderId, loading: dispatchingAll }}
      onCancel={() => {
        if (dispatchingAll) return;
        setBulkProviderTargetOpen(false);
        setBulkProviderId(undefined);
      }}
      onOk={() => {
        if (!bulkProviderId) return;
        const providerIds = Object.fromEntries(
          dispatchableDriverlessBuses.map((a) => [a.id, bulkProviderId]),
        );
        void dispatchAllBuses(providerIds);
      }}
    >
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        <Text type="secondary">
          {dispatchableDriverlessBuses.length} bus(es) have no company driver.
          Select one external provider to dispatch them to.
        </Text>
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Select provider"
          loading={providerOptionsLoading}
          value={bulkProviderId}
          onChange={setBulkProviderId}
          options={providerOptions.map((p) => ({ value: p.id, label: p.name }))}
          style={{ width: "100%" }}
        />
      </Space>
    </Modal>
  );

  const scheduleSettings = (
    <>
            <Flex
              className="dispatch-board-schedule"
              wrap
              gap={10}
              align="center"
              justify="space-between"
              style={{ marginTop: 12 }}
            >
              <Space wrap size={8} align="center">
                <Tooltip title="ON: buses can only be dispatched and crew changed between this opening time and the cutoff on the day before departure. OFF: flexible mode — admin can dispatch and change crew whenever they want.">
                  <ClockCircleOutlined style={{ color: token.colorPrimary }} />
                </Tooltip>
                <Text strong style={{ fontSize: 12 }}>
                  Dispatch window
                </Text>
                <Tooltip
                  title={
                    dispatchWindowEnabled
                      ? "Turn OFF to allow dispatch and crew changes at any time"
                      : "Turn ON to enforce the configured time window"
                  }
                >
                  <Switch
                    size="small"
                    checked={dispatchWindowEnabled}
                    loading={dispatchWindowEnabledSaving}
                    disabled={!canUpdateAssignment}
                    onChange={(enabled) => void saveDispatchWindowEnabled(enabled)}
                  />
                </Tooltip>
                <TimePicker
                  size="small"
                  value={hhmmToTime(dispatchOpen ?? sealInfo?.openTime ?? "12:00")}
                  format="HH:mm"
                  minuteStep={5}
                  allowClear={false}
                  disabled={!canUpdateAssignment || dispatchOpenSaving}
                  onChange={(time) => {
                    if (time) void saveDispatchOpen(time);
                  }}
                  style={{
                    width: 78,
                    opacity: dispatchWindowEnabled ? 1 : 0.55,
                  }}
                />
                <Text
                  style={{
                    fontSize: 12,
                    opacity: dispatchWindowEnabled ? 1 : 0.55,
                  }}
                >
                  – {sealInfo?.cutoffTime ?? "21:00"} HCM · day before
                </Text>
              </Space>
              {!dispatchWindowEnabled ? (
                <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>
                  Always open
                </Tag>
              ) : sealInfo?.sealed ? (
                <Tag color="red" style={{ margin: 0, fontSize: 11 }}>
                  Date sealed
                </Tag>
              ) : sealInfo?.windowOpen ? (
                <Tag color="green" style={{ margin: 0, fontSize: 11 }}>
                  Open now
                </Tag>
              ) : (
                <Tag color="orange" style={{ margin: 0, fontSize: 11 }}>
                  Opens {sealInfo?.openTime ?? "12:00"} HCM
                </Tag>
              )}
            </Flex>

            {autoDispatch && (
              <Flex
                className="dispatch-board-schedule"
                wrap
                gap={10}
                align="center"
                justify="space-between"
                style={{
                  marginTop: 12,
                  paddingTop: 10,
                  borderTop: `1px solid ${token.colorSplit}`,
                }}
              >
                <Space wrap size={8} align="center">
                  <Tooltip title="Automatic dispatch — at this time it fills missing crew, sends guide/provider mails, then dispatches all ready trips that start the next day (default 21:00 HCM). Dates are not sealed: new bookings still join unfull buses at night.">
                    <ScheduleOutlined style={{ color: token.colorPrimary }} />
                  </Tooltip>
                  <Text strong style={{ fontSize: 12 }}>
                    Auto-dispatch
                  </Text>
                  <Switch
                    size="small"
                    checked={autoDispatch.enabled}
                    loading={autoDispatchSaving}
                    disabled={!canUpdateAssignment}
                    onChange={(enabled) => saveAutoDispatch({ enabled })}
                  />
                  <TimePicker
                    size="small"
                    value={cronToTime(autoDispatch.cron)}
                    format="HH:mm"
                    minuteStep={5}
                    allowClear={false}
                    disabled={!canUpdateAssignment}
                    onChange={(time) => {
                      if (time) saveAutoDispatch({ cron: timeToCron(time) });
                    }}
                    style={{ width: 78 }}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {autoDispatch.timezone}
                  </Text>
                  {autoDispatch.enabled ? (
                    autoDispatch.nextRun ? (
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        · Next{" "}
                        {dayjs(autoDispatch.nextRun).format("DD MMM, HH:mm")}
                      </Text>
                    ) : null
                  ) : (
                    <Tooltip title="Automatic dispatch is off — the scheduled crew fill + dispatch job is paused. You can still dispatch the buses by hand.">
                      <Tag style={{ margin: 0, fontSize: 11 }}>Off</Tag>
                    </Tooltip>
                  )}
                </Space>

                <Space wrap size={8} align="center">
                  <Tooltip title="Recall cutoff — after this time on the departure day, a dispatched trip can no longer be recalled to PENDING.">
                    <ClockCircleOutlined
                      style={{ color: token.colorPrimary }}
                    />
                  </Tooltip>
                  <Text strong style={{ fontSize: 12 }}>
                    Recall cutoff
                  </Text>
                  <TimePicker
                    size="small"
                    value={hhmmToTime(recallCutoff)}
                    format="HH:mm"
                    minuteStep={5}
                    allowClear={false}
                    disabled={!canUpdateAssignment || recallCutoffSaving}
                    onChange={(time) => {
                      if (time) saveRecallCutoff(time);
                    }}
                    style={{ width: 78 }}
                  />
                </Space>
              </Flex>
            )}

            {pickupReminder && (
              <Flex
                className="dispatch-board-schedule"
                wrap
                gap={10}
                align="center"
                justify="space-between"
                style={{
                  marginTop: autoDispatch ? 8 : 12,
                  paddingTop: 10,
                  borderTop: `1px solid ${token.colorSplit}`,
                }}
              >
                <Space wrap size={8} align="center">
                  <Tooltip title="Customer pickup reminder — sent to every guest on the tour before pickup. Auto uses the time below; Manual waits for the button on each trip card.">
                    <MailOutlined style={{ color: token.colorPrimary }} />
                  </Tooltip>
                  <Text strong style={{ fontSize: 12 }}>
                    Pickup reminder
                  </Text>
                  <Switch
                    size="small"
                    checked={pickupReminder.enabled}
                    loading={pickupReminderSaving}
                    disabled={!canUpdateAssignment}
                    onChange={(enabled) => savePickupReminder({ enabled })}
                  />
                  <TimePicker
                    size="small"
                    value={hhmmToTime(pickupReminder.time)}
                    format="HH:mm"
                    minuteStep={5}
                    allowClear={false}
                    disabled={!canUpdateAssignment || pickupReminderSaving}
                    onChange={(time) => {
                      if (time) savePickupReminder({ time: time.format("HH:mm") });
                    }}
                    style={{ width: 78 }}
                  />
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {pickupReminder.timezone}
                  </Text>
                  {!pickupReminder.enabled && (
                    <Tag style={{ margin: 0, fontSize: 11 }}>Off</Tag>
                  )}
                </Space>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  Never later than 60 min before the earliest pickup.
                </Text>
              </Flex>
            )}
    </>
  );

  const columnProps = {
    today,
    confirmingId,
    dispatchingId,
    recallingId,
    canConfirm: canUpdateAssignment,
    recallCutoff,
    dispatchOpenTime: sealInfo?.openTime ?? "12:00",
    dispatchCutoffTime: sealInfo?.cutoffTime ?? "21:00",
    dispatchWindowEnabled,
    sealed: sealInfo?.sealed,
    moneyRefreshKey: moneyVersion,
    groupByDeparture: true,
    onConfirm: confirmTour,
    onDispatch: dispatchAssignment,
    onRecall,
    onMoveBooking: moveBooking,
    onCreateNewBus: canUpdateAssignment ? splitBookingToNewBus : undefined,
    getMoveTargets: canUpdateAssignment ? getMoveTargets : undefined,
    getMergeTargets: canUpdateAssignment ? getMergeTargets : undefined,
    onMergeBus: canUpdateAssignment ? mergeBusInto : undefined,
    onRestoreMovedBookings: canUpdateAssignment
      ? restoreMovedBookings
      : undefined,
    onVerify: openVerify,
    onReject: openReject,
    onAdditions: setAdditionsTarget,
    onTemplate: setTemplateTarget,
    onPartnerHandoff: setPartnerTarget,
    onPartnerReturn: setPartnerReturnTarget,
    crew,
    onCrewChange: canUpdateAssignment ? changeCrew : undefined,
    reminderModeSavingId,
    reminderSendingId,
    onReminderModeChange: changeReminderMode,
    onSendReminder: sendPickupReminder,
  };

  return (
    <Drawer
      className="dispatch-board-drawer"
      title={
        <Space>
          <ScheduleOutlined style={{ color: token.colorPrimary }} />
          <Text strong>Tour Operations &amp; Dispatch Board</Text>
        </Space>
      }
      open={open}
      onClose={onClose}
      size="100%"
      destroyOnClose
    >
      {(boardLoading || refreshing) && (
        <BoardLoadingOverlay
          text={boardLoading ? "Loading schedule…" : "Refreshing…"}
        />
      )}
      <>
        <div className="dispatch-board-content" style={{ padding: "0 4px", position: "relative", minHeight: 120 }}>
          {filtered.length === 0 ? (
            <>
            <Card
              className="dispatch-board-filter-card"
              size="small"
              style={{ marginBottom: 16, borderRadius: 14 }}
              styles={{ body: { padding: "14px 18px" } }}
            >
              <Row gutter={[16, 16]} align="middle">
                <Col xs={24} md={14}>
                  <Space direction="vertical" size={6}>
                    <Space wrap>
                      {isFilterToday && (
                        <Tag color="green" style={{ fontSize: 12 }}>
                          Today
                        </Tag>
                      )}
                      <Text strong style={{ fontSize: 17 }}>
                        {filterDate.format("dddd, MMMM D, YYYY")}
                      </Text>
                    </Space>
                    <Space wrap>
                      <CalendarOutlined style={{ color: token.colorPrimary }} />
                      <Text type="secondary">Filter by date:</Text>
                      <DatePicker
                        value={filterDate}
                        onChange={(d) => {
                          if (d) setFilterDate(d);
                        }}
                        allowClear={false}
                        disabledDate={isOutsideLoadedWindow}
                        placeholder="Select a date"
                        style={{ width: 200 }}
                        cellRender={renderDateCell}
                        picker="date"
                        format="YYYY-MM-DD"
                      />
                      <Button
                        size="small"
                        onClick={() =>
                          setFilterDate((d) => d.subtract(1, "day"))
                        }
                        disabled={isOutsideLoadedWindow(
                          filterDate.subtract(1, "day"),
                        )}
                      >
                        ← Prev
                      </Button>
                      <Button size="small" onClick={() => setFilterDate(today)}>
                        Today
                      </Button>
                      <Button
                        size="small"
                        onClick={() => setFilterDate((d) => d.add(1, "day"))}
                        disabled={isOutsideLoadedWindow(
                          filterDate.add(1, "day"),
                        )}
                      >
                        Next →
                      </Button>
                    </Space>
                  </Space>
                </Col>
              </Row>
            </Card>
            {scheduleSettings}
            <Card size="small" style={{ borderRadius: 14 }}>
              <Empty
                description={`No tours on ${filterDate.format("DD MMM YYYY")} — check past or future buses via the calendar above`}
                style={{ padding: 32 }}
              >
                <Space wrap style={{ marginTop: 8 }}>
                  <Button
                    onClick={() =>
                      setFilterDate((d) => d.subtract(1, "day"))
                    }
                    disabled={isOutsideLoadedWindow(
                      filterDate.subtract(1, "day"),
                    )}
                  >
                    ← Previous day
                  </Button>
                  <Button onClick={() => setFilterDate(today)}>Today</Button>
                  <Button
                    onClick={() => setFilterDate((d) => d.add(1, "day"))}
                    disabled={isOutsideLoadedWindow(
                      filterDate.add(1, "day"),
                    )}
                  >
                    Next day →
                  </Button>
                  <Button
                    icon={<UnorderedListOutlined />}
                    onClick={() => setAssignmentListOpen(true)}
                  >
                    Assignment list
                  </Button>
                </Space>
              </Empty>
              <Flex justify="center" style={{ paddingBottom: 12 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Tip: dots on the calendar mark dates with buses (past 30
                  days to next 90 days).
                </Text>
              </Flex>
            </Card>
            </>
          ) : (
            <div
              className="dispatch-board-content"
              style={{ padding: "0 4px", position: "relative", minHeight: 120 }}
            >
          <Card
            className="dispatch-board-filter-card"
            size="small"
            style={{ marginBottom: 16, borderRadius: 14 }}
            styles={{ body: { padding: "14px 18px" } }}
          >
            <Row gutter={[16, 16]} align="middle">
              <Col xs={24} md={14}>
                <Space direction="vertical" size={6}>
                  <Space wrap>
                    {isFilterToday && (
                      <Tag color="green" style={{ fontSize: 12 }}>
                        Today
                      </Tag>
                    )}
                    <Text strong style={{ fontSize: 17 }}>
                      {filterDate.format("dddd, MMMM D, YYYY")}
                    </Text>
                  </Space>
                  <Space wrap>
                    <CalendarOutlined style={{ color: token.colorPrimary }} />
                    <Text type="secondary">Filter by date:</Text>
                    <DatePicker
                      value={filterDate}
                      onChange={(d) => {
                        if (d) setFilterDate(d);
                      }}
                      allowClear={false}
                      disabledDate={isOutsideLoadedWindow}
                      placeholder="Select a date"
                      style={{ width: 200 }}
                      cellRender={renderDateCell}
                      picker="date"
                      format="YYYY-MM-DD"
                    />
                    <Button
                      size="small"
                      onClick={() => setFilterDate((d) => d.subtract(1, "day"))}
                      disabled={isOutsideLoadedWindow(
                        filterDate.subtract(1, "day"),
                      )}
                    >
                      ← Prev
                    </Button>
                    <Button size="small" onClick={() => setFilterDate(today)}>
                      Today
                    </Button>
                    <Button
                      size="small"
                      onClick={() => setFilterDate((d) => d.add(1, "day"))}
                      disabled={isOutsideLoadedWindow(
                        filterDate.add(1, "day"),
                      )}
                    >
                      Next →
                    </Button>
                  </Space>
                </Space>
              </Col>
              <Col xs={24} md={10}>
                <Flex className="dispatch-board-actions" wrap gap={8} align="center" justify="flex-end">
                  <Space className="dispatch-board-mode" size={6}>
                    <Switch
                      checkedChildren="Auto"
                      unCheckedChildren="Manual"
                      checked={autoAssign}
                      onChange={(auto) => {
                        setAllOrigin(auto ? "AUTO_ASSIGN" : "MANUAL");
                      }}
                      title={
                        autoAssign
                          ? "Auto-assign is ON — new bookings are grouped onto buses automatically"
                          : "Manual mode — new bookings stay pending for hand assignment"
                      }
                    />
                    <Text className="dispatch-board-mode-label" strong>
                      {autoAssign ? "Auto" : "Manual"}
                    </Text>
                  </Space>
                  <Tag
                    style={{
                      borderRadius: 999,
                      padding: "0 14px",
                      height: 32,
                      lineHeight: "30px",
                      margin: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      background: `${token.colorPrimary}1a`,
                      color: token.colorPrimary,
                      border: "none",
                    }}
                  >
                    {visibleFiltered.length} assignment
                    {visibleFiltered.length !== 1 ? "s" : ""}
                  </Tag>
                  <Button
                    icon={<UnorderedListOutlined />}
                    onClick={() => setAssignmentListOpen(true)}
                    style={{ borderRadius: 10 }}
                  >
                    Assignment list
                  </Button>
                  <Button
                    icon={<TeamOutlined />}
                    onClick={() => setCrewAvailOpen(true)}
                    style={{ borderRadius: 10 }}
                  >
                    Crew availability
                  </Button>
                  {canUpdateAssignment && (
                    <Tooltip title="Fill missing crew and send guide/provider confirmations for tomorrow's departures within the 12:00–cutoff dispatch window. Does not dispatch buses.">
                      <Button
                        icon={<ThunderboltOutlined />}
                        loading={preparing}
                        onClick={prepareTomorrow}
                        style={{ borderRadius: 10 }}
                      >
                        Prepare tomorrow
                      </Button>
                    </Tooltip>
                  )}
                  {canUpdateAssignment && filtered.some((a) => a.status === "PENDING" || a.status === "DRAFT_ASSIGNED" || a.status === "TRANSFERRED") && (
                    <Button
                      type="primary"
                      icon={<SendOutlined />}
                      loading={dispatchingAll}
                      onClick={() => void dispatchAllBuses()}
                      style={{ borderRadius: 10 }}
                    >
                      Dispatch all
                    </Button>
                  )}
                </Flex>
              </Col>
            </Row>

            {scheduleSettings}
          </Card>

          {(tourOptions.length > 0 || regionOptions.length > 0 || canManageRegions) && (
            <Card
              className="dispatch-board-tour-filter"
              size="small"
              style={{ borderRadius: 14, marginBottom: 16 }}
              styles={{ body: { padding: "12px 18px" } }}
            >
              <Flex vertical gap={10}>
                {(regionOptions.length > 0 || canManageRegions) && (
                  <Flex wrap gap={8} align="center">
                    <Text strong style={{ fontSize: 12, marginRight: 4 }}>
                      <GlobalOutlined style={{ color: token.colorPrimary }} />{" "}
                      Filter by region:
                    </Text>
                    <Button
                      size="small"
                      shape="round"
                      type={regionFilter === null ? "primary" : "default"}
                      onClick={() => setRegionFilter(null)}
                    >
                      All regions ({timeFiltered.length})
                    </Button>
                    {regionOptions.length > 0 && (
                      <Button
                        size="small"
                        shape="round"
                        type={
                          regionFilter === GENERAL_REGION_KEY
                            ? "primary"
                            : "default"
                        }
                        onClick={() =>
                          setRegionFilter(
                            regionFilter === GENERAL_REGION_KEY
                              ? null
                              : GENERAL_REGION_KEY,
                          )
                        }
                      >
                        General ({realItems.length})
                      </Button>
                    )}
                    {regionOptions.map((region) => (
                      <Button
                        key={region.id}
                        size="small"
                        shape="round"
                        type={regionFilter === region.id ? "primary" : "default"}
                        onClick={() =>
                          setRegionFilter(
                            regionFilter === region.id ? null : region.id,
                          )
                        }
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {region.color && (
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: region.color,
                                display: "inline-block",
                              }}
                            />
                          )}
                          {region.name} ({region.count})
                        </span>
                      </Button>
                    ))}
                    {canManageRegions && (
                      <Button
                        size="small"
                        icon={<GlobalOutlined />}
                        onClick={() => setRegionsOpen(true)}
                        style={{ marginLeft: "auto" }}
                      >
                        Manage regions
                      </Button>
                    )}
                  </Flex>
                )}
                {tourOptions.length > 0 && (
                  <Flex wrap gap={8} align="center">
                    <Text strong style={{ fontSize: 12, marginRight: 4 }}>
                      <FilterOutlined style={{ color: token.colorPrimary }} />{" "}
                      Filter by tour:
                    </Text>
                    <Button
                      size="small"
                      shape="round"
                      type={tourFilter.length === 0 ? "primary" : "default"}
                      onClick={() => setTourFilter([])}
                    >
                      All tours ({filtered.length})
                    </Button>
                    {tourOptions.map((tour) => {
                      const active = tourFilter.includes(tour.name);
                      const tourColor = tourFilterColor(tour.name);
                      return (
                        <Tooltip key={tour.name} title={tour.name}>
                          <Button
                            size="small"
                            shape="round"
                            type={active ? "primary" : "default"}
                            onClick={() =>
                              setTourFilter((prev) =>
                                prev.includes(tour.name)
                                  ? prev.filter((name) => name !== tour.name)
                                  : [...prev, tour.name],
                              )
                            }
                            style={{
                              maxWidth: "min(340px, 100%)",
                              height: "auto",
                              minHeight: 24,
                              paddingTop: 2,
                              paddingBottom: 2,
                              overflow: "hidden",
                              ...(active
                                ? {
                                    background: tourColor,
                                    borderColor: tourColor,
                                    color: "#fff",
                                  }
                                : {
                                    borderColor: `${tourColor}80`,
                                    background: `${tourColor}12`,
                                    color: tourColor,
                                  }),
                            }}
                          >
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                minWidth: 0,
                                maxWidth: "100%",
                              }}
                            >
                              <span
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  minWidth: 0,
                                }}
                              >
                                {tour.name}
                              </span>
                              <span style={{ flexShrink: 0 }}>
                                ({tour.count})
                              </span>
                            </span>
                          </Button>
                        </Tooltip>
                      );
                    })}
                  </Flex>
                )}
                {timeOptions.length > 0 && (
                  <Flex wrap gap={8} align="center">
                    <Text strong style={{ fontSize: 12, marginRight: 4 }}>
                      <ClockCircleOutlined style={{ color: token.colorPrimary }} />{" "}
                      Filter by time:
                    </Text>
                    <Button
                      size="small"
                      shape="round"
                      type={timeFilter === null ? "primary" : "default"}
                      onClick={() => setTimeFilter(null)}
                    >
                      All times ({tourFiltered.length})
                    </Button>
                    {timeOptions.map((option) => {
                      const active = timeFilter === option.time;
                      const color = timeSlotColor(option.time);
                      return (
                        <Button
                          key={option.time}
                          size="small"
                          shape="round"
                          type={active ? "primary" : "default"}
                          onClick={() =>
                            setTimeFilter(active ? null : option.time)
                          }
                          style={{
                            ...(active
                              ? {
                                  background: color,
                                  borderColor: color,
                                  color: "#fff",
                                }
                              : {
                                  borderColor: `${color}80`,
                                  background: `${color}12`,
                                  color,
                                }),
                            fontWeight: 600,
                          }}
                        >
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: active ? "#fff" : color,
                                display: "inline-block",
                              }}
                            />
                            {option.time} ({option.count})
                          </span>
                        </Button>
                      );
                    })}
                  </Flex>
                )}
              </Flex>
            </Card>
          )}

          {showGeneralBoard &&
            (regionFilter === GENERAL_REGION_KEY ||
              realItems.length > 0 ||
              regionTables.length === 0) && (
            <Card
              size="small"
              style={{ borderRadius: 14 }}
              styles={{ body: { padding: 18 } }}
              title={
                <Flex wrap gap={8} align="center" justify="space-between">
                  <Tag color="blue" style={{ margin: 0 }}>
                    General
                  </Tag>
                  <Tag style={{ margin: 0 }}>
                    {realItems.length} bus(es)
                  </Tag>
                </Flex>
              }
            >
              <Row gutter={[20, 20]}>
                <BoardColumn
                  meta={TYPE_META.GROUP_TOUR}
                  items={groupItems}
                  {...columnProps}
                />
                <BoardColumn
                  meta={TYPE_META.PRIVATE_TOUR}
                  items={privateItems}
                  {...columnProps}
                />
                {otherItems.length > 0 && (
                  <BoardColumn
                    meta={TYPE_META.OTHER}
                    items={otherItems}
                    {...columnProps}
                  />
                )}
              </Row>
            </Card>
          )}

          {shownRegionTables.map((region) => {
            const regionGroupItems = region.items.filter(
              (item) => item.tourType === "GROUP_TOUR",
            );
            const regionPrivateItems = region.items.filter(
              (item) => item.tourType === "PRIVATE_TOUR",
            );
            const regionOtherItems = region.items.filter(
              (item) =>
                item.tourType !== "GROUP_TOUR" &&
                item.tourType !== "PRIVATE_TOUR",
            );
            return (
              <Card
                key={region.id}
                className="dispatch-board-region-section"
                size="small"
                style={{
                  borderRadius: 14,
                  marginTop: 16,
                  borderColor: region.color || token.colorWarning,
                }}
                title={
                  <Flex wrap gap={8} align="center" justify="space-between">
                    <Tag color={region.color || "orange"} style={{ margin: 0 }}>
                      {region.name}
                    </Tag>
                    <Tag style={{ margin: 0 }}>
                      {region.items.length} bus(es)
                    </Tag>
                  </Flex>
                }
                styles={{ body: { padding: 18 } }}
              >
                <Row gutter={[20, 20]}>
                  <BoardColumn
                    meta={TYPE_META.GROUP_TOUR}
                    items={regionGroupItems}
                    {...columnProps}
                  />
                  <BoardColumn
                    meta={TYPE_META.PRIVATE_TOUR}
                    items={regionPrivateItems}
                    {...columnProps}
                  />
                  {regionOtherItems.length > 0 && (
                    <BoardColumn
                      meta={TYPE_META.OTHER}
                      items={regionOtherItems}
                      {...columnProps}
                    />
                  )}
                </Row>
              </Card>
            );
          })}

          {canUpdateAssignment && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDrop={(e) => {
                e.preventDefault();
                const bookingId =
                  getDraggingBookingId() ||
                  e.dataTransfer.getData("text/plain");
                if (!bookingId) {
                  message.error("Could not read the dragged booking — try again");
                  return;
                }
                void splitBookingToNewBus(bookingId);
              }}
              style={{
                marginTop: 16,
                padding: "14px 18px",
                borderRadius: 14,
                border: `2px dashed ${token.colorPrimary}66`,
                background: `${token.colorPrimary}0a`,
                textAlign: "center",
                color: token.colorTextSecondary,
              }}
            >
              <PlusOutlined style={{ marginRight: 6 }} />
              Drop a booking here to create a new bus named after its tour
            </div>
          )}

          <Alert
            className="dispatch-board-summary"
            type="info"
            showIcon
            icon={<CheckCircleOutlined />}
            message={<Text strong>Summary</Text>}
            description={
              <Row gutter={[8, 8]} style={{ marginTop: 6 }}>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Pending"
                    value={stats.pending}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#faad14" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Dispatched"
                    value={stats.dispatched}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#1677ff" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Verifying"
                    value={stats.verifying}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#722ed1" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Group Tours"
                    value={stats.group}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#1677ff" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Private Tours"
                    value={stats.private}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#722ed1" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Other"
                    value={stats.other}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#8c8c8c" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Regional"
                    value={stats.regional}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: "#fa8c16" } }}
                  />
                </Col>
                <Col flex="1 1 0" style={{ minWidth: 86, textAlign: "center" }}>
                  <Statistic
                    title="Total"
                    value={stats.total}
                    styles={{ title: { fontSize: 12 }, content: { fontSize: 16, color: token.colorPrimary } }}
                  />
                </Col>
              </Row>
            }
            style={{ borderRadius: 12, marginTop: 16 }}
          />
            </div>
          )}
        </div>
      </>

      <ConfirmFinishedModal
        assignment={finishing}
        open={!!finishing}
        onClose={() => setFinishing(null)}
        onDone={() => {
          loadBoard(true);
          onChanged?.();
        }}
      />
      <VerifyReportModal
        assignment={verifyTarget}
        open={!!verifyTarget}
        onClose={() => setVerifyTarget(null)}
        onDone={() => {
          loadBoard(true);
          onChanged?.();
        }}
      />
      <BookingAdditionsModal
        assignment={additionsTarget}
        open={!!additionsTarget}
        onClose={() => setAdditionsTarget(null)}
        onDone={() => {
          loadBoard(true);
          setMoneyVersion((v) => v + 1);
          onChanged?.();
        }}
      />
      {partnerTarget && (
        <PartnerHandoffModal
          assignment={partnerTarget}
          open
          onClose={() => setPartnerTarget(null)}
          onDone={() => {
            setPartnerTarget(null);
            loadBoard(true);
            onChanged?.();
          }}
        />
      )}
      {partnerReturnTarget && (
        <PartnerReturnModal
          assignment={partnerReturnTarget}
          open
          onClose={() => setPartnerReturnTarget(null)}
          onDone={() => {
            setPartnerReturnTarget(null);
            loadBoard(true);
            onChanged?.();
          }}
        />
      )}
      <CrewAvailabilityDrawer
        open={crewAvailOpen}
        onClose={() => setCrewAvailOpen(false)}
      />
      <AssignmentListDrawer
        open={assignmentListOpen}
        onClose={() => setAssignmentListOpen(false)}
        items={boardData}
      />
      <TourTemplateModal
        assignment={templateTarget}
        open={!!templateTarget}
        onClose={() => setTemplateTarget(null)}
      />
      <RegionManagerModal
        open={regionsOpen}
        onClose={() => setRegionsOpen(false)}
        onChanged={() => {
          loadBoard(true);
          onChanged?.();
        }}
      />
      {dispatchProviderModal}
      {bulkDispatchProviderModal}
    </Drawer>
  );
}
