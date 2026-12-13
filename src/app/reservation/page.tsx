"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import AdminMobileHeader from "@/components/AdminMobileHeader";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  UserRound,
  LogOut,
  Share2,
  Star,
  Table2,
  Trash2,
  Users,
  X,
} from "lucide-react";

const RESERVATION_ALLOWED_ROLES = new Set(["admin", "staff", "supervisor", "manager", "master_admin", "master-admin", "master admin"]);

function normalizeReservationRole(value?: string | null) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");
}

function isReservationAllowedRole(value?: string | null) {
  const role = normalizeReservationRole(value);
  return (
    RESERVATION_ALLOWED_ROLES.has(role) ||
    role.includes("admin") ||
    role.includes("staff") || role.includes("supervisor") || role.includes("manager")
  );
}

async function getReservationAccessRole(supabase: ReturnType<typeof createClient>) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { allowed: false, reason: "no-user" as const };

  // Always trust the database role, not user-editable auth metadata.
  const { data: profile, error: profileError } = await supabase
    .from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError || !profile?.role) return { allowed: false, reason: "role" as const };
  return { allowed: isReservationAllowedRole(profile.role), reason: "role" as const };
}

type EventItem = {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  dateLabel: string;
  dateValue: string;
  timeLabel: string;
  seats: string;
  price: string;
  image: string;
  guests: string;
  tables: string;
  pinned?: boolean;
  eventType?: "Football Event" | "Basketball Event" | "Other";
};

// A phone is stored as text so leading zeros are never lost.
function phoneDigits(value: string) {
  return value.replace(/\D/g, "");
}

function reservationValidationError(fullName: string, phone: string, guests: number) {
  if (!fullName.trim()) return "Full Name is required.";
  if (!phoneDigits(phone)) return "Phone number is required.";
  if (phoneDigits(phone).length < 8) return "Phone number must have at least 8 digits.";
  if (!Number.isInteger(guests) || guests < 1) return "Guests is required and must be at least 1.";
  return null;
}

// Red error borders are shown only after Save has been attempted.
function invalidReservationFields(fullName: string, phone: string, guests: number) {
  return {
    fullName: !fullName.trim(),
    phone: phoneDigits(phone).length < 8,
    guests: !Number.isInteger(guests) || guests < 1,
  };
}

const invalidFieldClass = "!border-[#D92D20] !ring-2 !ring-[#D92D20]/20 focus:!border-[#D92D20] focus:!ring-[#D92D20]/30";

type ReservationType = "Birthday" | "Kids' Birthday" | "Regular Booking" | "Sports Game" | "Special Occasion" | "Event";
const RESERVATION_TYPES: ReservationType[] = ["Birthday", "Kids' Birthday", "Regular Booking", "Sports Game", "Special Occasion"];

type Reservation = {
  id: string;
  time: string;
  fullName: string;
  phone: string;
  guests: number;
  table: string;
  status: "Confirmed" | "Arrived" | "Late" | "No Show" | "Pending" | "Cancelled";
  confirmedAt?: string;
  confirmedBy?: string;
  reservationType?: ReservationType;
  eventId?: string;
  eventTitle?: string;
  dateValue?: string;
  arrivedAt?: string;
  notes?: string;
};

function formatDateValueLocal(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function confirmationDetails(value?: string | null) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    // Preserve old browser-only confirmation labels if any still exist.
    return { date: value, time: "", stamp: value };
  }
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Beirut", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(parsed);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Beirut", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(parsed);
  return { date, time, stamp: `${date} · ${time}` };
}

function shiftReservationDate(value: string, offsetDays: number) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  date.setDate(date.getDate() + offsetDays);
  return formatDateValueLocal(date);
}

function getTodayDateValue() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return formatDateValueLocal(today);
}

function getTimeMinutes(value: string) {
  const trimmed = value.trim();
  const amPmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);

  if (amPmMatch) {
    let hours = Number(amPmMatch[1]);
    const minutes = Number(amPmMatch[2]);
    const period = amPmMatch[3].toUpperCase();

    if (period === "PM" && hours !== 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;

    return hours * 60 + minutes;
  }

  const [hours = "0", minutes = "0"] = trimmed.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function getNowMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function isPastDateValue(dateValue: string, todayValue: string) {
  return dateValue < todayValue;
}

function isPastDateTime(dateValue: string, timeValue: string, todayValue: string) {
  if (dateValue < todayValue) return true;
  if (dateValue > todayValue) return false;
  return getTimeMinutes(timeValue) <= getNowMinutes();
}

function formatDateButton(date: Date) {
  return {
    weekday: date
      .toLocaleDateString("en-US", { weekday: "short" })
      .toUpperCase(),
    day: date.getDate().toString(),
    month: date.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
    value: formatDateValueLocal(date),
  };
}

function buildDateRange() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  const end = new Date(today);
  end.setMonth(today.getMonth() + 2);
  const dates = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    dates.push(formatDateButton(new Date(d)));
  }
  return dates;
}

function getCurrentTimeSlot() {
  const now = new Date();
  const roundedMinutes = Math.ceil(now.getMinutes() / 30) * 30;
  let hour = now.getHours();
  let minutes = roundedMinutes;

  if (minutes === 60) {
    hour += 1;
    minutes = 0;
  }

  return formatTimeLabel(hour % 24, minutes);
}

function formatTimeLabel(hour24: number, mins: number) {
  return `${String(hour24).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function buildTimes() {
  const items: Array<{ label: string; value: string }> = [];
  const now = new Date();
  const roundedMinutes = Math.ceil(now.getMinutes() / 30) * 30;
  let startHour = now.getHours();
  let startMinutes = roundedMinutes;

  if (startMinutes === 60) {
    startHour += 1;
    startMinutes = 0;
  }

  const start = startHour * 60 + startMinutes;
  const end = start + 16 * 60;

  for (let totalMinutes = start; totalMinutes <= end; totalMinutes += 30) {
    const hour24 = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    items.push({
      label: formatTimeLabel(hour24, mins),
      value: formatTimeLabel(hour24, mins),
    });
  }

  return items;
}

function scrollByAmount(
  ref: React.RefObject<HTMLDivElement | null>,
  direction: "left" | "right",
) {
  ref.current?.scrollBy({
    left: direction === "left" ? -360 : 360,
    behavior: "smooth",
  });
}

function buildMonthDays(selectedDate: string, reservations: Reservation[]) {
  const base = new Date(`${selectedDate}T00:00:00`);
  const year = base.getFullYear();
  const month = base.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startOffset = firstDay.getDay();
  const cells: Array<{
    key: string;
    day: number | null;
    total: number;
    dateValue?: string;
  }> = [];

  for (let i = 0; i < startOffset; i += 1) {
    cells.push({ key: `empty-${i}`, day: null, total: 0 });
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const dateValue = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const total = reservations.filter((reservation) => reservation.dateValue === dateValue).length;
    cells.push({ key: dateValue, day, total, dateValue });
  }

  return cells;
}

function getMonthTitle(selectedDate: string) {
  return new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function moveMonth(selectedDate: string, direction: "previous" | "next") {
  const current = new Date(`${selectedDate}T00:00:00`);
  current.setMonth(current.getMonth() + (direction === "next" ? 1 : -1));
  return current.toISOString().slice(0, 10);
}

function getEventDateValue(event: EventItem, fallbackDate: string) {
  if (event.dateValue) return event.dateValue;

  const fallback = new Date(`${fallbackDate}T00:00:00`);
  const year = fallback.getFullYear();
  const eventDay = Number(event.dateLabel.split(" ")[1]) || fallback.getDate();

  return `${year}-06-${String(eventDay).padStart(2, "0")}`;
}

function getEventMonthLabel(event: EventItem, fallbackDate: string) {
  const dateValue = getEventDateValue(event, fallbackDate);
  return new Date(`${dateValue}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
  }).toUpperCase();
}

function escapeHtml(value: string | number | undefined) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeFileName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "reservations";
}


