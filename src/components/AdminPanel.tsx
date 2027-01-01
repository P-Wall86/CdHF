import { useEffect, useMemo, useRef, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  ImagePlus,
  Inbox,
  Loader2,
  LogOut,
  MapPin,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  UserPlus,
  XCircle,
} from "lucide-react";
import type {
  AppointmentStatus,
  BookingType,
  CdhfAppointment,
  ItinerantAppointment,
  LdsAccountStatus,
  Modality,
  Profile,
  ProfileRole,
  TempleTrip,
} from "@/types/database";
import type {
  CdhfAppointmentUpdate,
  CdhfAppointmentsResult,
  CdhfOccupiedSlot,
} from "@/hooks/useCdhfAppointments";
import type {
  ItinerantAppointmentUpdate,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";
import type {
  AuthActionResult,
  CreateManagedUserInput,
} from "@/hooks/useAuth";
import type {
  ScheduleDataResult,
  TempleTripInput,
  TempleTripUpdate,
} from "@/hooks/useScheduleData";
import CreateUserDialog from "@/components/CreateUserDialog";
import AuditHistory from "@/components/AuditHistory";
import SessionSummaryCard from "@/components/SessionSummaryCard";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import { getCdhfTimeCardsForDate } from "@/utils/cdhfSlots";
import {
  cdhfSlotKey,
  currentMonthKey,
  formatDateDMY,
  getBookedCdhfSlotKeys,
  getItinerantSlotsForDate,
  isItinerantTimeValidForDate,
  monthKeyFromDate,
  monthLabel,
} from "@/utils/dates";

interface Props {
  cdhfAppointments: CdhfAppointment[];
  cdhfOccupiedSlots?: CdhfOccupiedSlot[];
  onFetchCdhfOccupiedSlots?: (
    fromDate?: string,
    toDate?: string
  ) => Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>>;
  itinerantAppointments: ItinerantAppointment[];
  activeMonth: string;
  setActiveMonth: (month: string) => void;
  loading?: boolean;
  onUpdateCdhf: (
    id: string,
    patch: CdhfAppointmentUpdate
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment>>;
  onCancelCdhf: (
    id: string,
    reason: string
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment>>;
  onUpdateItinerant: (
    id: string,
    patch: ItinerantAppointmentUpdate
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onCancelItinerant: (
    id: string,
    reason: string
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onLogout: () => Promise<void> | void;
  isAdmin: boolean;
  profile?: Profile | null;
  role?: ProfileRole | null;
  onCreateUser: (input: CreateManagedUserInput) => Promise<AuthActionResult>;
  templeTrips: TempleTrip[];
  onCreateTempleTrip: (
    input: TempleTripInput
  ) => Promise<ScheduleDataResult<TempleTrip>>;
  onUpdateTempleTrip: (
    id: string,
    patch: TempleTripUpdate
  ) => Promise<ScheduleDataResult<TempleTrip>>;
  onDeleteTempleTrip: (id: string) => Promise<ScheduleDataResult<TempleTrip>>;
  onUploadTempleTripFlyer: (
    file: File
  ) => Promise<ScheduleDataResult<string>>;
}

type PanelTab = "cdhf" | "itinerant";
type StatusView = AppointmentStatus | "historial";
type AppointmentKind = "cdhf" | "itinerant";

const MIN_ADMIN_MONTH = "2027-01";
const ALL_MONTHS = "all";

const statusViewWords: Record<AppointmentStatus, string> = {
  pending: "pendientes",
  confirmed: "confirmadas",
  cancelled: "canceladas",
};

/**
 * Normalizes status values defensively so uppercase/lowercase values or legacy
 * synonyms such as "approved" are counted and filtered as confirmed.
 */
function normalizeAppointmentStatus(status: unknown): AppointmentStatus | null {
  const value = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (value === "pending" || value === "pendiente") return "pending";
  if (
    value === "confirmed" ||
    value === "approved" ||
    value === "confirmada" ||
    value === "confirmado"
  ) {
    return "confirmed";
  }
  if (
    value === "cancelled" ||
    value === "canceled" ||
    value === "rejected" ||
    value === "cancelada"
  ) {
    return "cancelled";
  }
  return null;
}

interface CdhfEditForm {
  date: string;
  time: string;
  modality: Modality;
  full_name: string;
  phone: string;
  booking_type: BookingType;
  organization: string;
  lds_account_status: LdsAccountStatus;
  calling: string;
  people_count: string;
}

interface ItinerantEditForm {
  date: string;
  time: string;
  full_name: string;
  calling: string;
  unit: string;
  phone: string;
}

interface TempleTripForm {
  title: string;
  description: string;
  date: string;
  time_range: string;
  is_active: boolean;
  flyer_url: string | null;
}

const emptyTempleTripForm: TempleTripForm = {
  title: "",
  description: "",
  date: "",
  time_range: "",
  is_active: true,
  flyer_url: null,
};

const TEMPLE_FLYER_MAX_BYTES = 5 * 1024 * 1024;
const TEMPLE_FLYER_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

type EditTarget =
  | { kind: "cdhf"; appointment: CdhfAppointment }
  | { kind: "itinerant"; appointment: ItinerantAppointment };

interface CancelTarget {
  kind: AppointmentKind;
  id: string;
  name: string;
}

const statusLabels: Record<AppointmentStatus, string> = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
};

const statusStyles: Record<AppointmentStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  confirmed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  cancelled: "border-rose-200 bg-rose-50 text-rose-700",
};

const modalityLabels: Record<Modality, string> = {
  in_person: "Presencial",
  online: "En línea (videollamada)",
};

const bookingTypeLabels: Record<BookingType, string> = {
  individual: "Cita individual",
  group: "Cita en grupo",
};

const CDHF_GROUP_ORGANIZATIONS: readonly string[] = [
  "Sociedad de Socorro",
  "Mujeres Jóvenes",
  "Hombres Jóvenes",
  "Cuórum de Élderes",
];

const ldsAccountLabels: Record<LdsAccountStatus, string> = {
  yes: "Sí, tengo cuenta",
  no: "No, no tengo cuenta",
  forgot_credentials: "No recuerdo usuario o contraseña",
};

const LEGACY_GROUP_TAG_REGEX = /\[Grupo:\s*([^\]]+)\]/;
const LEGACY_LDS_FORGOT_TAG = "[LDS: no recuerda usuario o contraseña]";

function parseLegacyCalling(rawCalling: string): {
  baseCalling: string;
  organization: string;
  isGroup: boolean;
  hasForgotLdsTag: boolean;
} {
  const raw = (rawCalling ?? "").trim();
  const groupMatch = LEGACY_GROUP_TAG_REGEX.exec(raw);
  const hasForgotLdsTag = raw.includes(LEGACY_LDS_FORGOT_TAG);
  const baseCalling = raw
    .replace(LEGACY_GROUP_TAG_REGEX, "")
    .replace(LEGACY_LDS_FORGOT_TAG, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return {
    baseCalling,
    organization: groupMatch ? groupMatch[1].trim() : "",
    isGroup: Boolean(groupMatch),
    hasForgotLdsTag,
  };
}

function getCdhfBookingType(appointment: CdhfAppointment): BookingType {
  if (
    appointment.booking_type === "group" ||
    appointment.booking_type === "individual"
  ) {
    return appointment.booking_type;
  }
  const legacy = parseLegacyCalling(appointment.calling);
  return legacy.isGroup || appointment.people_count > 1
    ? "group"
    : "individual";
}

function getCdhfOrganization(appointment: CdhfAppointment): string | null {
  const direct = appointment.organization?.trim();
  if (direct) return direct;
  return parseLegacyCalling(appointment.calling).organization || null;
}

function getCdhfLdsStatus(appointment: CdhfAppointment): LdsAccountStatus {
  if (
    appointment.lds_account_status === "yes" ||
    appointment.lds_account_status === "no" ||
    appointment.lds_account_status === "forgot_credentials"
  ) {
    return appointment.lds_account_status;
  }
  if (appointment.has_lds_account) return "yes";
  return parseLegacyCalling(appointment.calling).hasForgotLdsTag
    ? "forgot_credentials"
    : "no";
}

function getCdhfLdsLabel(appointment: CdhfAppointment): string {
  return ldsAccountLabels[getCdhfLdsStatus(appointment)];
}

function getCdhfCalling(appointment: CdhfAppointment): string {
  return parseLegacyCalling(appointment.calling).baseCalling;
}

const emptyCdhfEditForm: CdhfEditForm = {
  date: "",
  time: "",
  modality: "in_person",
  full_name: "",
  phone: "",
  booking_type: "individual",
  organization: "",
  lds_account_status: "no",
  calling: "",
  people_count: "1",
};

const emptyItinerantEditForm: ItinerantEditForm = {
  date: "",
  time: "",
  full_name: "",
  calling: "",
  unit: "",
  phone: "",
};

function formatTime(time: string): string {
  return time.slice(0, 5);
}

/**
 * Excludes the appointment being edited from occupancy checks by its real id
 * and also ignores synthetic "YYYY-MM-DDTHH:MM" availability rows for its
 * current slot (public availability RPCs may not expose appointment ids).
 */
function omitEditedAppointmentSlots<
  T extends { id: string; date: string; time: string },
>(
  slots: T[],
  appointment?: Pick<CdhfAppointment, "id" | "date" | "time"> | null
): T[] {
  if (!appointment) return slots;
  const appointmentTime = formatTime(appointment.time);
  return slots.filter((slot) => {
    if (slot.id === appointment.id) return false;
    const slotTime = formatTime(slot.time);
    const isSyntheticSlot =
      slot.id === `${slot.date}T${slotTime}` ||
      slot.id === `${slot.date}T${slot.time}`;
    return !(
      isSyntheticSlot &&
      slot.date === appointment.date &&
      slotTime === appointmentTime
    );
  });
}

function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SuccessBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-slate-50 py-14 text-sm text-slate-600">
      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
      {label}
    </div>
  );
}

function EmptyBlock({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line-strong bg-slate-50 py-16 text-center">
      <Inbox className="h-10 w-10 text-slate-500" />
      <p className="font-medium text-slate-700">{title}</p>
      <p className="text-sm text-slate-600">{subtitle}</p>
    </div>
  );
}

export default function AdminPanel({
  cdhfAppointments,
  cdhfOccupiedSlots = [],
  onFetchCdhfOccupiedSlots,
  itinerantAppointments,
  activeMonth,
  setActiveMonth,
  loading = false,
  onUpdateCdhf,
  onCancelCdhf,
  onUpdateItinerant,
  onCancelItinerant,
  onLogout,
  isAdmin,
  profile = null,
  role = null,
  onCreateUser,
  templeTrips,
  onCreateTempleTrip,
  onUpdateTempleTrip,
  onDeleteTempleTrip,
  onUploadTempleTripFlyer,
}: Props) {
  const [activeTab, setActiveTab] = useState<PanelTab>("cdhf");
  const [activeView, setActiveView] = useState<StatusView>("pending");
  const [monthFilter, setMonthFilter] = useState<string>(ALL_MONTHS);
  const [query, setQuery] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [cdhfEditForm, setCdhfEditForm] =
    useState<CdhfEditForm>(emptyCdhfEditForm);
  const [itinerantEditForm, setItinerantEditForm] =
    useState<ItinerantEditForm>(emptyItinerantEditForm);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editOccupiedSlots, setEditOccupiedSlots] = useState<
    CdhfOccupiedSlot[]
  >([]);

  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  const [templeTripDialogOpen, setTempleTripDialogOpen] = useState(false);
  const [templeTripEditingId, setTempleTripEditingId] = useState<string | null>(
    null
  );
  const [templeTripForm, setTempleTripForm] =
    useState<TempleTripForm>(emptyTempleTripForm);
  const [templeTripSaving, setTempleTripSaving] = useState(false);
  const [templeTripError, setTempleTripError] = useState<string | null>(null);
  const [templeTripFlyerFile, setTempleTripFlyerFile] = useState<File | null>(
    null
  );
  const [templeTripFlyerPreview, setTempleTripFlyerPreview] = useState<
    string | null
  >(null);
  const [templeTripFlyerInputKey, setTempleTripFlyerInputKey] = useState(0);
  const templeTripFlyerInputRef = useRef<HTMLInputElement>(null);
  const requestsSectionRef = useRef<HTMLDivElement | null>(null);
  const [templeTripDeleteTarget, setTempleTripDeleteTarget] =
    useState<TempleTrip | null>(null);
  const [templeTripDeleting, setTempleTripDeleting] = useState(false);

  const {
    logs: auditLogs,
    loading: auditLoading,
    error: auditError,
    refresh: refreshAuditLogs,
  } = useAuditLogs(isAdmin);

  useEffect(() => {
    if (activeMonth < MIN_ADMIN_MONTH) {
      setActiveMonth(MIN_ADMIN_MONTH);
    }
  }, [activeMonth, setActiveMonth]);

  const months = useMemo(() => {
    const options = new Set<string>();
    const now = new Date();
    const cursor = new Date(2027, 0, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 6, 1);
    while (cursor.getTime() <= end.getTime()) {
      options.add(currentMonthKey(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    if (activeMonth >= MIN_ADMIN_MONTH) options.add(activeMonth);
    [...cdhfAppointments, ...itinerantAppointments].forEach((appointment) => {
      const month = monthKeyFromDate(appointment.date);
      if (month >= MIN_ADMIN_MONTH) options.add(month);
    });
    return Array.from(options)
      .filter((month) => month >= MIN_ADMIN_MONTH)
      .sort();
  }, [activeMonth, cdhfAppointments, itinerantAppointments]);

  const scopedCdhf = useMemo(
    () =>
      monthFilter === ALL_MONTHS
        ? cdhfAppointments
        : cdhfAppointments.filter(
            (appointment) => monthKeyFromDate(appointment.date) === monthFilter
          ),
    [cdhfAppointments, monthFilter]
  );

  const scopedItinerant = useMemo(
    () =>
      monthFilter === ALL_MONTHS
        ? itinerantAppointments
        : itinerantAppointments.filter(
            (appointment) => monthKeyFromDate(appointment.date) === monthFilter
          ),
    [itinerantAppointments, monthFilter]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let cancelled = 0;
    [...scopedCdhf, ...scopedItinerant].forEach((appointment) => {
      const status = normalizeAppointmentStatus(appointment.status);
      if (status === "pending") pending += 1;
      else if (status === "confirmed") confirmed += 1;
      else if (status === "cancelled") cancelled += 1;
    });
    return { pending, confirmed, cancelled };
  }, [scopedCdhf, scopedItinerant]);

  const filteredCdhf = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const statusFilter = activeView === "historial" ? null : activeView;
    return scopedCdhf
      .filter((appointment) => {
        if (statusFilter === null) return true;
        return normalizeAppointmentStatus(appointment.status) === statusFilter;
      })
      .filter((appointment) => {
        if (!normalizedQuery) return true;
        return [
          appointment.full_name,
          getCdhfOrganization(appointment) ?? "",
          appointment.phone,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .slice()
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [scopedCdhf, activeView, query]);

  const filteredItinerant = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const statusFilter = activeView === "historial" ? null : activeView;
    return scopedItinerant
      .filter((appointment) => {
        if (statusFilter === null) return true;
        return normalizeAppointmentStatus(appointment.status) === statusFilter;
      })
      .filter((appointment) => {
        if (!normalizedQuery) return true;
        return [appointment.full_name, appointment.unit, appointment.phone]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .slice()
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [scopedItinerant, activeView, query]);

  const outOfScopeMatches = useMemo(() => {
    if (monthFilter === ALL_MONTHS || activeView === "historial") return 0;
    const statusFilter = activeView;
    const matchesOutsideMonth = (appointment: {
      date: string;
      status: AppointmentStatus;
    }) =>
      normalizeAppointmentStatus(appointment.status) === statusFilter &&
      monthKeyFromDate(appointment.date) !== monthFilter;
    return (
      cdhfAppointments.filter(matchesOutsideMonth).length +
      itinerantAppointments.filter(matchesOutsideMonth).length
    );
  }, [activeView, monthFilter, cdhfAppointments, itinerantAppointments]);

  const handleConfirm = async (kind: AppointmentKind, id: string) => {
    setConfirmingId(id);
    setFeedbackError(null);
    setFeedbackSuccess(null);

    try {
      let error: string | null = null;
      if (kind === "cdhf") {
        const result = await onUpdateCdhf(id, { status: "confirmed" });
        error = result.error;
      } else {
        const result = await onUpdateItinerant(id, { status: "confirmed" });
        error = result.error;
      }

      if (error) {
        setFeedbackError(error);
      } else {
        setFeedbackSuccess(
          kind === "cdhf"
            ? "Cita CdHF confirmada correctamente."
            : "Turno itinerante confirmado correctamente."
        );
      }
    } catch {
      setFeedbackError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setConfirmingId(null);
    }
  };

  const openEditCdhf = (appointment: CdhfAppointment) => {
    const bookingType = getCdhfBookingType(appointment);
    const organization = getCdhfOrganization(appointment);
    setEditTarget({ kind: "cdhf", appointment });
    setCdhfEditForm({
      date: appointment.date,
      time: formatTime(appointment.time),
      modality: appointment.modality,
      full_name: appointment.full_name,
      phone: appointment.phone,
      booking_type: bookingType,
      organization:
        bookingType === "group"
          ? organization ?? CDHF_GROUP_ORGANIZATIONS[0]
          : "",
      lds_account_status: getCdhfLdsStatus(appointment),
      calling: getCdhfCalling(appointment),
      people_count:
        bookingType === "individual"
          ? "1"
          : String(Math.max(2, appointment.people_count)),
    });
    setEditError(null);
  };

  const openEditItinerant = (appointment: ItinerantAppointment) => {
    setEditTarget({ kind: "itinerant", appointment });
    setItinerantEditForm({
      date: appointment.date,
      time: formatTime(appointment.time),
      full_name: appointment.full_name,
      calling: appointment.calling,
      unit: appointment.unit,
      phone: appointment.phone,
    });
    setEditError(null);
  };

  const closeEditDialog = () => {
    if (editLoading) return;
    setEditTarget(null);
    setEditError(null);
    setEditOccupiedSlots([]);
  };

  useEffect(() => {
    if (
      editTarget?.kind !== "cdhf" ||
      !cdhfEditForm.date ||
      !onFetchCdhfOccupiedSlots
    ) {
      setEditOccupiedSlots([]);
      return;
    }
    let cancelled = false;
    const date = cdhfEditForm.date;
    void onFetchCdhfOccupiedSlots(date, date)
      .then((result) => {
        if (cancelled) return;
        setEditOccupiedSlots(result.data ?? []);
      })
      .catch(() => {
        if (!cancelled) setEditOccupiedSlots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [editTarget, cdhfEditForm.date, onFetchCdhfOccupiedSlots]);

  const cdhfEditTimeCards = getCdhfTimeCardsForDate(cdhfEditForm.date);
  const cdhfEditOccupiedKeys = useMemo(() => {
    if (editTarget?.kind !== "cdhf") return new Set<string>();
    return getBookedCdhfSlotKeys(
      omitEditedAppointmentSlots(
        [...cdhfAppointments, ...cdhfOccupiedSlots, ...editOccupiedSlots],
        editTarget.appointment
      ),
      editTarget.appointment.id
    );
  }, [
    cdhfAppointments,
    cdhfOccupiedSlots,
    editOccupiedSlots,
    editTarget,
  ]);
  const hasLegacyCdhfEditTime =
    Boolean(cdhfEditForm.time) &&
    !cdhfEditTimeCards.some((card) => card.value === cdhfEditForm.time);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;

    setEditLoading(true);
    setEditError(null);

    try {
      if (editTarget.kind === "cdhf") {
        const isGroup = cdhfEditForm.booking_type === "group";
        const peopleCount = isGroup ? Number(cdhfEditForm.people_count) : 1;
        if (
          !cdhfEditForm.full_name.trim() ||
          !cdhfEditForm.phone.trim() ||
          !cdhfEditForm.date ||
          !cdhfEditForm.time
        ) {
          setEditError("Complete todos los campos obligatorios de la cita.");
          return;
        }
        if (isGroup && !cdhfEditForm.organization.trim()) {
          setEditError("Seleccione la organización de la cita en grupo.");
          return;
        }
        if (
          !Number.isInteger(peopleCount) ||
          peopleCount < 1 ||
          (isGroup && peopleCount < 2)
        ) {
          setEditError("Ingrese una cantidad válida de personas.");
          return;
        }

        const original = editTarget.appointment;
        const isSameOriginalSlot =
          cdhfEditForm.date === original.date &&
          cdhfEditForm.time === formatTime(original.time);
        const isValidSeasonalTime = cdhfEditTimeCards.some(
          (card) => card.value === cdhfEditForm.time
        );
        if (!isValidSeasonalTime && !isSameOriginalSlot) {
          setEditError(
            "Seleccione un horario válido según la temporada de la fecha elegida."
          );
          return;
        }
        const occupiedByOther = cdhfEditOccupiedKeys.has(
          cdhfSlotKey(cdhfEditForm.date, cdhfEditForm.time)
        );
        if (occupiedByOther) {
          setEditError(
            "Ese horario ya está ocupado por otra cita. Seleccione uno disponible."
          );
          return;
        }

        const result = await onUpdateCdhf(editTarget.appointment.id, {
          date: cdhfEditForm.date,
          time: cdhfEditForm.time,
          modality: cdhfEditForm.modality,
          full_name: cdhfEditForm.full_name.trim(),
          phone: cdhfEditForm.phone.trim(),
          has_lds_account: cdhfEditForm.lds_account_status === "yes",
          lds_account_status: cdhfEditForm.lds_account_status,
          calling: cdhfEditForm.calling.trim(),
          people_count: peopleCount,
          booking_type: cdhfEditForm.booking_type,
          organization: isGroup
            ? cdhfEditForm.organization.trim() || null
            : null,
        });

        if (result.error) {
          setEditError(result.error);
          return;
        }
        setFeedbackSuccess("Cita CdHF actualizada correctamente.");
        setEditTarget(null);
        setEditOccupiedSlots([]);
      } else {
        if (
          !itinerantEditForm.full_name.trim() ||
          !itinerantEditForm.calling.trim() ||
          !itinerantEditForm.unit.trim() ||
          !itinerantEditForm.phone.trim() ||
          !itinerantEditForm.date
        ) {
          setEditError(
            "Complete todos los campos obligatorios del turno itinerante."
          );
          return;
        }
        if (!itinerantEditForm.time) {
          setEditError(
            "Seleccione uno de los horarios de temporada disponibles para el turno itinerante."
          );
          return;
        }

        const result = await onUpdateItinerant(editTarget.appointment.id, {
          date: itinerantEditForm.date,
          time: itinerantEditForm.time,
          full_name: itinerantEditForm.full_name.trim(),
          calling: itinerantEditForm.calling.trim(),
          unit: itinerantEditForm.unit.trim(),
          phone: itinerantEditForm.phone.trim(),
        });

        if (result.error) {
          setEditError(result.error);
          return;
        }
        setFeedbackSuccess("Turno itinerante actualizado correctamente.");
        setEditTarget(null);
      }
    } catch {
      setEditError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setEditLoading(false);
    }
  };

  const openCancelDialog = (kind: AppointmentKind, appointment: {
    id: string;
    full_name: string;
  }) => {
    setCancelTarget({
      kind,
      id: appointment.id,
      name: appointment.full_name,
    });
    setCancelReason("");
    setCancelError(null);
  };

  const closeCancelDialog = () => {
    if (cancelLoading) return;
    setCancelTarget(null);
    setCancelReason("");
    setCancelError(null);
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;

    const reason = cancelReason.trim();
    if (!reason) {
      setCancelError("Debe indicar el motivo de cancelación.");
      return;
    }

    setCancelLoading(true);
    setCancelError(null);

    try {
      const error =
        cancelTarget.kind === "cdhf"
          ? (await onCancelCdhf(cancelTarget.id, reason)).error
          : (await onCancelItinerant(cancelTarget.id, reason)).error;

      if (error) {
        setCancelError(error);
        return;
      }

      setFeedbackSuccess(
        cancelTarget.kind === "cdhf"
          ? "Cita CdHF cancelada correctamente."
          : "Turno itinerante cancelado correctamente."
      );
      setCancelTarget(null);
      setCancelReason("");
    } catch {
      setCancelError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setCancelLoading(false);
    }
  };

  const handleLogout = async () => {
    setLogoutLoading(true);
    setFeedbackError(null);
    try {
      await onLogout();
    } catch {
      setFeedbackError("No se pudo cerrar sesión.");
    } finally {
      setLogoutLoading(false);
    }
  };

  useEffect(() => {
    if (!templeTripFlyerPreview?.startsWith("blob:")) return;
    const previewUrl = templeTripFlyerPreview;
    return () => URL.revokeObjectURL(previewUrl);
  }, [templeTripFlyerPreview]);

  const resetTempleTripDialog = () => {
    setTempleTripDialogOpen(false);
    setTempleTripEditingId(null);
    setTempleTripForm(emptyTempleTripForm);
    setTempleTripFlyerFile(null);
    setTempleTripFlyerPreview(null);
    setTempleTripError(null);
    setTempleTripFlyerInputKey((prev) => prev + 1);
  };

  const openCreateTempleTrip = () => {
    setTempleTripEditingId(null);
    setTempleTripForm(emptyTempleTripForm);
    setTempleTripFlyerFile(null);
    setTempleTripFlyerPreview(null);
    setTempleTripError(null);
    setTempleTripFlyerInputKey((prev) => prev + 1);
    setTempleTripDialogOpen(true);
  };

  const openEditTempleTrip = (trip: TempleTrip) => {
    setTempleTripEditingId(trip.id);
    setTempleTripForm({
      title: trip.title,
      description: trip.description ?? "",
      date: trip.date,
      time_range: trip.time_range ?? "",
      is_active: trip.is_active !== false,
      flyer_url: trip.flyer_url ?? null,
    });
    setTempleTripFlyerFile(null);
    setTempleTripFlyerPreview(trip.flyer_url ?? null);
    setTempleTripError(null);
    setTempleTripFlyerInputKey((prev) => prev + 1);
    setTempleTripDialogOpen(true);
  };

  const closeTempleTripDialog = () => {
    if (templeTripSaving) return;
    resetTempleTripDialog();
  };

  const handleTempleTripFlyerChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!TEMPLE_FLYER_TYPES.includes(file.type as (typeof TEMPLE_FLYER_TYPES)[number])) {
      setTempleTripError(
        "Formato no válido. Seleccione una imagen JPG, PNG o WebP."
      );
      event.target.value = "";
      return;
    }
    if (file.size > TEMPLE_FLYER_MAX_BYTES) {
      setTempleTripError("El flyer no puede superar los 5 MB.");
      event.target.value = "";
      return;
    }

    setTempleTripError(null);
    setTempleTripFlyerFile(file);
    setTempleTripFlyerPreview(URL.createObjectURL(file));
  };

  const handleRemoveTempleTripFlyer = () => {
    setTempleTripFlyerFile(null);
    setTempleTripFlyerPreview(null);
    setTempleTripForm((prev) => ({ ...prev, flyer_url: null }));
    setTempleTripError(null);
    setTempleTripFlyerInputKey((prev) => prev + 1);
  };

  const handleTempleTripSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templeTripForm.title.trim()) {
      setTempleTripError("Ingrese un título para el viaje.");
      return;
    }
    if (!templeTripForm.date) {
      setTempleTripError("Seleccione la fecha del viaje.");
      return;
    }

    setTempleTripSaving(true);
    setTempleTripError(null);

    try {
      let flyerUrl = templeTripForm.flyer_url ?? null;
      if (templeTripFlyerFile) {
        const uploadResult = await onUploadTempleTripFlyer(
          templeTripFlyerFile
        );
        if (uploadResult.error || !uploadResult.data) {
          setTempleTripError(
            uploadResult.error ?? "No se pudo subir el flyer."
          );
          return;
        }
        flyerUrl = uploadResult.data;
      }

      const payload: TempleTripInput = {
        title: templeTripForm.title.trim(),
        description: templeTripForm.description.trim() || null,
        date: templeTripForm.date,
        time_range: templeTripForm.time_range.trim() || null,
        flyer_url: flyerUrl,
        is_active: templeTripForm.is_active,
      };

      const result = templeTripEditingId
        ? await onUpdateTempleTrip(templeTripEditingId, payload)
        : await onCreateTempleTrip(payload);

      if (result.error || !result.data) {
        setTempleTripError(
          result.error ?? "No se pudo guardar el viaje al templo."
        );
        return;
      }

      setFeedbackSuccess(
        templeTripEditingId
          ? "Viaje al templo actualizado correctamente."
          : "Viaje al templo creado correctamente."
      );
      resetTempleTripDialog();
    } catch {
      setTempleTripError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setTempleTripSaving(false);
    }
  };

  const handleDeleteTempleTrip = async () => {
    if (!templeTripDeleteTarget) return;
    setTempleTripDeleting(true);
    try {
      const result = await onDeleteTempleTrip(templeTripDeleteTarget.id);
      if (result.error) {
        setFeedbackError(
          result.error ?? "No se pudo eliminar el viaje al templo."
        );
      } else {
        setFeedbackSuccess("Viaje al templo eliminado correctamente.");
      }
      setTempleTripDeleteTarget(null);
    } catch {
      setFeedbackError("Ocurrió un error inesperado. Intente nuevamente.");
      setTempleTripDeleteTarget(null);
    } finally {
      setTempleTripDeleting(false);
    }
  };

  const itinerantEditSlots = getItinerantSlotsForDate(itinerantEditForm.date);
  // Preserve legacy times stored on existing appointments unless the admin
  // explicitly changes them or moves the date to another season.
  const hasLegacyItinerantEditTime =
    Boolean(itinerantEditForm.time) &&
    !itinerantEditSlots.some(
      (slot) => slot.value === itinerantEditForm.time
    );

  const renderCdhfRow = (appointment: CdhfAppointment) => {
    const isConfirming = confirmingId === appointment.id;
    const status =
      normalizeAppointmentStatus(appointment.status) ?? appointment.status;
    const isCancelled = status === "cancelled";
    const bookingType = getCdhfBookingType(appointment);
    const organization = getCdhfOrganization(appointment);

    return (
      <div
        key={appointment.id}
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 transition hover:border-emerald-300 hover:bg-emerald-50/40 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-emerald-300 bg-emerald-50 text-emerald-800"
            >
              {modalityLabels[appointment.modality]}
            </Badge>
            <Badge variant="outline" className={statusStyles[status]}>
              {statusLabels[status]}
            </Badge>
            {bookingType === "group" ? (
              <Badge
                variant="outline"
                className="border-teal-300 bg-teal-50 text-teal-800"
              >
                {organization
                  ? `${bookingTypeLabels.group} · ${organization}`
                  : bookingTypeLabels.group}
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-slate-200 bg-slate-50 text-slate-600"
              >
                {bookingTypeLabels.individual}
              </Badge>
            )}
            <Badge
              variant="outline"
              className="border-slate-300 bg-white font-mono text-slate-600"
            >
              {appointment.management_code}
            </Badge>
          </div>
          <p className="font-semibold text-slate-800">
            {appointment.full_name}
            <span className="ml-2 text-sm font-normal text-slate-500">
              · {getCdhfCalling(appointment) || "—"}
            </span>
          </p>
          <p className="text-sm text-slate-600">
            Tel: {appointment.phone} · {appointment.people_count} persona(s) ·
            Cuenta LDS: {getCdhfLdsLabel(appointment)}
          </p>
          <p className="text-sm font-medium tabular-nums text-emerald-800">
            {formatDateDMY(appointment.date)} · {formatTime(appointment.time)} hs
          </p>
          {isCancelled && appointment.cancellation_reason && (
            <p className="text-xs italic text-rose-700">
              Motivo de cancelación: {appointment.cancellation_reason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="gap-1.5"
            disabled={status !== "pending" || confirmingId !== null}
            onClick={() => void handleConfirm("cdhf", appointment.id)}
          >
            {isConfirming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Confirmar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
            disabled={isCancelled || editLoading}
            onClick={() => openEditCdhf(appointment)}
          >
            <Edit3 className="h-4 w-4" />
            Editar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
            disabled={isCancelled}
            onClick={() => openCancelDialog("cdhf", appointment)}
          >
            <XCircle className="h-4 w-4" />
            Cancelar
          </Button>
        </div>
      </div>
    );
  };

  const renderItinerantRow = (appointment: ItinerantAppointment) => {
    const isConfirming = confirmingId === appointment.id;
    const status =
      normalizeAppointmentStatus(appointment.status) ?? appointment.status;
    const isCancelled = status === "cancelled";

    return (
      <div
        key={appointment.id}
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 transition hover:border-emerald-300 hover:bg-emerald-50/40 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={statusStyles[status]}>
              {statusLabels[status]}
            </Badge>
          </div>
          <p className="font-semibold text-slate-800">
            {appointment.full_name}
            <span className="ml-2 text-sm font-normal text-slate-500">
              · {appointment.calling}
            </span>
          </p>
          <p className="text-sm text-slate-600">{appointment.unit}</p>
          <p className="text-sm font-medium tabular-nums text-emerald-800">
            {formatDateDMY(appointment.date)} · {formatTime(appointment.time)} hs
          </p>
          {isCancelled && appointment.cancellation_reason && (
            <p className="text-xs italic text-rose-700">
              Motivo de cancelación: {appointment.cancellation_reason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="gap-1.5"
            disabled={status !== "pending" || confirmingId !== null}
            onClick={() => void handleConfirm("itinerant", appointment.id)}
          >
            {isConfirming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Confirmar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
            disabled={isCancelled || editLoading}
            onClick={() => openEditItinerant(appointment)}
          >
            <Edit3 className="h-4 w-4" />
            Editar
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
            disabled={isCancelled}
            onClick={() => openCancelDialog("itinerant", appointment)}
          >
            <XCircle className="h-4 w-4" />
            Cancelar
          </Button>
        </div>
      </div>
    );
  };

  const isHistoryView = activeView === "historial";
  const activeStatusWord = isHistoryView ? "" : statusViewWords[activeView];
  const activeStatusLabel = isHistoryView ? "" : statusLabels[activeView];
  const monthFilterLabel =
    monthFilter === ALL_MONTHS ? "todos los meses" : monthLabel(monthFilter);
  const emptyScopeSuffix =
    monthFilter === ALL_MONTHS ? "" : ` para ${monthLabel(monthFilter)}`;

  const scrollToRequestsSection = () => {
    requestAnimationFrame(() => {
      const section = requestsSectionRef.current;
      if (!section) return;
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      section.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-3">
        <SessionSummaryCard
          profile={profile}
          role={role}
          isAdmin={isAdmin}
          className="mx-auto w-full max-w-3xl"
        />
        <div className="mx-auto flex w-full flex-col items-center gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="w-full max-w-[16rem] gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50 sm:w-auto"
              onClick={() => setCreateUserOpen(true)}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              Crear usuario
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="w-full max-w-[16rem] gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50 sm:w-auto"
            disabled={logoutLoading}
            onClick={() => void handleLogout()}
          >
            {logoutLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogOut className="h-4 w-4" />
            )}
            Cerrar sesión
          </Button>
        </div>
      </div>

      <ErrorBanner message={feedbackError} />
      <SuccessBanner message={feedbackSuccess} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {(
          [
            {
              key: "pending",
              label: "Pendientes",
              value: String(counts.pending),
              color: "text-amber-700",
              activeClass: "border-amber-400 bg-amber-50 ring-amber-200",
              activeText: "text-amber-800",
              iconBg: "bg-amber-100",
              Icon: CalendarClock,
            },
            {
              key: "confirmed",
              label: "Confirmadas",
              value: String(counts.confirmed),
              color: "text-emerald-700",
              activeClass: "border-emerald-400 bg-emerald-50 ring-emerald-200",
              activeText: "text-emerald-800",
              iconBg: "bg-emerald-100",
              Icon: CheckCircle2,
            },
            {
              key: "cancelled",
              label: "Canceladas",
              value: String(counts.cancelled),
              color: "text-rose-700",
              activeClass: "border-rose-400 bg-rose-50 ring-rose-200",
              activeText: "text-rose-800",
              iconBg: "bg-rose-100",
              Icon: XCircle,
            },
            {
              key: "historial",
              label: "Ver historial",
              value: "",
              color: "text-sky-700",
              activeClass: "border-sky-400 bg-sky-50 ring-sky-200",
              activeText: "text-sky-800",
              iconBg: "bg-sky-100",
              Icon: History,
            },
          ] as const
        ).map((card) => {
          const isActive = activeView === card.key;
          const Icon = card.Icon;
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                setActiveView(card.key);
                if (card.key === "historial") void refreshAuditLogs();
                scrollToRequestsSection();
              }}
              className={`rounded-2xl border p-4 text-left shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 sm:p-5 ${
                isActive
                  ? `${card.activeClass} ring-2 shadow-md`
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <div className="flex h-full items-center justify-between gap-2">
                {card.key === "historial" ? (
                  <p
                    className={`whitespace-nowrap text-sm font-medium ${
                      isActive ? card.activeText : "text-slate-600"
                    }`}
                  >
                    Ver historial
                  </p>
                ) : (
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs font-semibold uppercase tracking-wide ${
                        isActive ? card.activeText : "text-slate-500"
                      }`}
                    >
                      {card.label}
                    </p>
                    <p
                      className={`text-2xl font-bold tabular-nums sm:text-3xl ${card.color}`}
                    >
                      {card.value}
                    </p>
                  </div>
                )}
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 ${
                    isActive ? card.iconBg : "bg-slate-100"
                  }`}
                >
                  <Icon className={`h-5 w-5 ${card.color}`} />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div ref={requestsSectionRef} className="scroll-mt-6">
      {isHistoryView ? (
        isAdmin ? (
          <AuditHistory
            logs={auditLogs}
            loading={auditLoading}
            error={auditError}
            onRefresh={refreshAuditLogs}
          />
        ) : null
      ) : (
        <Card className="rounded-2xl border-line bg-white shadow-md">
          <CardHeader className="border-b border-line">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <ClipboardList className="h-5 w-5 text-emerald-700" />
                  {activeView === "pending"
                    ? "Solicitudes pendientes"
                    : activeView === "confirmed"
                      ? "Solicitudes confirmadas"
                      : "Solicitudes canceladas"}
                </CardTitle>
                <CardDescription>
                  Gestione las citas CdHF y los itinerantes de{" "}
                  {monthFilterLabel}.
                </CardDescription>
              </div>
              <div className="space-y-1 lg:min-w-52">
                <Label
                  htmlFor="active-month"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Mes
                </Label>
                <Select
                  value={monthFilter}
                  onValueChange={(value) => {
                    setMonthFilter(value);
                    if (value !== ALL_MONTHS) setActiveMonth(value);
                  }}
                >
                  <SelectTrigger id="active-month">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_MONTHS}>Todos los meses</SelectItem>
                    {months.map((month) => (
                      <SelectItem key={month} value={month}>
                        {monthLabel(month)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="mt-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <Input
                  placeholder="Buscar por nombre, organización o teléfono..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {monthFilter !== ALL_MONTHS && outOfScopeMatches > 0 && (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Hay {outOfScopeMatches} solicitud
                  {outOfScopeMatches === 1 ? "" : "es"} en estado{" "}
                  {activeStatusLabel.toLowerCase()} fuera de{" "}
                  {monthLabel(monthFilter)}.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                  onClick={() => setMonthFilter(ALL_MONTHS)}
                >
                  Ver todos los meses
                </Button>
              </div>
            )}
          </CardHeader>

          <CardContent className="pt-6">
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as PanelTab)}
            >
              <TabsList className="mb-4 flex h-auto w-full flex-col items-stretch gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto sm:flex-row sm:items-center">
                <TabsTrigger
                  value="cdhf"
                  className="h-11 w-full justify-start gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:w-auto sm:justify-center sm:px-4"
                >
                  <CalendarDays className="h-4 w-4 shrink-0" />
                  Citas CdHF
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                    {filteredCdhf.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="itinerant"
                  className="h-11 w-full justify-start gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:w-auto sm:justify-center sm:px-4"
                >
                  <CalendarClock className="h-4 w-4 shrink-0" />
                  Itinerantes
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                    {filteredItinerant.length}
                  </span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="cdhf" className="mt-0 space-y-4">
                {loading ? (
                  <LoadingBlock label="Cargando citas CdHF..." />
                ) : filteredCdhf.length === 0 ? (
                  <EmptyBlock
                    title={`No hay citas CdHF ${activeStatusWord}${emptyScopeSuffix}`}
                    subtitle="Pruebe con otra tarjeta de estado o cambie el filtro de mes."
                  />
                ) : (
                  filteredCdhf.map(renderCdhfRow)
                )}
              </TabsContent>

              <TabsContent value="itinerant" className="mt-0 space-y-4">
                {loading ? (
                  <LoadingBlock label="Cargando itinerantes..." />
                ) : filteredItinerant.length === 0 ? (
                  <EmptyBlock
                    title={`No hay itinerantes ${activeStatusWord}${emptyScopeSuffix}`}
                    subtitle="Pruebe con otra tarjeta de estado o cambie el filtro de mes."
                  />
                ) : (
                  filteredItinerant.map(renderItinerantRow)
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}
      </div>

      {isAdmin && (
        <Card className="rounded-2xl border-line bg-white shadow-md">
          <CardHeader className="border-b border-line">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <MapPin className="h-5 w-5 text-emerald-700" />
                  Viajes al templo
                </CardTitle>
              </div>
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                onClick={openCreateTempleTrip}
              >
                <Plus className="h-4 w-4" />
                Nuevo viaje
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 pt-6">
            {templeTrips.length === 0 ? (
              <EmptyBlock
                title="No hay viajes al templo cargados"
                subtitle="Cree el primer viaje para mostrar su información y flyer."
              />
            ) : (
              templeTrips.map((trip) => {
                const flyerUrl = trip.flyer_url?.trim() || null;
                return (
                  <div
                    key={trip.id}
                    className="flex flex-col gap-4 rounded-2xl border border-line bg-slate-50/60 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {flyerUrl ? (
                        <img
                          src={flyerUrl}
                          alt={`Flyer de ${trip.title}`}
                          loading="lazy"
                          className="h-20 w-16 shrink-0 rounded-lg border border-line bg-white object-contain"
                        />
                      ) : (
                        <div className="flex h-20 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-line-strong bg-white text-slate-500">
                          <ImagePlus className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-800">
                            {trip.title}
                          </p>
                          <Badge
                            variant="outline"
                            className={
                              trip.is_active
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-600"
                            }
                          >
                            {trip.is_active ? "Activo" : "Inactivo"}
                          </Badge>
                          {flyerUrl && (
                            <Badge
                              variant="outline"
                              className="border-teal-200 bg-teal-50 text-teal-800"
                            >
                              Con flyer
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm font-medium tabular-nums text-emerald-800">
                          {formatDateDMY(trip.date)}
                          {trip.time_range ? ` · ${trip.time_range}` : ""}
                        </p>
                        {trip.description && (
                          <p className="line-clamp-2 text-sm text-slate-600">
                            {trip.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
                        onClick={() => openEditTempleTrip(trip)}
                      >
                        <Edit3 className="h-4 w-4" />
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
                        onClick={() => setTempleTripDeleteTarget(trip)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={!!editTarget}
        onOpenChange={(open) => {
          if (!open) closeEditDialog();
        }}
      >
        <DialogContent className="max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-emerald-900">
              <Edit3 className="h-5 w-5 text-emerald-700" />
              {editTarget?.kind === "itinerant"
                ? "Editar turno itinerante"
                : "Editar cita CdHF"}
            </DialogTitle>
            <DialogDescription>
              {editTarget?.appointment.full_name}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editTarget?.kind === "cdhf" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-name">Nombre completo</Label>
                  <Input
                    id="edit-cdhf-name"
                    value={cdhfEditForm.full_name}
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        full_name: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-phone">Teléfono</Label>
                  <Input
                    id="edit-cdhf-phone"
                    value={cdhfEditForm.phone}
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-date">Día</Label>
                  <Input
                    id="edit-cdhf-date"
                    type="date"
                    value={cdhfEditForm.date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setCdhfEditForm((prev) => {
                        const nextCards = getCdhfTimeCardsForDate(nextDate);
                        const canKeepTime =
                          Boolean(prev.time) &&
                          nextCards.some((card) => card.value === prev.time) &&
                          !cdhfEditOccupiedKeys.has(
                            cdhfSlotKey(nextDate, prev.time)
                          );
                        return {
                          ...prev,
                          date: nextDate,
                          time: canKeepTime ? prev.time : "",
                        };
                      });
                    }}
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Horario (según temporada CdHF)</Label>
                  {!cdhfEditForm.date ? (
                    <p className="rounded-xl border border-dashed border-line-strong bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                      Seleccione primero un día para ver los horarios
                      disponibles.
                    </p>
                  ) : cdhfEditTimeCards.length === 0 &&
                    !hasLegacyCdhfEditTime ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                      La fecha elegida no tiene horarios CdHF (solo miércoles,
                      jueves y viernes según la temporada).
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {cdhfEditTimeCards.map((card) => {
                        const isOccupiedByOther = cdhfEditOccupiedKeys.has(
                          cdhfSlotKey(cdhfEditForm.date, card.value)
                        );
                        const isSelected = cdhfEditForm.time === card.value;
                        const isOwnCurrentSlot =
                          editTarget?.kind === "cdhf" &&
                          cdhfEditForm.date === editTarget.appointment.date &&
                          card.value === formatTime(editTarget.appointment.time);
                        return (
                          <button
                            key={card.value}
                            type="button"
                            disabled={editLoading || isOccupiedByOther}
                            aria-pressed={isSelected}
                            onClick={() =>
                              setCdhfEditForm((prev) => ({
                                ...prev,
                                time: card.value,
                              }))
                            }
                            className={`flex min-h-[64px] flex-col items-center rounded-xl border px-3 py-2.5 tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 ${
                              isOccupiedByOther
                                ? "cursor-not-allowed border-line bg-unavailable text-unavailable-foreground"
                                : isSelected
                                  ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                                  : "border-emerald-300 bg-white text-emerald-900 hover:border-emerald-500 hover:bg-emerald-50"
                            }`}
                          >
                            <span className="text-sm font-semibold">
                              {card.title
                                ? `${card.title} · ${card.label}`
                                : card.label}
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                isOccupiedByOther
                                  ? "text-rose-700"
                                  : isSelected
                                    ? "text-emerald-100"
                                    : "text-emerald-700"
                              }`}
                            >
                              {isOccupiedByOther
                                ? "No disponible"
                                : isSelected
                                  ? "Seleccionado"
                                  : isOwnCurrentSlot
                                    ? "Horario actual"
                                    : "Disponible"}
                            </span>
                          </button>
                        );
                      })}
                      {hasLegacyCdhfEditTime && (
                        <button
                          type="button"
                          disabled={
                            editLoading ||
                            cdhfEditOccupiedKeys.has(
                              cdhfSlotKey(
                                cdhfEditForm.date,
                                cdhfEditForm.time
                              )
                            )
                          }
                          aria-pressed
                          onClick={() => undefined}
                          className="flex min-h-[64px] flex-col items-center rounded-xl border border-emerald-700 bg-emerald-700 px-3 py-2.5 tabular-nums text-white shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:border-line disabled:bg-unavailable disabled:text-unavailable-foreground"
                        >
                          <span className="text-sm font-semibold">
                            {cdhfEditForm.time}
                          </span>
                          <span className="text-xs font-medium text-emerald-100">
                            Horario actual
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                  <p className="text-sm text-slate-600">
                    Los horarios ocupados por otras citas no se pueden
                    seleccionar. Su cita conserva su horario actual sin
                    bloquearse a sí misma.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-modality">Modalidad</Label>
                  <Select
                    value={cdhfEditForm.modality}
                    onValueChange={(value) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        modality: value as Modality,
                      }))
                    }
                    disabled={editLoading}
                  >
                    <SelectTrigger id="edit-cdhf-modality">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in_person">
                        {modalityLabels.in_person}
                      </SelectItem>
                      <SelectItem value="online">
                        {modalityLabels.online}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-booking-type">Tipo de cita</Label>
                  <Select
                    value={cdhfEditForm.booking_type}
                    onValueChange={(value) => {
                      const nextType = value as BookingType;
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        booking_type: nextType,
                        organization:
                          nextType === "group"
                            ? prev.organization || CDHF_GROUP_ORGANIZATIONS[0]
                            : "",
                        people_count:
                          nextType === "individual"
                            ? "1"
                            : String(Math.max(2, Number(prev.people_count) || 2)),
                      }));
                    }}
                    disabled={editLoading}
                  >
                    <SelectTrigger id="edit-cdhf-booking-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="individual">
                        {bookingTypeLabels.individual}
                      </SelectItem>
                      <SelectItem value="group">
                        {bookingTypeLabels.group}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {cdhfEditForm.booking_type === "group" && (
                  <div className="space-y-2">
                    <Label htmlFor="edit-cdhf-organization">Organización</Label>
                    <Select
                      value={
                        cdhfEditForm.organization ||
                        CDHF_GROUP_ORGANIZATIONS[0]
                      }
                      onValueChange={(value) =>
                        setCdhfEditForm((prev) => ({
                          ...prev,
                          organization: value,
                        }))
                      }
                      disabled={editLoading}
                    >
                      <SelectTrigger id="edit-cdhf-organization">
                        <SelectValue placeholder="Seleccione una organización" />
                      </SelectTrigger>
                      <SelectContent>
                        {CDHF_GROUP_ORGANIZATIONS.map((org) => (
                          <SelectItem key={org} value={org}>
                            {org}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-calling">
                    Llamamiento
                    {cdhfEditForm.booking_type === "group" ? " (opcional)" : ""}
                  </Label>
                  <Input
                    id="edit-cdhf-calling"
                    value={cdhfEditForm.calling}
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        calling: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-people">Cantidad de personas</Label>
                  <Input
                    id="edit-cdhf-people"
                    type="number"
                    min={cdhfEditForm.booking_type === "group" ? 2 : 1}
                    step={1}
                    value={
                      cdhfEditForm.booking_type === "group"
                        ? cdhfEditForm.people_count
                        : "1"
                    }
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        people_count: e.target.value,
                      }))
                    }
                    disabled={
                      editLoading || cdhfEditForm.booking_type !== "group"
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-lds">Cuenta LDS</Label>
                  <Select
                    value={cdhfEditForm.lds_account_status}
                    onValueChange={(value) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        lds_account_status: value as LdsAccountStatus,
                      }))
                    }
                    disabled={editLoading}
                  >
                    <SelectTrigger id="edit-cdhf-lds">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ldsAccountLabels) as LdsAccountStatus[]).map(
                        (status) => (
                          <SelectItem key={status} value={status}>
                            {ldsAccountLabels[status]}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : editTarget?.kind === "itinerant" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-name">Nombre completo</Label>
                  <Input
                    id="edit-itinerant-name"
                    value={itinerantEditForm.full_name}
                    onChange={(e) =>
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        full_name: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-calling">Llamamiento</Label>
                  <Input
                    id="edit-itinerant-calling"
                    value={itinerantEditForm.calling}
                    onChange={(e) =>
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        calling: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-unit">Barrio / Rama</Label>
                  <Input
                    id="edit-itinerant-unit"
                    value={itinerantEditForm.unit}
                    onChange={(e) =>
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        unit: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-phone">Teléfono</Label>
                  <Input
                    id="edit-itinerant-phone"
                    value={itinerantEditForm.phone}
                    onChange={(e) =>
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        phone: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-date">Día</Label>
                  <Input
                    id="edit-itinerant-date"
                    type="date"
                    value={itinerantEditForm.date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        date: nextDate,
                        time:
                          prev.time &&
                          !isItinerantTimeValidForDate(nextDate, prev.time)
                            ? ""
                            : prev.time,
                      }));
                    }}
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-itinerant-time">
                    Hora (según temporada itinerante)
                  </Label>
                  <Select
                    value={itinerantEditForm.time}
                    onValueChange={(value) =>
                      setItinerantEditForm((prev) => ({
                        ...prev,
                        time: value,
                      }))
                    }
                    disabled={editLoading}
                  >
                    <SelectTrigger id="edit-itinerant-time">
                      <SelectValue placeholder="Seleccione un horario" />
                    </SelectTrigger>
                    <SelectContent>
                      {itinerantEditSlots.map((slot) => (
                        <SelectItem key={slot.value} value={slot.value}>
                          {slot.label}
                        </SelectItem>
                      ))}
                      {hasLegacyItinerantEditTime && (
                        <SelectItem value={itinerantEditForm.time}>
                          {itinerantEditForm.time} (horario actual del registro)
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-slate-600">
                    Opciones estacionales itinerantes (verano 17:00 - 19:00,
                    invierno 16:00 - 18:00). Los registros existentes conservan
                    su horario salvo que lo cambie explícitamente.
                  </p>
                </div>
              </div>
            ) : null}

            <ErrorBanner message={editError} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeEditDialog}
                disabled={editLoading}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="gap-2"
                disabled={editLoading}
              >
                {editLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Guardar cambios
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open) closeCancelDialog();
        }}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-rose-900">
              <XCircle className="h-5 w-5 text-rose-700" />
              {cancelTarget?.kind === "itinerant"
                ? "Cancelar turno itinerante"
                : "Cancelar cita CdHF"}
            </DialogTitle>
            <DialogDescription>
              {cancelTarget?.name}. La cita se conservará con estado cancelada
              y el motivo indicado.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCancelSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="admin-cancel-reason">Motivo de cancelación</Label>
              <Textarea
                id="admin-cancel-reason"
                placeholder="Ej. El solicitante no podrá asistir"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                rows={3}
                disabled={cancelLoading}
              />
            </div>

            <ErrorBanner message={cancelError} />

            <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full border-slate-300 bg-white text-slate-700 hover:bg-slate-100 sm:h-10 sm:w-auto"
                onClick={closeCancelDialog}
                disabled={cancelLoading}
              >
                Volver
              </Button>
              <Button
                type="submit"
                variant="destructive"
                className="h-11 w-full gap-2 sm:h-10 sm:w-auto"
                disabled={cancelLoading}
              >
                {cancelLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                Confirmar cancelación
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={templeTripDialogOpen}
        onOpenChange={(open) => {
          if (!open) closeTempleTripDialog();
        }}
      >
        <DialogContent className="max-w-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-emerald-900">
              <MapPin className="h-5 w-5 text-emerald-700" />
              {templeTripEditingId
                ? "Editar viaje al templo"
                : "Nuevo viaje al templo"}
            </DialogTitle>
            <DialogDescription>
              Complete con los datos correspondientes.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleTempleTripSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="temple-trip-title">Título</Label>
              <Input
                id="temple-trip-title"
                placeholder="Ej. Viaje Barrio Lavalle"
                value={templeTripForm.title}
                onChange={(e) =>
                  setTempleTripForm((prev) => ({
                    ...prev,
                    title: e.target.value,
                  }))
                }
                disabled={templeTripSaving}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="temple-trip-date">Fecha</Label>
                <Input
                  id="temple-trip-date"
                  type="date"
                  value={templeTripForm.date}
                  onChange={(e) =>
                    setTempleTripForm((prev) => ({
                      ...prev,
                      date: e.target.value,
                    }))
                  }
                  disabled={templeTripSaving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="temple-trip-time">Hora de salida</Label>
                <Input
                  id="temple-trip-time"
                  placeholder="Ej. 07:00 - 18:00"
                  value={templeTripForm.time_range}
                  onChange={(e) =>
                    setTempleTripForm((prev) => ({
                      ...prev,
                      time_range: e.target.value,
                    }))
                  }
                  disabled={templeTripSaving}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="temple-trip-description">
                Descripción
              </Label>
              <Textarea
                id="temple-trip-description"
                placeholder="Precio del viaje, punto de encuentro, requisitos..."
                value={templeTripForm.description}
                onChange={(e) =>
                  setTempleTripForm((prev) => ({
                    ...prev,
                    description: e.target.value,
                  }))
                }
                rows={3}
                disabled={templeTripSaving}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="temple-trip-flyer">Flyer (opcional)</Label>
              {templeTripFlyerPreview ? (
                <div className="space-y-3 rounded-xl border border-line bg-slate-50/60 p-3">
                  <img
                    src={templeTripFlyerPreview}
                    alt="Vista previa del flyer"
                    className="h-48 w-full rounded-lg border border-line bg-white object-contain"
                  />
                  <input
                    key={templeTripFlyerInputKey}
                    ref={templeTripFlyerInputRef}
                    id="temple-trip-flyer"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleTempleTripFlyerChange}
                    disabled={templeTripSaving}
                    className="sr-only"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                      disabled={templeTripSaving}
                      onClick={() => templeTripFlyerInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" />
                      Reemplazar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
                      disabled={templeTripSaving}
                      onClick={handleRemoveTempleTripFlyer}
                    >
                      <Trash2 className="h-4 w-4" />
                      Quitar flyer
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    key={templeTripFlyerInputKey}
                    ref={templeTripFlyerInputRef}
                    id="temple-trip-flyer"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleTempleTripFlyerChange}
                    disabled={templeTripSaving}
                    className="sr-only"
                  />
                  <label
                    htmlFor="temple-trip-flyer"
                    className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-forest bg-forest px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:border-forest-hover hover:bg-forest-hover focus-within:outline-none focus-within:ring-2 focus-within:ring-forest focus-within:ring-offset-2 sm:min-h-10 ${
                      templeTripSaving
                        ? "pointer-events-none cursor-not-allowed opacity-60"
                        : ""
                    }`}
                  >
                    <Upload className="h-4 w-4" />
                    Seleccionar imagen
                  </label>
                </div>
              )}
              <p className="text-sm text-slate-600">
                JPG, PNG o WebP. Máximo 5 MB.
              </p>
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-1 py-2 text-sm text-slate-700 focus-within:outline-none focus-within:ring-2 focus-within:ring-forest">
              <input
                type="checkbox"
                checked={templeTripForm.is_active}
                onChange={(e) =>
                  setTempleTripForm((prev) => ({
                    ...prev,
                    is_active: e.target.checked,
                  }))
                }
                disabled={templeTripSaving}
                className="h-5 w-5 accent-emerald-700"
              />
              Mostrar como viaje activo en la vista pública
            </label>

            <ErrorBanner message={templeTripError} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeTempleTripDialog}
                disabled={templeTripSaving}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="gap-2"
                disabled={templeTripSaving}
              >
                {templeTripSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {templeTripSaving ? "Guardando..." : "Guardar viaje"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!templeTripDeleteTarget}
        onOpenChange={(open) => {
          if (!open && !templeTripDeleting) setTempleTripDeleteTarget(null);
        }}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-rose-900">
              <Trash2 className="h-5 w-5 text-rose-700" />
              Eliminar viaje
            </DialogTitle>
            <DialogDescription>
              Esta acción quitará el viaje seleccionado.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full border-slate-300 bg-white text-slate-700 hover:bg-slate-100 sm:h-10 sm:w-auto"
              disabled={templeTripDeleting}
              onClick={() => setTempleTripDeleteTarget(null)}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 w-full gap-2 sm:h-10 sm:w-auto"
              disabled={templeTripDeleting}
              onClick={() => void handleDeleteTempleTrip()}
            >
              {templeTripDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              Eliminar viaje
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <CreateUserDialog
          open={createUserOpen}
          onOpenChange={setCreateUserOpen}
          onCreateUser={onCreateUser}
        />
      )}
    </div>
  );
}