function csvCell(value: string | number | undefined) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function buildReservationsCsvBlob(rows: Reservation[]) {
  const header = ["Time", "Full Name", "Phone", "Guests", "Table", "Confirmed", "Status"];
  const lines = [
    header.map(csvCell).join(","),
    ...rows.map((reservation) =>
      [
        reservation.time,
        reservation.fullName,
        reservation.phone,
        reservation.guests,
        reservation.table,
        reservation.confirmedAt || "",
        reservation.status,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  return new Blob([`\ufeff${lines.join("\n")}`], {
    type: "text/csv;charset=utf-8;",
  });
}

function buildReservationsExcelBlob(title: string, subtitle: string, rows: Reservation[]) {
  const tableRows = rows
    .map(
      (reservation) => `
        <tr>
          <td>${escapeHtml(reservation.time)}</td>
          <td>${escapeHtml(reservation.fullName)}</td>
          <td>${escapeHtml(reservation.phone)}</td>
          <td>${escapeHtml(reservation.guests)}</td>
          <td>${escapeHtml(reservation.table)}</td>
          <td>${escapeHtml(reservation.confirmedAt || "")}</td>
          <td>${escapeHtml(reservation.status)}</td>
        </tr>`,
    )
    .join("");

  const workbook = `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4 landscape; margin: 0.35in; }
          body { font-family: Arial, sans-serif; color: #22110f; }
          h1 { font-size: 22px; margin: 0 0 4px; }
          p { margin: 0 0 12px; font-size: 12px; }
          table { border-collapse: collapse; width: 100%; }
          th { background: #f5ebe5; color: #8f3f38; text-align: left; }
          th, td { border: 1px solid #8f3f38; padding: 7px; font-size: 11px; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(subtitle)}</p>
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Full Name</th>
              <th>Phone</th>
              <th>Guests</th>
              <th>Table</th>
              <th>Confirmed</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </body>
    </html>`;

  return new Blob([workbook], { type: "application/vnd.ms-excel;charset=utf-8;" });
}

export default function ReservationPage({ embeddedInStaff = false }: { embeddedInStaff?: boolean } = {}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [accessStatus, setAccessStatus] = useState<"checking" | "allowed">("checking");
  const dates = useMemo(() => buildDateRange(), []);
  const times = useMemo(() => buildTimes(), []);
  const todayValue = getTodayDateValue();
  const [selectedDate, setSelectedDate] = useState(todayValue);
  const [selectedTime, setSelectedTime] = useState(() => getCurrentTimeSlot());
  const [activeSection, setActiveSection] = useState<"bookings" | "events">(
    "bookings",
  );
  const [reservationView, setReservationView] = useState<"table" | "month">(
    "table",
  );
  const [eventView, setEventView] = useState<"list" | "month">("list");
  const [eventDateFilter, setEventDateFilter] = useState<string | null>(null);
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [shareFallbackOpen, setShareFallbackOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [eventCreationModalOpen, setEventCreationModalOpen] = useState(false);
  const [createEventFavorite, setCreateEventFavorite] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [mobileEventDetails, setMobileEventDetails] = useState<EventItem | null>(null);
  const [bookingRows, setBookingRows] = useState<Reservation[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<EventItem[]>([]);
  const eventsForPollingRef = useRef<EventItem[]>([]);
  const [databaseError, setDatabaseError] = useState<string | null>(null);
  const [dbLoading, setDbLoading] = useState(true);
  const [newEvent, setNewEvent] = useState({ title: "", eventType: "Other", description: "", date: selectedDate, time: selectedTime, guests: "", tables: "" });
  const [selectedBooking, setSelectedBooking] = useState<Reservation | null>(null);
  const [deleteBookingOpen, setDeleteBookingOpen] = useState(false);
  const [deletingBooking, setDeletingBooking] = useState(false);
  const [bookingSaveError, setBookingSaveError] = useState<string | null>(null);
  const [bookingEditAttempted, setBookingEditAttempted] = useState(false);
  const [confirmationUserName, setConfirmationUserName] = useState("Staff");
  const [newBooking, setNewBooking] = useState({ fullName: "", phone: "", guests: 2, table: "", notes: "", reservationType: "Regular Booking" as ReservationType });
  const [newBookingError, setNewBookingError] = useState<string | null>(null);
  const [newBookingAttempted, setNewBookingAttempted] = useState(false);
  const [statusBooking, setStatusBooking] = useState<Reservation | null>(null);
  const dateRef = useRef<HTMLDivElement | null>(null);
  const timeRef = useRef<HTMLDivElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let mounted = true;

    async function checkAccess() {
      if (embeddedInStaff) {
        if (mounted) setAccessStatus("allowed");
        return;
      }
      const currentPath = `${window.location.pathname}${window.location.search}`;
      const access = await getReservationAccessRole(supabase);

      if (!access.allowed) {
        if (access.reason === "no-user") {
          router.replace(`/login?redirectTo=${encodeURIComponent(currentPath || "/reservation")}`);
          return;
        }

        router.replace("/dashboard?unauthorized=1");
        return;
      }

      if (mounted) setAccessStatus("allowed");
    }

    checkAccess();

    return () => {
      mounted = false;
    };
  }, [router, supabase, embeddedInStaff]);

  useEffect(() => {
    let active = true;
    async function loadConfirmationUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: profile } = await supabase.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle();
      const name = String(profile?.full_name || profile?.email || user.user_metadata?.full_name || "Staff").trim();
      if (active) setConfirmationUserName(name || "Staff");
    }
    void loadConfirmationUser();
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    const selectedDateButton =
      dateRef.current?.querySelector<HTMLButtonElement>(
        `[data-date-value="${selectedDate}"]`,
      );

    selectedDateButton?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [selectedDate]);

  const selectedDateLabel = useMemo(() => {
    const found = dates.find((date) => date.value === selectedDate);
    if (found) return `${found.weekday} ${found.day} ${found.month}`;
    const parsed = new Date(`${selectedDate}T00:00:00`);
    return parsed
      .toLocaleDateString("en-US", {
        weekday: "short",
        day: "2-digit",
        month: "short",
      })
      .toUpperCase();
  }, [dates, selectedDate]);

  const monthDays = useMemo(() => buildMonthDays(selectedDate, bookingRows), [selectedDate, bookingRows]);
  const monthTitle = useMemo(() => getMonthTitle(selectedDate), [selectedDate]);
  const totalGuests = useMemo(
    () =>
      bookingRows.filter((booking) => (booking.dateValue || todayValue) === selectedDate).reduce((sum, reservation) => sum + reservation.guests, 0),
    [bookingRows, selectedDate, todayValue],
  );
  const totalTables = useMemo(
    () => new Set(bookingRows.filter((booking) => (booking.dateValue || todayValue) === selectedDate).map((reservation) => reservation.table)).size,
    [bookingRows, selectedDate, todayValue],
  );

  const loadLiveData = useCallback(async () => {
    setDbLoading(true);
    const [{ data: eventData, error: eventError }, { data: bookingData, error: bookingError }] = await Promise.all([
      supabase.from("pros_reservation_events").select("*").order("event_date", { ascending: true }).limit(1500),
      supabase.from("pros_reservations").select("*").order("reservation_date", { ascending: false }).limit(5000),
    ]);
    if (eventError || bookingError) {
      setDatabaseError(eventError?.message || bookingError?.message || "Database unavailable");
      setDbLoading(false);
      return;
    }
    const mappedEvents: EventItem[] = (eventData || []).map((row) => ({
      id: row.id, title: row.title, subtitle: row.subtitle || "", description: row.description || "",
      dateValue: row.event_date, dateLabel: new Date(`${row.event_date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", day: "2-digit" }),
      timeLabel: String(row.event_time).slice(0, 5),
      seats: `${row.capacity_guests ?? 0} guests`, price: row.price_label || "Reservation only",
      image: row.image_url || "", guests: `${row.capacity_guests ?? 0} guests`,
      tables: `${row.capacity_tables ?? 0} tables`, pinned: !!row.pinned, eventType: row.event_type || "Other",
    }));
    const eventById = new Map(mappedEvents.map((event) => [event.id, event]));
    const confirmerIds = [...new Set((bookingData || []).map((row) => row.confirmed_by).filter(Boolean))];
    const { data: confirmerProfiles } = confirmerIds.length
      ? await supabase.from("profiles").select("id,full_name,email").in("id", confirmerIds)
      : { data: [] as Array<{ id: string; full_name: string | null; email: string | null }> };
    const confirmerById = new Map((confirmerProfiles || []).map((person) => [person.id, person.full_name || person.email || "Staff"]));
    const mappedBookings: Reservation[] = (bookingData || []).map((row) => ({
      id: row.id, eventId: row.event_id || undefined, eventTitle: eventById.get(row.event_id)?.title,
      dateValue: row.reservation_date, time: String(row.reservation_time).slice(0, 5),
      fullName: row.full_name, phone: row.phone, guests: row.guest_count,
      table: row.table_label || "", status: row.status, reservationType: row.reservation_type,
      notes: row.notes || "", confirmedAt: row.confirmed_at || undefined,
      confirmedBy: confirmerById.get(row.confirmed_by) || undefined,
      arrivedAt: row.arrived_at ? new Date(row.arrived_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : undefined,
    }));
    eventsForPollingRef.current = mappedEvents;
    setUpcomingEvents(mappedEvents);
    setBookingRows(mappedBookings);
    setDatabaseError(null);
    setDbLoading(false);
  }, [supabase]);

  useEffect(() => {
    if (accessStatus !== "allowed") return;

    // Normal days: 5 minutes. During a scheduled event: 30 seconds.
    // The event table has a start time but no end time, so treat an event as
    // active for up to four hours from its scheduled start, in local time.
    const NORMAL_POLL_MS = 5 * 60 * 1000;
    const EVENT_POLL_MS = 30 * 1000;
    const EVENT_DURATION_MS = 4 * 60 * 60 * 1000;
    let stopped = false;
    let running = false;
    let lastRefreshAt = 0;
    let timer: number | null = null;

    const eventStartTimes = () => eventsForPollingRef.current
      .map((event) => new Date(`${event.dateValue}T${event.timeLabel}:00`).getTime())
      .filter((time) => Number.isFinite(time));

    const nextDelay = () => {
      const now = Date.now();
      const starts = eventStartTimes();
      const active = starts.some((start) => now >= start && now < start + EVENT_DURATION_MS);
      if (active) return EVENT_POLL_MS;

      // Wake when the next event begins even if it is less than 5 min away.
      const nextEventStart = starts.filter((start) => start > now).sort((a, b) => a - b)[0];
      return nextEventStart === undefined
        ? NORMAL_POLL_MS
        : Math.min(NORMAL_POLL_MS, Math.max(1000, nextEventStart - now));
    };

    const schedule = () => {
      if (stopped) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") {
          void refresh();
        } else {
          schedule();
        }
      }, nextDelay());
    };

    const refresh = async () => {
      if (stopped || running || document.visibilityState !== "visible") return;
      running = true;
      lastRefreshAt = Date.now();
      try {
        await loadLiveData();
      } finally {
        running = false;
        schedule();
      }
    };

    const refreshWhenReturning = () => {
      if (document.visibilityState !== "visible") return;
      // Avoid duplicate calls from focus + visibilitychange firing together.
      if (Date.now() - lastRefreshAt >= EVENT_POLL_MS) void refresh();
    };

    void refresh();
    window.addEventListener("focus", refreshWhenReturning);
    document.addEventListener("visibilitychange", refreshWhenReturning);
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener("focus", refreshWhenReturning);
      document.removeEventListener("visibilitychange", refreshWhenReturning);
    };
  }, [accessStatus, loadLiveData]);

  async function saveBookingChanges() {
    if (!selectedBooking) return;
    setBookingEditAttempted(true);
    const draft = { ...selectedBooking, fullName: selectedBooking.fullName.trim(), phone: phoneDigits(selectedBooking.phone), table: selectedBooking.table.trim(), notes: selectedBooking.notes?.trim() || "" };
    const validationError = reservationValidationError(draft.fullName, draft.phone, draft.guests);
    if (validationError || !draft.time) {
      setBookingSaveError(validationError || "Booking time is required."); return;
    }
    const changes: Record<string, unknown> = {
      full_name: draft.fullName, phone: draft.phone, guest_count: draft.guests,
      table_label: draft.table, notes: draft.notes, reservation_date: draft.dateValue || selectedDate,
      reservation_time: draft.time, reservation_type: draft.eventId ? "Event" : draft.reservationType || "Regular Booking",
    };
    const storedBooking = bookingRows.find((row) => row.id === draft.id);
    if (draft.confirmedAt && draft.confirmedAt !== storedBooking?.confirmedAt) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setBookingSaveError("Please sign in before confirming a reservation."); return; }
      changes.confirmed_at = draft.confirmedAt;
      changes.confirmed_by = user.id;
    }
    const { error } = await supabase.from("pros_reservations").update(changes).eq("id", draft.id);
    if (error) { setBookingSaveError(error.message); return; }
    setBookingSaveError(null); setBookingEditAttempted(false); setSelectedBooking(null); await loadLiveData();
  }

  async function updateBookingRow(id: string, updates: Partial<Reservation>) {
    const data: Record<string, unknown> = {};
    if (updates.status !== undefined) data.status = updates.status;
    if (updates.arrivedAt !== undefined) data.arrived_at = new Date().toISOString();
    if (updates.confirmedAt !== undefined) data.confirmed_at = new Date().toISOString();
    if (updates.confirmedBy !== undefined) {
      const { data: { user } } = await supabase.auth.getUser();
      data.confirmed_by = user?.id || null;
    }
    const { error } = await supabase.from("pros_reservations").update(data).eq("id", id);
    if (error) { setDatabaseError(error.message); return; }
    setBookingRows((rows) => rows.map((row) => row.id === id ? { ...row, ...updates } : row));
    setDatabaseError(null);
  }

  async function saveNewReservation() {
    setNewBookingAttempted(true);
    const draft = { fullName: newBooking.fullName.trim(), phone: phoneDigits(newBooking.phone), guests: Number(newBooking.guests), table: newBooking.table.trim(), notes: newBooking.notes.trim() };
    const validationError = reservationValidationError(draft.fullName, draft.phone, draft.guests);
    if (validationError) {
      setNewBookingError(validationError); return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("pros_reservations").insert({
      event_id: selectedEvent?.id || null, reservation_date: selectedEvent ? getEventDateValue(selectedEvent, selectedDate) : selectedDate,
      reservation_time: selectedEvent?.timeLabel || selectedTime, full_name: draft.fullName, phone: draft.phone,
      guest_count: draft.guests, table_label: draft.table, notes: draft.notes,
      reservation_type: selectedEvent ? "Event" : newBooking.reservationType,
      status: "Pending", created_by: user?.id || null,
    });
    if (error) { setNewBookingError(error.message); return; }
    setNewBooking({ fullName: "", phone: "", guests: 2, table: "", notes: "", reservationType: "Regular Booking" });
    setNewBookingError(null); setNewBookingAttempted(false); setReservationModalOpen(false); setSelectedEvent(null);
    setActiveSection("bookings"); setReservationView("table"); await loadLiveData();
  }

  async function saveNewEvent() {
    if (!newEvent.title.trim() || !newEvent.date || !newEvent.time) { setDatabaseError("Event title, date and time are required."); return; }
    const { data: { user } } = await supabase.auth.getUser();
    const slug = `${newEvent.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event"}-${Date.now()}`;
    const { error } = await supabase.from("pros_reservation_events").insert({
      slug, title: newEvent.title.trim(), description: newEvent.description.trim(), event_date: newEvent.date,
      event_time: newEvent.time, capacity_guests: Math.max(0, Number(newEvent.guests) || 0),
      capacity_tables: Math.max(0, Number((newEvent.tables || "").split("/").pop()) || 0),
      pinned: createEventFavorite, event_type: newEvent.eventType, created_by: user?.id || null,
    });
    if (error) { setDatabaseError(error.message); return; }
    setEventCreationModalOpen(false); setNewEvent({ title: "", eventType: "Other", description: "", date: selectedDate, time: selectedTime, guests: "", tables: "" });
    setDatabaseError(null); await loadLiveData();
  }

  async function toggleEventFavorite(event: EventItem) {
    const pinned = !event.pinned;
    const { error } = await supabase.from("pros_reservation_events").update({ pinned }).eq("id", event.id);
    if (error) { setDatabaseError(`Unable to update favorite: ${error.message}`); return; }
    setUpcomingEvents((items) => items.map((item) => item.id === event.id ? { ...item, pinned } : item));
    setMobileEventDetails((item) => item?.id === event.id ? { ...item, pinned } : item);
    setDatabaseError(null);
  }

  async function deleteSelectedReservation() {
    if (!selectedBooking || selectedBooking.id.startsWith("event-summary-")) return;
    setDeletingBooking(true);
    const { error } = await supabase.from("pros_reservations").delete().eq("id", selectedBooking.id);
    setDeletingBooking(false);
    if (error) { setBookingSaveError(`Unable to delete reservation: ${error.message}`); setDeleteBookingOpen(false); return; }
    setSelectedBooking(null);
    setDeleteBookingOpen(false);
    setBookingSaveError(null);
    await loadLiveData();
  }

  function getConfirmStamp() {
    return new Date().toISOString();
  }

  function getNowTimeLabel() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }

  function getStatusLabel(reservation: Reservation) {
    if (reservation.status === "Arrived") return `Arrived - ${reservation.arrivedAt || getNowTimeLabel()}`;
    return reservation.status;
  }

  function setBookingStatus(reservation: Reservation, status: Reservation["status"]) {
    const updates: Partial<Reservation> = { status };
    if (status === "Arrived") {
      updates.arrivedAt = getNowTimeLabel();
    }
    updateBookingRow(reservation.id, updates);
    setStatusBooking((current) => (current?.id === reservation.id ? { ...reservation, ...updates } : current));
    setSelectedBooking((current) => (current?.id === reservation.id ? { ...reservation, ...updates } : current));
  }

  function getBookingStatusClass(status: Reservation["status"]) {
    if (status === "Arrived" || status === "Confirmed") return "border-[#b9ead1] bg-[#d9f8e6] text-[#23663f]";
    if (status === "Late") return "border-[#ffd6a0] bg-[#fff0d8] text-[#9a5018]";
    if (status === "No Show") return "border-[#ffbdb6] bg-[#ffe1dc] text-[#9b4439]";
    if (status === "Cancelled") return "border-[#d8d0ca] bg-[#eee9e4] text-[#6d625f]";
    return "border-[#f1c847] bg-[#fff1a8] text-[#4a3410]";
  }
  const totalEventGuests = useMemo(
    () =>
      upcomingEvents.reduce((sum, event) => {
        const numericGuests = Number(event.guests.replace(/\D/g, "")) || 0;
        return sum + numericGuests;
      }, 0),
    [upcomingEvents],
  );
  const sortedEvents = useMemo(
    () =>
      [...upcomingEvents].sort((firstEvent, secondEvent) => {
        if (firstEvent.pinned && !secondEvent.pinned) return -1;
        if (!firstEvent.pinned && secondEvent.pinned) return 1;

        const firstDateTime = `${getEventDateValue(firstEvent, selectedDate)}T${firstEvent.timeLabel}`;
        const secondDateTime = `${getEventDateValue(secondEvent, selectedDate)}T${secondEvent.timeLabel}`;
        return firstDateTime.localeCompare(secondDateTime);
      }),
    [selectedDate, upcomingEvents],
  );
  const displayedEvents = useMemo(
    () => eventDateFilter
      ? sortedEvents.filter((event) => getEventDateValue(event, selectedDate) === eventDateFilter)
      : sortedEvents,
    [eventDateFilter, selectedDate, sortedEvents],
  );
  const displayedEventGuests = displayedEvents.reduce(
    (sum, event) => sum + (Number(event.guests.replace(/\D/g, "")) || 0),
    0,
  );
  const activeEvents = useMemo(
    () =>
      sortedEvents
        .filter((event) => {
          const eventDateValue = getEventDateValue(event, selectedDate);
          return event.pinned && !isPastDateTime(eventDateValue, event.timeLabel, todayValue);
        })
        .sort((firstEvent, secondEvent) => {
          if (firstEvent.pinned && !secondEvent.pinned) return -1;
          if (!firstEvent.pinned && secondEvent.pinned) return 1;

          const firstDateTime = `${getEventDateValue(firstEvent, selectedDate)}T${firstEvent.timeLabel}`;
          const secondDateTime = `${getEventDateValue(secondEvent, selectedDate)}T${secondEvent.timeLabel}`;
          return firstDateTime.localeCompare(secondDateTime);
        }),
    [sortedEvents, selectedDate, todayValue],
  );
  const hasEvents = upcomingEvents.length > 0;
  const hasActiveEvents = activeEvents.length > 0;


  const selectedDateBookingRows = useMemo(() => {
    const regular = bookingRows.filter((row) => (row.dateValue || todayValue) === selectedDate);
    const eventSummaries: Reservation[] = upcomingEvents
      .filter((event) => getEventDateValue(event, selectedDate) === selectedDate)
      .map((event) => ({
        id: `event-summary-${event.id}`,
        dateValue: selectedDate,
        time: event.timeLabel,
        fullName: event.title,
        phone: "—",
        guests: Number(event.guests.replace(/\D/g, "")) || 0,
        table: event.tables.replace(/\s*tables/i, "").trim(),
        status: "Confirmed" as const,
        reservationType: "Event" as const,
        eventId: event.id,
        eventTitle: event.title,
      }));
    return [...regular, ...eventSummaries].sort((a, b) => a.time.localeCompare(b.time));
  }, [bookingRows, selectedDate, todayValue, upcomingEvents]);

  function getSelectedDateRows() {
    return selectedDateBookingRows;
  }

  function getSelectedDateExcelFile() {
    const label = selectedDateLabel.replace(/\s+/g, " ");
    const blob = buildReservationsExcelBlob(
      `Reservations - ${label}`,
      `${getSelectedDateRows().length} reservations for ${label}`,
      getSelectedDateRows(),
    );
    return new File([blob], `${safeFileName(`reservations-${label}`)}.xls`, {
      type: "application/vnd.ms-excel",
    });
  }

  function getSelectedDateCsvFile() {
    const label = selectedDateLabel.replace(/\s+/g, " ");
    const blob = buildReservationsCsvBlob(getSelectedDateRows());
    return new File([blob], `${safeFileName(`reservations-${label}`)}.csv`, {
      type: "text/csv",
    });
  }

  function downloadSelectedDateExcel() {
    const file = getSelectedDateExcelFile();
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function downloadSelectedDateCsv() {
    const file = getSelectedDateCsvFile();
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function shareSelectedDateCsv() {
    const file = getSelectedDateCsvFile();
    const shareData: ShareData & { files?: File[] } = {
      title: `Reservations - ${selectedDateLabel}`,
      text: `Reservation CSV for ${selectedDateLabel}`,
      files: [file],
    };

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        const canShareFiles = !navigator.canShare || navigator.canShare({ files: [file] });
        if (canShareFiles) {
          await navigator.share(shareData);
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    downloadSelectedDateCsv();
  }

  function openSharePopup() {
    setShareFallbackOpen(true);
  }

  function openEventDetails(event: EventItem) {
    router.push(`/reservation/events/${event.id}`);
  }

  if (accessStatus !== "allowed") {
    return <main className="min-h-screen bg-[#fbf5ef]" />;
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#fbf5ef] font-[Raleway,Arial,sans-serif] text-[#22110f]">
      <style jsx global>{`
        .hide-scrollbar {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        input[type="date"],
        input[type="time"] {
          text-align: left;
          -webkit-appearance: none;
          appearance: none;
        }
        input[type="date"]::-webkit-date-and-time-value,
        input[type="time"]::-webkit-date-and-time-value {
          text-align: left;
          min-width: 100%;
        }
      `}</style>

      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(255,217,82,0.18),transparent_28%),radial-gradient(circle_at_85%_18%,rgba(166,93,82,0.15),transparent_26%),linear-gradient(135deg,#fff8f1_0%,#fbf2eb_46%,#f5e4dc_100%)]" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1480px] flex-col px-4 py-3 sm:px-8 lg:px-14 lg:py-5">
        {databaseError ? <div role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-100 p-3 text-sm font-bold text-red-900">Database error: {databaseError}</div> : null}
        <div className="mb-4 bg-transparent lg:mb-6">
          <AdminMobileHeader />
        </div>

        <section className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-5">
          <div>
            <h1 className="hidden text-[30px] font-black leading-[0.95] tracking-[-0.055em] text-[#351614] sm:block sm:text-[36px] lg:text-[42px]">
              Reservation
            </h1>
            <p className="mt-2 hidden max-w-[560px] text-[14px] font-medium leading-relaxed text-[#6b5651] sm:block sm:text-[15px]">
              Manage reservations, events, and table bookings.
            </p>

            <div className="mt-0 inline-flex rounded-[18px] border border-[#ead6ce] bg-white/70 p-1 shadow-sm sm:mt-4">
              <button
                type="button"
                onClick={() => setActiveSection("bookings")}
                className={`rounded-[14px] px-5 py-3 text-[12px] font-black uppercase tracking-[0.1em] transition ${activeSection === "bookings" ? "bg-[#ffdb57] text-[#2b211f] shadow-md shadow-[#d6a83f]/20" : "text-[#6b5651] hover:bg-white"}`}
              >
                Reservations
              </button>
              <button
                type="button"
                onClick={() => setActiveSection("events")}
                className={`rounded-[14px] px-5 py-3 text-[12px] font-black uppercase tracking-[0.1em] transition ${activeSection === "events" ? "bg-[#ffdb57] text-[#2b211f] shadow-md shadow-[#d6a83f]/20" : "text-[#6b5651] hover:bg-white"}`}
              >
                Events
              </button>
            </div>
          </div>

          <div className="hidden items-center gap-3 sm:flex">
            {!embeddedInStaff && (
              <div className="relative">
                <button
                  type="button"
                  aria-label="Account menu"
                  aria-expanded={profileMenuOpen}
                  onClick={() => setProfileMenuOpen((open) => !open)}
                  className="grid h-12 w-12 place-items-center rounded-full border border-[#ead6ce] bg-white/90 text-[#5a302b] shadow-sm transition hover:bg-[#ffdb57]"
                >
                  <UserRound size={21} />
                </button>
                {profileMenuOpen && (
                  <div className="absolute right-0 top-[54px] z-[100] w-44 rounded-2xl border border-[#ead6ce] bg-white p-2 shadow-xl">
                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={async () => {
                        setSigningOut(true);
                        const { error } = await supabase.auth.signOut();
                        if (error) { window.alert(error.message); setSigningOut(false); return; }
                        router.replace("/login");
                        router.refresh();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-xs font-black text-[#5a302b] hover:bg-[#fff4e0] disabled:opacity-50"
                    >
                      <LogOut size={16} /> {signingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={openSharePopup}
              className="grid h-12 w-12 place-items-center rounded-[16px] border border-[#ead6ce] bg-white/80 text-[#5a302b] shadow-sm transition hover:bg-[#ffdb57]"
              aria-label="Share reservations"
            >
              <Share2 size={18} />
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeSection === "events") {
                  setCreateEventFavorite(false);
                  setEventCreationModalOpen(true);
                  return;
                }

                setSelectedEvent(null);
                setReservationModalOpen(true);
              }}
              className="inline-flex w-fit items-center rounded-[18px] bg-[#ffdb57] px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#2b211f] shadow-lg shadow-[#d6a83f]/20 transition hover:scale-[1.02] lg:px-6"
            >
              {activeSection === "events" ? "Create Event" : "Add Reservation"}
            </button>
          </div>
        </section>

        {/* Mobile-only booking workflow. Desktop and tablet keep their complete tables/calendars. */}
        <section className="mb-6 space-y-4 sm:hidden" aria-label="Mobile reservation manager">
          <div className="rounded-[22px] border border-[#ead6ce] bg-white/85 p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="mobile-reservation-date" className="text-[12px] font-black uppercase tracking-[0.08em] text-[#8f3f38]">Date</label>
              <div className="flex min-w-0 items-center gap-1.5">
                <button type="button" aria-label="Previous day" onClick={() => { const day = shiftReservationDate(selectedDate, -1); setSelectedDate(day); setEventDateFilter(day); }} className="grid h-10 w-9 shrink-0 place-items-center rounded-[12px] border border-[#ead6ce] bg-white text-[#2b211f] transition hover:bg-[#fff1cc]"><ChevronLeft size={18} /></button>
                <input
                  id="mobile-reservation-date"
                  type="date"
                  value={selectedDate}
                  onChange={(event) => {
                    if (!event.target.value) return;
                    setSelectedDate(event.target.value);
                    setEventDateFilter(event.target.value);
                  }}
                  className="w-[136px] min-w-0 rounded-[12px] border border-[#ead6ce] bg-white px-2 py-2.5 text-[12px] font-bold text-[#2b211f] outline-none focus:border-[#ffdb57]"
                />
                <button type="button" aria-label="Next day" onClick={() => { const day = shiftReservationDate(selectedDate, 1); setSelectedDate(day); setEventDateFilter(day); }} className="grid h-10 w-9 shrink-0 place-items-center rounded-[12px] border border-[#ead6ce] bg-white text-[#2b211f] transition hover:bg-[#fff1cc]"><ChevronRight size={18} /></button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (activeSection === "events") {
                  setCreateEventFavorite(false);
                  setEventCreationModalOpen(true);
                } else {
                  setSelectedEvent(null);
                  setSelectedTime(getCurrentTimeSlot());
                  setReservationModalOpen(true);
                }
              }}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-[15px] bg-[#ffdb57] px-4 py-3.5 text-[12px] font-black uppercase tracking-[0.07em] text-[#2b211f] shadow-sm"
            >
              <Plus size={17} /> {activeSection === "events" ? "Create Event" : "Add Reservation"}
            </button>
          </div>

          <div className="overflow-hidden rounded-[22px] border border-[#ead6ce] bg-white/90 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-[#eadbd6] px-4 py-3.5">
              <h2 className="text-[18px] font-black text-[#2b211f]">{activeSection === "events" ? "Events" : "Reservations"}</h2>
              <span className="text-[11px] font-bold text-[#8a746f]">{selectedDateLabel}</span>
            </div>
            {activeSection === "bookings" ? (
              selectedDateBookingRows.length ? (
                <div className="divide-y divide-[#eadbd6]">
                  {selectedDateBookingRows.map((reservation) => (
                    <div key={reservation.id} className="flex w-full items-center gap-3 px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (reservation.eventId && reservation.id.startsWith("event-summary-")) {
                            const event = upcomingEvents.find((item) => item.id === reservation.eventId);
                            if (event) setMobileEventDetails(event);
                          } else {
                            setBookingSaveError(null);
                            setSelectedBooking(reservation);
                          }
                        }}
                        aria-label={`View details for ${reservation.fullName}`}
                        className="min-w-0 flex-1 rounded-lg py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e9bd42]"
                      >
                        <div className="truncate text-[14px] font-black text-[#2b211f]">{reservation.fullName}</div>
                        <div className="mt-1 text-[12px] font-semibold text-[#8a746f]">{reservation.time}</div>
                      </button>
                      {reservation.id.startsWith("event-summary-") ? (
                        <span className={`shrink-0 rounded-full border px-2.5 py-1.5 text-[10px] font-black ${getBookingStatusClass(reservation.status)}`}>{getStatusLabel(reservation)}</span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Change status for ${reservation.fullName}, currently ${reservation.status}`}
                          onClick={() => setStatusBooking(reservation)}
                          className={`shrink-0 rounded-full border px-2.5 py-2 text-[10px] font-black transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e9bd42] ${getBookingStatusClass(reservation.status)}`}
                        >{getStatusLabel(reservation)}</button>
                      )}
                    </div>
                  ))}
                </div>
              ) : <p className="px-4 py-8 text-center text-[13px] font-medium text-[#8a746f]">No reservations for this date.</p>
            ) : (
              <>
                <div className="flex justify-end border-b border-[#eadbd6] px-4 py-2">
                  <button type="button" onClick={() => setEventDateFilter((current) => current ? null : selectedDate)} className="text-[11px] font-black text-[#8f3f38] underline underline-offset-4">
                    {eventDateFilter ? "Show all events" : "Only selected date"}
                  </button>
                </div>
                {displayedEvents.length ? (
                  <div className="divide-y divide-[#eadbd6]">
                    {displayedEvents.map((event) => (
                      <div key={event.id} className="flex items-center gap-2 px-4 py-3">
                        <button type="button" onClick={() => setMobileEventDetails(event)} className="min-w-0 flex-1 py-1 text-left">
                          <div className="truncate text-[14px] font-black text-[#2b211f]">{event.title}</div>
                          <div className="mt-1 text-[12px] font-semibold text-[#8a746f]">{event.dateLabel} {getEventMonthLabel(event, selectedDate)} · {event.timeLabel}</div>
                        </button>
                        <button type="button" onClick={() => void toggleEventFavorite(event)} aria-label={event.pinned ? `Remove ${event.title} from favorites` : `Favorite ${event.title}`} className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${event.pinned ? "bg-[#ffefad] text-[#a67800]" : "border border-[#ead6ce] bg-white text-[#8f3f38]"}`}><Star size={17} fill={event.pinned ? "currentColor" : "none"}/></button>
                        <button type="button" onClick={() => { setSelectedEvent(event); setSelectedDate(getEventDateValue(event, selectedDate)); setSelectedTime(event.timeLabel); setReservationModalOpen(true); }} aria-label={`Add reservation to ${event.title}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#ffdb57] text-[#2b211f]"><Plus size={18}/></button>
                      </div>
                    ))}
                  </div>
                ) : <p className="px-4 py-8 text-center text-[13px] font-medium text-[#8a746f]">No events for this date.</p>}
              </>
            )}
          </div>
        </section>

        {mobileEventDetails ? (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#2b1714]/50 px-4 py-6 backdrop-blur-sm sm:hidden" onClick={() => setMobileEventDetails(null)}>
            <div role="dialog" aria-modal="true" aria-label="Event details" className="w-full max-w-[420px] rounded-[24px] border border-[#ead6ce] bg-[#fff9f4] p-5 text-[#2b211f] shadow-2xl" onClick={(event) => event.stopPropagation()}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-[22px] font-black">{mobileEventDetails.title}</h3>
                <button type="button" onClick={() => setMobileEventDetails(null)} aria-label="Close event details" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white"><X size={18}/></button>
              </div>
              <p className="mt-2 text-[13px] font-medium text-[#7a605a]">{mobileEventDetails.subtitle}</p>
              <div className="mt-4 space-y-2 text-[13px] font-bold">
                <p>Date: {mobileEventDetails.dateLabel} {getEventMonthLabel(mobileEventDetails, selectedDate)}</p>
                <p>Time: {mobileEventDetails.timeLabel}</p>
                <p>Guests: {mobileEventDetails.guests}</p>
                <p>Tables: {mobileEventDetails.tables}</p>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button type="button" onClick={() => { const event = mobileEventDetails; setMobileEventDetails(null); setSelectedEvent(event); setSelectedDate(getEventDateValue(event, selectedDate)); setSelectedTime(event.timeLabel); setReservationModalOpen(true); }} className="rounded-[13px] bg-[#ffdb57] px-3 py-3 text-[12px] font-black">Add Reservation</button>
                <button type="button" onClick={() => { const event = mobileEventDetails; setMobileEventDetails(null); openEventDetails(event); }} className="rounded-[13px] border border-[#ead6ce] bg-white px-3 py-3 text-[12px] font-black">Full Details</button>
              </div>
            </div>
          </div>
        ) : null}

        {hasActiveEvents ? (
        <section className="mb-5 hidden sm:block">
          <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-3">
            {activeEvents.slice(0, 3).map((event, index) => {
              const [eventDayName = "", eventDay = ""] =
                event.dateLabel.split(" ");
              const cardStyles = [
                "from-[#9a3f38] via-[#b96955] to-[#c27b60]",
                "from-[#61412e] via-[#a66a3e] to-[#d09a54]",
                "from-[#314f47] via-[#56786a] to-[#8ba486]",
              ];
              const eventDateValue = getEventDateValue(event, selectedDate);
              const eventInPast = isPastDateTime(eventDateValue, event.timeLabel, todayValue);

              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => {
                    if (activeSection === "events") {
                      router.push(`/reservation/events/${event.id}`);
                      return;
                    }

                    setSelectedEvent(event);
                    setSelectedDate(getEventDateValue(event, selectedDate));
                    setSelectedTime(event.timeLabel);
                    setReservationModalOpen(true);
                  }}
                  className="group relative flex min-h-[134px] min-w-0 cursor-pointer flex-col overflow-hidden rounded-[22px] border border-[#ead6ce] bg-white text-left text-[#2b211f] shadow-lg shadow-[#9a5048]/12 transition hover:-translate-y-0.5 hover:shadow-xl"
                >
                  <div className="flex items-center gap-3 bg-[#ffdb57] px-5 py-3 text-[#2b211f]">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="text-[12px] font-black uppercase leading-none">
                        {eventDayName}
                      </span>
                      <span className="text-[25px] font-black leading-none tracking-[-0.06em]">
                        {eventDay}
                      </span>
                      <span className="text-[12px] font-black uppercase leading-none">
                        {getEventMonthLabel(event, selectedDate)}
                      </span>
                    </div>
                    <span className="h-6 w-px bg-[#d6a83f]/50" />
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-black leading-none">
                      <Clock3 size={15} />
                      {event.timeLabel}
                    </span>
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
                    <h3 className="line-clamp-1 text-[20px] font-black leading-tight tracking-[-0.04em] text-[#2b211f]">
                      {event.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug text-[#7a605a]">
                      {event.subtitle}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 border-t border-[#eadbd6] px-5 py-3 text-[12px] font-black text-[#2b211f]">
                    <span className="flex items-center gap-2 leading-tight">
                      <Users
                        size={17}
                        className="shrink-0 text-[#ffbf21]"
                        fill="currentColor"
                      />
                      <span className="min-w-0 truncate">
                        {event.guests.replace(/\s*guests/i, "")}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 border-l border-[#eadbd6] pl-4 leading-tight">
                      <Table2 size={17} className="shrink-0 text-[#ffbf21]" />
                      <span className="min-w-0">
                        {event.tables.replace(/\s*tables/i, "")}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
        ) : null}
        {activeSection === "bookings" ? (
        <>
        <section className="mb-5 hidden rounded-[24px] border border-[#ead6ce] bg-white/86 p-4 sm:block text-[#22110f] shadow-xl shadow-[#9a5048]/10 backdrop-blur-md lg:p-5">
          <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[21px] font-black tracking-[-0.035em] text-[#2b211f]">
                Select date &amp; time
              </h2>
              <p className="mt-1 text-[12px] font-bold text-[#8a746f]">
                To complete your reservation.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="rounded-2xl border border-[#e6cec5] bg-[#fff7f1] px-4 py-2.5 text-[12px] font-black uppercase tracking-[0.08em] text-[#5a302b]">
                {selectedDateLabel}
              </span>
              <label
                className="relative grid h-11 w-11 cursor-pointer place-items-center overflow-hidden rounded-[15px] border border-[#e6cec5] bg-white/85 text-[#5a302b] shadow-sm transition hover:bg-[#ffdb57]"
                aria-label="Choose date from calendar"
              >
                <CalendarDays size={18} className="pointer-events-none" />
                <input
                  ref={dateInputRef}
                  type="date"
                  value={selectedDate}
                  min={todayValue}
                  onChange={(event) => {
                    if (!event.target.value || event.target.value < todayValue) return;
                    setSelectedDate(event.target.value);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  aria-label="Reservation date"
                />
              </label>
            </div>
          </div>

          <div className="relative mb-5 flex items-center gap-3 border-b border-[#eadbd6] pb-5">
            <button
              type="button"
              onClick={() => scrollByAmount(dateRef, "left")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
              aria-label="Previous dates"
            >
              <ChevronLeft size={21} />
            </button>

            <div
              ref={dateRef}
              className="hide-scrollbar flex flex-1 gap-4 overflow-x-auto scroll-smooth py-1"
            >
              {dates.map((date) => {
                const active = date.value === selectedDate;
                const disabledDate = isPastDateValue(date.value, todayValue);
                return (
                  <button
                    key={date.value}
                    type="button"
                    data-date-value={date.value}
                    disabled={disabledDate}
                    onClick={() => {
                      if (disabledDate) return;
                      setSelectedDate(date.value);
                    }}
                    className={`min-w-[82px] rounded-[18px] border px-3 py-3 text-center transition ${disabledDate ? "cursor-not-allowed border-[#ead6ce] bg-[#f0e5df]/70 text-[#b5a4a0] opacity-55" : active ? "border-[#ffdb57] bg-[#ffdb57] text-[#2b211f] shadow-lg shadow-[#e6bc40]/25" : "border-[#e7cfc7] bg-white/75 text-[#2b211f] hover:border-[#ffdb57] hover:bg-[#fff8dd]"}`}
                  >
                    <span className="block text-[11px] font-black uppercase tracking-[0.06em]">
                      {date.weekday}
                    </span>
                    <span className="mt-2 block text-[24px] font-black leading-none tracking-[-0.04em]">
                      {date.day}
                    </span>
                    <span className="mt-2 block text-[12px] font-black uppercase tracking-[0.08em]">
                      {date.month}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollByAmount(dateRef, "right")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
              aria-label="Next dates"
            >
              <ChevronRight size={21} />
            </button>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => scrollByAmount(timeRef, "left")}
              className="hidden h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57] sm:grid"
              aria-label="Previous times"
            >
              <ChevronLeft size={21} />
            </button>

            <div
              ref={timeRef}
              className="hide-scrollbar flex flex-1 gap-4 overflow-x-auto scroll-smooth py-1"
            >
              {times
                .filter((time) => !isPastDateTime(selectedDate, time.value, todayValue))
                .map((time) => {
                const active = time.value === selectedTime;
                return (
                  <button
                    key={time.value}
                    type="button"
                    onClick={() => {
                      setSelectedEvent(null);
                      setSelectedTime(time.value);
                      setReservationModalOpen(true);
                    }}
                    className={`min-w-[92px] rounded-[16px] border px-4 py-3 text-[14px] font-black transition ${active ? "border-[#ffdb57] bg-[#ffdb57] text-[#2b211f] shadow-lg shadow-[#e6bc40]/25" : "border-[#ead6ce] bg-white/75 text-[#2b211f] hover:border-[#ffdb57] hover:bg-[#fff8dd]"}`}
                  >
                    {time.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollByAmount(timeRef, "right")}
              className="hidden h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57] sm:grid"
              aria-label="Next times"
            >
              <ChevronRight size={21} />
            </button>
          </div>
        </section>

        </>
        ) : null}

        {activeSection === "events" ? (
          <section className="mb-10 hidden overflow-hidden rounded-[26px] border border-[#ead6ce] bg-white/88 text-[#2b211f] shadow-xl sm:block shadow-[#9a5048]/10 backdrop-blur-md">
            <div className="grid gap-4 border-b border-[#eadbd6] px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-center lg:px-8">
              {eventView === "month" ? (
                <div className="inline-flex items-center justify-start gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDate((value) => moveMonth(value, "previous"))
                    }
                    className="grid h-10 w-10 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <h3 className="min-w-[170px] text-center text-[24px] font-black tracking-[-0.04em] text-[#2b211f]">
                    {monthTitle}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDate((value) => moveMonth(value, "next"))
                    }
                    className="grid h-10 w-10 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
                    aria-label="Next month"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-4">
                  <h2 className="text-[21px] font-black tracking-[-0.05em]">
                    Events
                  </h2>
                  <p className="text-[12px] font-black uppercase tracking-[0.1em] text-[#8a746f]">
                    {displayedEvents.length} events · {displayedEventGuests} guests
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-start gap-3 sm:justify-end">
                <div className="inline-flex rounded-[16px] border border-[#ead6ce] bg-[#fff7f1] p-1">
                  <button
                    type="button"
                    onClick={() => { setEventDateFilter(null); setEventView("list"); }}
                    className={`rounded-[12px] px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.1em] transition ${eventView === "list" ? "bg-[#ffdb57] text-[#2b211f]" : "text-[#6b5651] hover:bg-white"}`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEventDateFilter(null); setEventView("month"); }}
                    className={`rounded-[12px] px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.1em] transition ${eventView === "month" ? "bg-[#ffdb57] text-[#2b211f]" : "text-[#6b5651] hover:bg-white"}`}
                  >
                    Month
                  </button>
                </div>
              </div>
            </div>


            {eventView === "list" ? (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-[760px] w-full border-collapse text-left">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[#f5ebe5] text-[9px] font-black uppercase tracking-[0.1em] text-[#8f3f38]">
                        <th className="px-5 py-3 lg:px-8">Event</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Time</th>
                        <th className="px-5 py-3">Guests</th>
                        <th className="px-5 py-3">Tables</th>
                        <th className="px-5 py-3 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eadbd6]">
                      {displayedEvents.map((event) => {
                        const eventDateValue = getEventDateValue(event, selectedDate);
                        const eventInPast = isPastDateTime(eventDateValue, event.timeLabel, todayValue);

                        return (
                        <tr
                          key={event.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openEventDetails(event)}
                          onKeyDown={(keyboardEvent) => {
                            if (keyboardEvent.key === "Enter" || keyboardEvent.key === " ") {
                              keyboardEvent.preventDefault();
                              openEventDetails(event);
                            }
                          }}
                          className="cursor-pointer bg-white/50 transition hover:bg-[#fff8ec] focus:outline-none focus:ring-2 focus:ring-[#ffdb57]"
                        >
                          <td className="px-5 py-4 lg:px-8">
                            <div className="min-w-0">
                              <p className="truncate text-[14px] font-black text-[#2b211f]">
                                {event.title}
                              </p>
                              <p className="mt-1 max-w-[210px] truncate text-[12px] font-semibold text-[#7a605a]">
                                {event.subtitle}
                              </p>
                            </div>
                          </td>
                          <td className="px-5 py-4 text-[13px] font-black text-[#2b211f]">
                            {event.dateLabel} {getEventMonthLabel(event, selectedDate)}
                          </td>
                          <td className="px-5 py-4 text-[13px] font-black text-[#2b211f]">
                            {event.timeLabel}
                          </td>
                          <td className="px-5 py-4 text-[13px] font-black text-[#2b211f]">
                            {event.guests.replace(/\s*guests/i, "")}
                          </td>
                          <td className="px-5 py-4 text-[13px] font-black text-[#2b211f]">
                            {event.tables.replace(/\s*tables/i, "")}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <div className="inline-flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={(clickEvent) => { clickEvent.stopPropagation(); void toggleEventFavorite(event); }}
                                onKeyDown={(keyEvent) => keyEvent.stopPropagation()}
                                className={`inline-flex h-9 w-9 items-center justify-center rounded-full ${event.pinned ? "bg-[#ffefad] text-[#a67800]" : "bg-[#fff7f1] text-[#b79d95]"}`}
                                title={event.pinned ? "Remove from favorites" : "Add to favorites"}
                                aria-label={event.pinned ? `Remove ${event.title} from favorites` : `Favorite ${event.title}`}
                              >
                                <Star size={16} fill={event.pinned ? "currentColor" : "none"} />
                              </button>
                              <button
                                type="button"
                                onClick={(clickEvent) => {
                                  clickEvent.stopPropagation();
                                  setSelectedEvent(event);
                                  setSelectedDate(getEventDateValue(event, selectedDate));
                                  setSelectedTime(event.timeLabel);
                                  setReservationModalOpen(true);
                                }}
                                onKeyDown={(keyEvent) => keyEvent.stopPropagation()}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#e6c13d] bg-[#ffdb57] text-[#2b211f] shadow-sm transition hover:bg-[#ffea94] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8f3f38]"
                                title={`Quick add reservation to ${event.title}`}
                                aria-label={`Quick add reservation to ${event.title}`}
                              >
                                <Plus size={18} strokeWidth={2.8} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {displayedEvents.length === 0 ? (
                    <div className="px-5 py-10 text-center text-[13px] font-semibold text-[#8a746f]">
                      No events recorded for this date.
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col gap-4 border-t border-[#eadbd6] px-5 py-5 text-[14px] font-medium text-[#6b5651] sm:flex-row sm:items-center sm:justify-between lg:px-8">
                  <div className="flex flex-wrap items-center gap-3">
                    <p>Showing {displayedEvents.length} of {upcomingEvents.length} events</p>
                    {eventDateFilter ? (
                      <button type="button" onClick={() => setEventDateFilter(null)} className="rounded-xl border border-[#ead6ce] bg-white px-3 py-2 text-[11px] font-black text-[#8f3f38] hover:bg-[#fff8dd]">
                        {eventDateFilter} · Show all events
                      </button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="grid h-10 w-10 place-items-center rounded-xl border border-[#ead6ce] bg-white">
                      <ChevronLeft size={18} />
                    </button>
                    <button className="grid h-10 w-10 place-items-center rounded-xl bg-[#ffdb57] font-black text-[#2b211f]">
                      1
                    </button>
                    <button className="grid h-10 w-10 place-items-center rounded-xl border border-[#ead6ce] bg-white">
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-5 lg:p-8">
                <div className="grid grid-cols-7 overflow-hidden rounded-[24px] border border-[#eadbd6] bg-white/70">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (day) => (
                      <div
                        key={day}
                        className="border-b border-[#eadbd6] bg-[#f5ebe5] px-3 py-3 text-center text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]"
                      >
                        {day}
                      </div>
                    ),
                  )}

                  {monthDays.map((cell) => {
                    const active =
                      cell.day && Number(selectedDate.slice(-2)) === cell.day;
                    const isToday = cell.dateValue === todayValue;
                    const isPastCalendarDate = Boolean(cell.dateValue && cell.dateValue < todayValue);
                    const eventTotal = cell.dateValue
                      ? upcomingEvents.filter(
                          (event) => getEventDateValue(event, selectedDate) === cell.dateValue,
                        ).length
                      : 0;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        disabled={!cell.day}
                        onClick={() => {
                          if (!cell.dateValue) return;
                          setSelectedDate(cell.dateValue);
                          setEventDateFilter(cell.dateValue);
                          setEventView("list");
                        }}
                        className={`relative min-h-[112px] border-b border-r border-[#eadbd6] p-3 transition ${!cell.day ? "cursor-default bg-[#fbf5ef]/70" : isPastCalendarDate ? "cursor-pointer bg-[#f0e5df]/55 text-[#8a746f] hover:bg-[#e8d9d1]" : "cursor-pointer bg-white/55 hover:bg-[#fff8dd]"} ${active && !isPastCalendarDate ? "bg-[#fff4c8]" : ""} ${isToday ? "ring-1 ring-inset ring-[#9b4439]" : ""}`}
                      >
                        {cell.day ? (
                          <>
                            <span
                              className={`absolute left-3 top-3 inline-flex min-w-[34px] items-center justify-center rounded-full px-2 py-1 text-[15px] font-black ${isToday ? "bg-[#9b4439] text-white" : isPastCalendarDate ? "text-[#8a746f]" : "text-[#2b211f]"}`}
                            >
                              {cell.day}
                            </span>
                            <span
                              className={`mx-auto mt-7 grid h-14 w-14 place-items-center rounded-full text-[24px] font-black ${isToday ? "bg-[#9b4439] text-white" : isPastCalendarDate ? "bg-[#e2d7d2] text-[#766963]" : eventTotal > 0 ? "bg-[#ffdb57] text-[#2b211f]" : "bg-[#f0e5df] text-[#8a746f]"}`}
                              aria-label={`${eventTotal} events`}
                            >
                              {eventTotal}
                            </span>
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        ) : null}

        {activeSection === "bookings" ? (
          <section className="mb-10 hidden overflow-hidden rounded-[26px] border border-[#ead6ce] bg-white/88 text-[#2b211f] shadow-xl sm:block shadow-[#9a5048]/10 backdrop-blur-md">
            <div className="grid gap-4 border-b border-[#eadbd6] px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-center lg:px-8">
              {reservationView === "month" ? (
                <div className="inline-flex items-center justify-start gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDate((value) => moveMonth(value, "previous"))
                    }
                    className="grid h-10 w-10 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <h3 className="min-w-[170px] text-center text-[24px] font-black tracking-[-0.04em] text-[#2b211f]">
                    {monthTitle}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDate((value) => moveMonth(value, "next"))
                    }
                    className="grid h-10 w-10 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#2b211f] shadow-sm transition hover:bg-[#ffdb57]"
                    aria-label="Next month"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-baseline gap-4">
                  <h2 className="text-[21px] font-black tracking-[-0.05em]">
                    Reservations
                  </h2>
                  <p className="text-[12px] font-black uppercase tracking-[0.1em] text-[#8a746f]">
                    {totalGuests} guests · {totalTables} tables
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-start gap-3 sm:justify-end">
                <div className="inline-flex rounded-[16px] border border-[#ead6ce] bg-[#fff7f1] p-1">
                  <button
                    type="button"
                    onClick={() => setReservationView("table")}
                    className={`rounded-[12px] px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.1em] transition ${reservationView === "table" ? "bg-[#ffdb57] text-[#2b211f]" : "text-[#6b5651] hover:bg-white"}`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setReservationView("month")}
                    className={`rounded-[12px] px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.1em] transition ${reservationView === "month" ? "bg-[#ffdb57] text-[#2b211f]" : "text-[#6b5651] hover:bg-white"}`}
                  >
                    Month
                  </button>
                </div>
              </div>
            </div>

            {reservationView === "table" ? (
              <>
                <div className="max-h-[460px] overflow-auto">
                  <table className="min-w-[600px] w-full table-fixed border-collapse text-left sm:min-w-[720px]">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[#f5ebe5] text-[9px] font-black uppercase tracking-[0.1em] text-[#8f3f38]">
                        <th className="w-[48px] px-1 py-2 sm:w-[58px] sm:px-2 sm:py-2.5">Time</th>
                        <th className="w-[98px] px-1 py-2 sm:w-[118px] sm:px-2 sm:py-2.5">Full Name</th>
                        <th className="w-[78px] px-1 py-2 sm:w-[96px] sm:px-2 sm:py-2.5">Phone</th>
                        <th className="w-[58px] px-1 py-2 text-center sm:w-[64px] sm:px-2 sm:py-2.5">Guests</th>
                        <th className="w-[78px] px-1 py-2 sm:w-[96px] sm:px-2 sm:py-2.5">Table</th>
                        <th className="w-[88px] px-1 py-2 sm:w-[115px] sm:px-2 sm:py-2.5">Type</th>
                        <th className="w-[86px] px-1 py-2 text-center sm:w-[104px] sm:px-2 sm:py-2.5">Confirm</th>
                        <th className="w-[94px] px-1 py-2 text-center sm:w-[116px] sm:px-2 sm:py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eadbd6]">
                      {selectedDateBookingRows.map((reservation) => (
                        <tr
                          key={reservation.id}
                          className="bg-white/50 transition hover:bg-[#fff8ec]"
                        >
                          <td className="px-1.5 py-1.5 text-[10px] font-black text-[#2b211f] sm:px-2 sm:py-2 sm:text-[12px]">
                            {reservation.time}
                          </td>
                          <td className="px-1.5 py-1.5 sm:px-2 sm:py-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (reservation.id.startsWith("event-summary-") && reservation.eventId) {
                                  const event = upcomingEvents.find((item) => item.id === reservation.eventId);
                                  if (event) openEventDetails(event);
                                } else setSelectedBooking(reservation);
                              }}
                              className="block max-w-full truncate text-left text-[10px] font-black leading-none text-[#2b211f] transition hover:text-[#8f3f38] sm:text-[12px]"
                            >
                              {reservation.fullName}
                            </button>
                          </td>
                          <td className="px-1 py-1.5 text-[10px] font-black text-[#2b211f] sm:px-2 sm:py-2 sm:text-[12px]">
                            {reservation.phone}
                          </td>
                          <td className="px-1 py-1.5 text-center sm:px-2 sm:py-2">
                            <input
                              type="number"
                              min="1"
                              value={reservation.guests}
                              onChange={(event) =>
                                updateBookingRow(reservation.id, {
                                  guests: Number(event.target.value) || 1,
                                })
                              }
                              className="mx-auto h-7 w-[38px] rounded-[10px] border border-[#ead6ce] bg-white px-1 text-center text-[10px] font-black text-[#2b211f] outline-none focus:border-[#ffdb57] sm:h-8 sm:w-[50px] sm:rounded-[12px] sm:px-2 sm:text-[12px]"
                            />
                          </td>
                          <td className="px-1 py-1.5 sm:px-2 sm:py-2">
                            <input
                              value={reservation.table}
                              readOnly={reservation.id.startsWith("event-summary-")}
                              onChange={(event) =>
                                updateBookingRow(reservation.id, {
                                  table: event.target.value,
                                })
                              }
                              className="h-7 w-[86px] max-w-full rounded-[10px] border border-[#ead6ce] bg-white px-2 text-[10px] font-black text-[#2b211f] outline-none focus:border-[#ffdb57] sm:h-8 sm:w-[104px] sm:rounded-[12px] sm:px-2 sm:text-[12px]"
                            />
                          </td>
                          <td className="px-1 py-1.5 text-[10px] font-black text-[#2b211f] sm:px-2 sm:py-2 sm:text-[11px]">
                            {reservation.reservationType === "Event" ? "Event" : reservation.reservationType || "Regular Booking"}
                          </td>
                          <td className="px-1 py-1.5 text-center sm:px-2 sm:py-2">
                            <button
                              type="button"
                              disabled={reservation.id.startsWith("event-summary-")}
                              onClick={(event) => {
                                event.stopPropagation();
                                updateBookingRow(reservation.id, {
                                  confirmedAt: getConfirmStamp(), confirmedBy: confirmationUserName,
                                });
                              }}
                              className="inline-flex min-h-9 min-w-[82px] items-center justify-center rounded-[12px] border border-[#ead6ce] bg-white px-2 py-1 text-[9px] font-black text-[#2b211f] transition hover:bg-[#fff8dd] sm:min-h-[42px] sm:min-w-[104px] sm:px-2 sm:text-[11px]"
                            >
                              {reservation.confirmedAt ? (
                                <span className="flex flex-col items-center leading-[1.25]">
                                  <span>Confirmed</span>
                                  <span className="mt-0.5 text-[9px] font-bold text-[#8f3f38]">{confirmationDetails(reservation.confirmedAt)?.stamp}</span>
                                </span>
                              ) : "Confirm"}
                            </button>
                          </td>
                          <td className="px-1 py-1.5 text-center sm:px-2 sm:py-2">
                            <button
                              type="button"
                              disabled={reservation.id.startsWith("event-summary-")}
                              onClick={(event) => {
                                event.stopPropagation();
                                if (reservation.status === "Pending") {
                                  setBookingStatus(reservation, "Arrived");
                                  return;
                                }
                                setStatusBooking(reservation);
                              }}
                              className={`inline-flex h-7 min-w-[82px] items-center justify-center rounded-full border px-2 text-[9px] font-black sm:h-8 sm:min-w-[100px] sm:px-4 sm:text-[11px] ${getBookingStatusClass(reservation.status)}`}
                            >
                              {getStatusLabel(reservation)}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-5 lg:p-8">
                <div className="grid grid-cols-7 overflow-hidden rounded-[24px] border border-[#eadbd6] bg-white/70">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (day) => (
                      <div
                        key={day}
                        className="border-b border-[#eadbd6] bg-[#f5ebe5] px-3 py-3 text-center text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]"
                      >
                        {day}
                      </div>
                    ),
                  )}

                  {monthDays.map((cell) => {
                    const active =
                      cell.day && Number(selectedDate.slice(-2)) === cell.day;
                    const isToday = cell.dateValue === todayValue;
                    const isPastCalendarDate = Boolean(cell.dateValue && cell.dateValue < todayValue);
                    const disabledCalendarDate = !cell.day || !cell.dateValue;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        disabled={disabledCalendarDate}
                        onClick={() => {
                          if (!cell.dateValue || disabledCalendarDate) return;
                          setSelectedDate(cell.dateValue);
                          setReservationView("table");
                        }}
                        className={`relative min-h-[112px] border-b border-r border-[#eadbd6] p-3 transition ${!cell.day ? "cursor-default bg-[#fbf5ef]/70" : isPastCalendarDate ? "cursor-pointer bg-[#f0e5df]/55 text-[#8a746f] hover:bg-[#e8d9d1]" : "cursor-pointer bg-white/55 hover:bg-[#fff8dd]"} ${active ? "ring-2 ring-inset ring-[#9b4439]" : ""} ${isToday ? "ring-1 ring-inset ring-[#9b4439]" : ""}`}
                      >
                        {cell.day ? (
                          <>
                            <span
                              className={`absolute left-3 top-3 inline-flex min-w-[34px] items-center justify-center rounded-full px-2 py-1 text-[15px] font-black ${isToday ? "bg-[#9b4439] text-white" : "text-[#2b211f]"}`}
                            >
                              {cell.day}
                            </span>
                            <span
                              className={`mx-auto mt-7 grid h-14 w-14 place-items-center rounded-full text-[24px] font-black ${isToday ? "bg-[#9b4439] text-white" : isPastCalendarDate ? "bg-[#e2d7d2] text-[#766963]" : cell.total > 0 ? "bg-[#ffdb57] text-[#2b211f]" : "bg-[#f0e5df] text-[#8a746f]"}`}
                              aria-label={`${cell.total} reservations`}
                            >
                              {cell.total}
                            </span>
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        ) : null}

        {eventCreationModalOpen ? (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-[#2b1714]/45 px-4 py-6 backdrop-blur-sm"
            onClick={() => setEventCreationModalOpen(false)}
          >
            <div
              className="w-full max-w-[700px] overflow-hidden rounded-[28px] border border-[#ead6ce] bg-[#fff9f4] text-[#2b211f] shadow-2xl shadow-[#5f2b26]/25"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#eadbd6] px-6 py-5">
                <div>
                  <h3 className="text-[24px] font-black tracking-[-0.045em]">
                    Create Event
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEventCreationModalOpen(false)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#5a302b] transition hover:bg-[#ffdb57]"
                  aria-label="Close create event"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Event name
                  </span>
                  <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,430px)_52px] sm:items-center">
                    <input
                      type="text"
                      placeholder="Event title"
                      value={newEvent.title}
                      onChange={(event) => setNewEvent((current) => ({ ...current, title: event.target.value }))}
                      className="w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                    />
                    <button
                      type="button"
                      onClick={() => setCreateEventFavorite((value) => !value)}
                      className={`grid h-[48px] w-[52px] place-items-center rounded-[16px] border transition ${createEventFavorite ? "border-[#ffdb57] bg-[#ffdb57] text-[#2b211f]" : "border-[#ead6ce] bg-white text-[#8f3f38] hover:bg-[#fff7f1]"}`}
                      aria-label="Set as favorite event"
                    >
                      <Star size={20} fill={createEventFavorite ? "currentColor" : "none"} />
                    </button>
                  </div>
                </div>

                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Event Type</span>
                  <select value={newEvent.eventType} onChange={(event) => setNewEvent((current) => ({ ...current, eventType: event.target.value }))} className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-[14px] font-bold outline-none focus:border-[#ffdb57]">
                    <option value="Football Event">Football Event</option>
                    <option value="Basketball Event">Basketball Event</option>
                    <option value="Other">Other</option>
                  </select>
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Description
                  </span>
                  <input
                    type="text"
                    placeholder="Short event description"
                    value={newEvent.description}
                    onChange={(event) => setNewEvent((current) => ({ ...current, description: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Date
                  </span>
                  <input
                    type="date"
                    min={todayValue}
                    value={newEvent.date}
                    onChange={(event) => setNewEvent((current) => ({ ...current, date: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Time
                  </span>
                  <input
                    type="time"
                    value={newEvent.time}
                    onChange={(event) => setNewEvent((current) => ({ ...current, time: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Expected guests
                  </span>
                  <input
                    type="number"
                    min="1"
                    placeholder="40"
                    value={newEvent.guests}
                    onChange={(event) => setNewEvent((current) => ({ ...current, guests: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Tables
                  </span>
                  <input
                    type="text"
                    placeholder="8/20"
                    value={newEvent.tables}
                    onChange={(event) => setNewEvent((current) => ({ ...current, tables: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>


              </div>

              {databaseError ? <p role="alert" className="px-6 pb-2 text-[12px] font-bold text-[#a33b30]">{databaseError}</p> : null}
              <div className="flex flex-col-reverse gap-3 border-t border-[#eadbd6] px-6 py-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEventCreationModalOpen(false)}
                  className="rounded-[16px] border border-[#ead6ce] bg-white px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#6b5651] transition hover:bg-[#fff7f1]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveNewEvent()}
                  className="rounded-[16px] bg-[#ffdb57] px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#2b211f] shadow-lg shadow-[#d6a83f]/20 transition hover:scale-[1.02]"
                >
                  Save event
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {databaseError ? <p role="alert" className="mx-auto mb-3 max-w-md rounded-lg bg-red-100 px-4 py-3 text-sm font-bold text-red-800">Database: {databaseError}</p> : null}
        {dbLoading && accessStatus === "allowed" ? <p className="text-center text-sm">Loading reservations…</p> : null}
        {reservationModalOpen ? (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-[#2b1714]/45 px-4 py-6 backdrop-blur-sm"
            onClick={() => setReservationModalOpen(false)}
          >
            <div
              className="max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-[28px] border border-[#ead6ce] bg-[#fff9f4] text-[#2b211f] shadow-2xl shadow-[#5f2b26]/25"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#eadbd6] px-6 py-5">
                <div>
                  <h3 className="text-[24px] font-black tracking-[-0.045em]">
                    Reservation details
                  </h3>
                  <p className="mt-1 text-[13px] font-bold text-[#8a746f]">
                    {selectedEvent
                      ? `${selectedEvent.title} · ${selectedEvent.dateLabel} · ${selectedEvent.timeLabel}`
                      : `${selectedDateLabel} · ${selectedTime}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReservationModalOpen(false)}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#5a302b] transition hover:bg-[#ffdb57]"
                  aria-label="Close reservation details"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid gap-4 px-6 py-5 sm:grid-cols-2">
                {selectedEvent ? (
                  <div className="sm:col-span-2 rounded-[18px] bg-[#fff1cf] px-4 py-3">
                    <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                      Event
                    </p>
                    <p className="mt-1 text-[14px] font-black text-[#2b211f]">
                      {selectedEvent.title} · {selectedEvent.dateLabel} · {selectedEvent.timeLabel} · {selectedEvent.guests} · {selectedEvent.tables}
                    </p>
                  </div>
                ) : null}

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Phone
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    required
                    minLength={8}
                    pattern="[0-9]{8,}"
                    title="Enter at least 8 digits. Numbers only."
                    placeholder="Phone number (min. 8 digits)"
                    value={newBooking.phone}
                    onChange={(event) => setNewBooking((current) => ({ ...current, phone: phoneDigits(event.target.value) }))}
                    className={`mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57] ${newBookingAttempted && invalidReservationFields(newBooking.fullName, newBooking.phone, Number(newBooking.guests)).phone ? invalidFieldClass : ""}`}
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Full name
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="Customer name"
                    value={newBooking.fullName}
                    onChange={(event) => setNewBooking((current) => ({ ...current, fullName: event.target.value }))}
                    className={`mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57] ${newBookingAttempted && invalidReservationFields(newBooking.fullName, newBooking.phone, Number(newBooking.guests)).fullName ? invalidFieldClass : ""}`}
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Guests
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    placeholder="2"
                    value={newBooking.guests}
                    onChange={(event) => setNewBooking((current) => ({ ...current, guests: Number(event.target.value) }))}
                    className={`mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57] ${newBookingAttempted && invalidReservationFields(newBooking.fullName, newBooking.phone, Number(newBooking.guests)).guests ? invalidFieldClass : ""}`}
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Table
                  </span>
                  <input
                    type="text"
                    placeholder="Indoor 12"
                    value={newBooking.table}
                    onChange={(event) => setNewBooking((current) => ({ ...current, table: event.target.value }))}
                    className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                {!selectedEvent ? (
                  <>
                    <label className="block">
                      <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                        Date
                      </span>
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(event) => {
                          if (event.target.value) setSelectedDate(event.target.value);
                        }}
                        className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                        Time
                      </span>
                      <input
                        type="time"
                        value={selectedTime}
                        onChange={(event) => {
                          if (event.target.value) setSelectedTime(event.target.value);
                        }}
                        className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                      />
                    </label>
                  </>
                ) : null}

                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Reservation Type</span>
                  <select value={selectedEvent ? "Event" : newBooking.reservationType} disabled={Boolean(selectedEvent)} onChange={(event) => setNewBooking((current) => ({ ...current, reservationType: event.target.value as ReservationType }))} className="mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-[14px] font-bold outline-none focus:border-[#ffdb57]" aria-label="Reservation Type">
                    {selectedEvent ? <option value="Event">Event: {selectedEvent.title}</option> : RESERVATION_TYPES.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    Notes
                  </span>
                  <textarea
                    rows={3}
                    placeholder="Special requests or notes"
                    value={newBooking.notes}
                    onChange={(event) => setNewBooking((current) => ({ ...current, notes: event.target.value }))}
                    className="mt-2 w-full resize-none rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-[14px] font-bold outline-none transition focus:border-[#ffdb57]"
                  />
                </label>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1 text-[13px] font-black text-[#2b211f]">
                  <span className="mr-1 text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">
                    History
                  </span>
                  <span className="rounded-full bg-[#fff7f1] px-3 py-1.5">
                    {bookingRows.filter((row) => row.phone === newBooking.phone && row.phone).length} bookings
                  </span>
                  <span className="rounded-full bg-[#ffe3df] px-3 py-1.5 text-[#9b4439]">
                    {bookingRows.filter((row) => row.phone === newBooking.phone && row.status === "No Show").length} No Show
                  </span>
                </div>
              </div>

              {newBookingError ? <p role="alert" className="px-6 pb-2 text-[12px] font-bold text-[#a33b30]">{newBookingError}</p> : null}
              <div className="flex flex-col-reverse gap-3 border-t border-[#eadbd6] px-6 py-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setReservationModalOpen(false)}
                  className="rounded-[16px] border border-[#ead6ce] bg-white px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#6b5651] transition hover:bg-[#fff7f1]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveNewReservation}
                  className="rounded-[16px] bg-[#ffdb57] px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#2b211f] shadow-lg shadow-[#d6a83f]/20 transition hover:scale-[1.02]"
                >
                  Save reservation
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {statusBooking ? (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-[#2b1714]/45 px-4 py-6 backdrop-blur-sm"
            onClick={() => setStatusBooking(null)}
          >
            <div
              className="w-full max-w-[430px] overflow-hidden rounded-[28px] border border-[#ead6ce] bg-[#fff9f4] text-[#2b211f] shadow-2xl shadow-[#5f2b26]/25"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#eadbd6] px-5 py-4">
                <div>
                  <h3 className="text-[22px] font-black tracking-[-0.045em]">Change status</h3>
                  <p className="mt-1 text-[12px] font-black uppercase tracking-[0.08em] text-[#8a746f]">{statusBooking.fullName}</p>
                </div>
                <button type="button" onClick={() => setStatusBooking(null)} className="grid h-10 w-10 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#8f3f38] transition hover:bg-[#ffdb57]" aria-label="Close status popup">
                  <X size={18} />
                </button>
              </div>
              <div className="grid gap-3 px-5 py-5">
                {(["Pending", "Confirmed", "Arrived", "Late", "No Show", "Cancelled"] as Reservation["status"][]).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      setBookingStatus(statusBooking, status);
                      setStatusBooking(null);
                    }}
                    className={`flex min-h-[44px] items-center justify-between rounded-[16px] border px-4 text-[13px] font-black ${getBookingStatusClass(status)}`}
                  >
                    <span>{status}</span>
                    {status === "Arrived" ? <span>{statusBooking.arrivedAt || getNowTimeLabel()}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {selectedBooking ? (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-[#2b1714]/45 px-4 py-6 backdrop-blur-sm"
            onClick={() => setSelectedBooking(null)}
          >
            <div
              className="max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-[28px] border border-[#ead6ce] bg-[#fff9f4] text-[#2b211f] shadow-2xl shadow-[#5f2b26]/25"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#eadbd6] px-6 py-5">
                <div>
                  <h3 className="text-[20px] font-black tracking-[-0.045em]">Reservation details</h3>
                </div>
                <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setBookingSaveError(null); setDeleteBookingOpen(true); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#f2c1b9] bg-white text-[#a33b30] transition hover:bg-[#ffe8e3]" aria-label="Delete reservation" title="Delete reservation"><Trash2 size={18}/></button>
                <button type="button" onClick={() => setSelectedBooking(null)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#ead6ce] bg-white text-[#5a302b] transition hover:bg-[#ffdb57]" aria-label="Close reservation details">
                  <X size={18} />
                </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 px-4 py-5 sm:gap-4 sm:px-6">
                <label className="col-span-2 block">
                  <span className="text-[11px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Client name</span>
                  <input required value={selectedBooking.fullName} onChange={(event) => setSelectedBooking({ ...selectedBooking, fullName: event.target.value })} className={`mt-2 min-h-[46px] w-full rounded-[16px] border border-[#ead6ce] bg-white px-4 py-3 text-left text-[14px] font-bold outline-none transition focus:border-[#ffdb57] ${bookingEditAttempted && invalidReservationFields(selectedBooking.fullName, selectedBooking.phone, Number(selectedBooking.guests)).fullName ? invalidFieldClass : ""}`} />
                </label>
                <label className="block min-w-0 ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Phone</span>
                  <input type="tel" inputMode="numeric" autoComplete="tel" required minLength={8} pattern="[0-9]{8,}" title="Enter at least 8 digits. Numbers only." value={selectedBooking.phone} onChange={(event) => setSelectedBooking({ ...selectedBooking, phone: phoneDigits(event.target.value) })} className={`mt-2 min-h-[43px] w-full rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-black outline-none focus:border-[#ffdb57] ${bookingEditAttempted && invalidReservationFields(selectedBooking.fullName, selectedBooking.phone, Number(selectedBooking.guests)).phone ? invalidFieldClass : ""}`} />
                </label>
                <label className="block min-w-0 ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Guests</span>
                  <input type="number" min="1" step="1" required value={selectedBooking.guests} onChange={(event) => { const guests = event.target.value === "" ? 0 : Number(event.target.value); setSelectedBooking({ ...selectedBooking, guests }); }} className={`mt-2 min-h-[43px] w-full rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-black outline-none focus:border-[#ffdb57] ${bookingEditAttempted && invalidReservationFields(selectedBooking.fullName, selectedBooking.phone, Number(selectedBooking.guests)).guests ? invalidFieldClass : ""}`} />
                </label>
                <label className="block min-w-0 ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Table</span>
                  <input value={selectedBooking.table} onChange={(event) => setSelectedBooking({ ...selectedBooking, table: event.target.value })} className="mt-2 min-h-[43px] w-full rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-black outline-none focus:border-[#ffdb57]" />
                </label>
                <div className="min-w-0 ">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Status</p>
                  <p className="mt-3 text-[14px] font-black">{getStatusLabel(selectedBooking)}</p>
                </div>
                <button type="button" onClick={() => { const stamp = getConfirmStamp(); setSelectedBooking({ ...selectedBooking, confirmedAt: stamp, confirmedBy: confirmationUserName }); }} className="min-w-0 text-left transition hover:bg-[#fff8dd] ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Confirmed</span>
                  {selectedBooking.confirmedAt ? (
                    <span className="mt-2 flex flex-col gap-1 text-[12px] font-bold sm:text-[13px]">
                      <span><strong>Date:</strong> {confirmationDetails(selectedBooking.confirmedAt)?.date}</span>
                      <span><strong>Time:</strong> {confirmationDetails(selectedBooking.confirmedAt)?.time || "—"}</span>
                      <span><strong>Confirmed by:</strong> {selectedBooking.confirmedBy || "Staff"}</span>
                    </span>
                  ) : (
                    <span className="mt-2 block text-[12px] font-black sm:text-[13px]">Press to add confirmation</span>
                  )}
                </button>
                <div className="min-w-0 ">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Booking time</p>
                  <input type="time" value={selectedBooking.time} onChange={(event) => setSelectedBooking({ ...selectedBooking, time: event.target.value })} className="mt-2 min-h-[43px] w-full rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-black outline-none focus:border-[#ffdb57]" />
                </div>
                <label className="col-span-2 block ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Reservation Type</span>
                  <select value={selectedBooking.eventId ? "Event" : selectedBooking.reservationType || "Regular Booking"} disabled={Boolean(selectedBooking.eventId)} onChange={(event) => setSelectedBooking({ ...selectedBooking, reservationType: event.target.value as ReservationType })} className="mt-2 min-h-[43px] w-full rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-black outline-none focus:border-[#ffdb57]">
                    {selectedBooking.eventId ? <option value="Event">Event</option> : RESERVATION_TYPES.map((option) => <option key={option} value={option}>{option}</option>)}
                  </select>
                </label>
                <label className="col-span-2 block ">
                  <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8f3f38]">Notes</span>
                  <textarea rows={2} value={selectedBooking.notes ?? ""} onChange={(event) => setSelectedBooking({ ...selectedBooking, notes: event.target.value })} className="mt-2 w-full resize-none rounded-[12px] border border-[#ead6ce] bg-white px-3 py-2 text-[13px] font-bold outline-none focus:border-[#ffdb57]" />
                </label>
              </div>
              {bookingSaveError ? <p role="alert" className="px-6 pb-2 text-[12px] font-bold text-[#a33b30]">{bookingSaveError}</p> : null}
              <div className="flex flex-wrap justify-end gap-3 border-t border-[#eadbd6] px-6 py-4">
                <button type="button" onClick={() => { setSelectedBooking(null); setBookingSaveError(null); }} className="rounded-[14px] border border-[#ead6ce] bg-white px-5 py-3 text-[12px] font-black uppercase text-[#5a302b]">Cancel</button>
                <button type="button" onClick={saveBookingChanges} className="rounded-[14px] bg-[#ffdb57] px-5 py-3 text-[12px] font-black uppercase text-[#2b211f] shadow-md">Save Changes</button>
              </div>
            </div>
          </div>
        ) : null}


        {selectedBooking && deleteBookingOpen ? (
          <div className="fixed inset-0 z-[80] grid place-items-center bg-[#2b1714]/65 px-4 backdrop-blur-sm" onClick={() => !deletingBooking && setDeleteBookingOpen(false)}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="delete-reservation-title" aria-describedby="delete-reservation-description" onClick={(event) => event.stopPropagation()} className="w-full max-w-[420px] rounded-[24px] border border-[#ead6ce] bg-[#fff9f4] p-6 text-[#2b211f] shadow-2xl">
              <h3 id="delete-reservation-title" className="text-[20px] font-black">Delete reservation?</h3>
              <p id="delete-reservation-description" className="mt-3 text-[13px] leading-relaxed text-[#6b5651]">Permanently delete the reservation for <strong>{selectedBooking.fullName}</strong>? This cannot be undone.</p>
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" disabled={deletingBooking} onClick={() => setDeleteBookingOpen(false)} className="rounded-[13px] border border-[#ead6ce] bg-white px-4 py-3 text-[12px] font-black">Cancel</button>
                <button type="button" disabled={deletingBooking} onClick={() => void deleteSelectedReservation()} className="rounded-[13px] bg-[#a33b30] px-4 py-3 text-[12px] font-black text-white disabled:opacity-50">{deletingBooking ? "Deleting..." : "Delete Reservation"}</button>
              </div>
            </div>
          </div>
        ) : null}

        {shareFallbackOpen ? (
          <div
            className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4 backdrop-blur-sm"
            onClick={() => setShareFallbackOpen(false)}
          >
            <div
              className="w-full max-w-[420px] rounded-[24px] border border-[#ead6ce] bg-[#fffaf5] p-6 text-[#2b211f] shadow-2xl shadow-black/20"
              onClick={(event) => event.stopPropagation()}
            >
              <h3 className="text-[22px] font-black tracking-[-0.04em]">
                Share reservations
              </h3>
              <p className="mt-2 text-[14px] font-semibold leading-relaxed text-[#7a605a]">
                Share the selected date reservations as a CSV file.
              </p>
              <div className="mt-5 grid gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await shareSelectedDateCsv();
                    setShareFallbackOpen(false);
                  }}
                  className="w-full rounded-[16px] bg-[#ffdb57] px-5 py-3 text-[12px] font-black uppercase tracking-[0.12em] text-[#2b211f]"
                >
                  Share CSV
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <footer className="pb-8 text-center text-[14px] font-medium text-[#7a605a]">
          Need help?{" "}
          <span className="font-black text-[#9a5048]">Contact support</span>
        </footer>
      </div>
    </main>
  );
}
