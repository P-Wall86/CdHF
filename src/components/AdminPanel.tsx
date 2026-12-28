import { useMemo, useState } from "react";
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
  Inbox,
  Loader2,
  LogOut,
  Search,
  UserPlus,
  XCircle,
} from "lucide-react";
import type {
  AppointmentStatus,
  CdhfAppointment,
  ItinerantAppointment,
  Modality,
} from "@/types/database";
import type {
  CdhfAppointmentUpdate,
  CdhfAppointmentsResult,
} from "@/hooks/useCdhfAppointments";
import type {
  ItinerantAppointmentUpdate,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";
import type {
  AuthActionResult,
  CreateManagedUserInput,
} from "@/hooks/useAuth";
import CreateUserDialog from "@/components/CreateUserDialog";
import AuditHistory from "@/components/AuditHistory";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import {
  currentMonthKey,
  formatDateDMY,
  getItinerantSlotsForDate,
  isItinerantTimeValidForDate,
  monthKeyFromDate,
  monthLabel,
} from "@/utils/dates";

interface Props {
  cdhfAppointments: CdhfAppointment[];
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
  onCreateUser: (input: CreateManagedUserInput) => Promise<AuthActionResult>;
}

type PanelTab = "cdhf" | "itinerant" | "historial";
type StatusFilter = AppointmentStatus | "all";
type AppointmentKind = "cdhf" | "itinerant";

interface CdhfEditForm {
  date: string;
  time: string;
  modality: Modality;
  full_name: string;
  phone: string;
  has_lds_account: boolean;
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

const emptyCdhfEditForm: CdhfEditForm = {
  date: "",
  time: "",
  modality: "in_person",
  full_name: "",
  phone: "",
  has_lds_account: false,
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
    <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-14 text-sm text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
      {label}
    </div>
  );
}

function EmptyBlock({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-16 text-center">
      <Inbox className="h-10 w-10 text-slate-400" />
      <p className="font-medium text-slate-600">{title}</p>
      <p className="text-sm text-slate-400">{subtitle}</p>
    </div>
  );
}

export default function AdminPanel({
  cdhfAppointments,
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
  onCreateUser,
}: Props) {
  const [activeTab, setActiveTab] = useState<PanelTab>("cdhf");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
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

  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  const {
    logs: auditLogs,
    loading: auditLoading,
    error: auditError,
    refresh: refreshAuditLogs,
  } = useAuditLogs(isAdmin);

  const months = useMemo(() => {
    const options = new Set<string>();
    const now = new Date();
    for (let offset = -6; offset <= 6; offset += 1) {
      options.add(
        currentMonthKey(new Date(now.getFullYear(), now.getMonth() + offset, 1))
      );
    }
    options.add(currentMonthKey(now));
    options.add(activeMonth);
    return Array.from(options).sort();
  }, [activeMonth]);

  const monthItinerant = useMemo(
    () =>
      itinerantAppointments.filter(
        (appointment) => monthKeyFromDate(appointment.date) === activeMonth
      ),
    [itinerantAppointments, activeMonth]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let confirmed = 0;
    let cancelled = 0;
    [...cdhfAppointments, ...monthItinerant].forEach((appointment) => {
      if (appointment.status === "pending") pending += 1;
      else if (appointment.status === "confirmed") confirmed += 1;
      else if (appointment.status === "cancelled") cancelled += 1;
    });
    return { pending, confirmed, cancelled };
  }, [cdhfAppointments, monthItinerant]);

  const filteredCdhf = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return cdhfAppointments
      .filter(
        (appointment) =>
          statusFilter === "all" || appointment.status === statusFilter
      )
      .filter((appointment) => {
        if (!normalizedQuery) return true;
        return [
          appointment.full_name,
          appointment.calling,
          appointment.phone,
          appointment.date,
          appointment.management_code,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .slice()
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [cdhfAppointments, statusFilter, query]);

  const filteredItinerant = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return monthItinerant
      .filter(
        (appointment) =>
          statusFilter === "all" || appointment.status === statusFilter
      )
      .filter((appointment) => {
        if (!normalizedQuery) return true;
        return [
          appointment.full_name,
          appointment.calling,
          appointment.unit,
          appointment.phone,
          appointment.date,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .slice()
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [monthItinerant, statusFilter, query]);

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
    setEditTarget({ kind: "cdhf", appointment });
    setCdhfEditForm({
      date: appointment.date,
      time: formatTime(appointment.time),
      modality: appointment.modality,
      full_name: appointment.full_name,
      phone: appointment.phone,
      has_lds_account: appointment.has_lds_account,
      calling: appointment.calling,
      people_count: String(appointment.people_count),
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
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;

    setEditLoading(true);
    setEditError(null);

    try {
      if (editTarget.kind === "cdhf") {
        const peopleCount = Number(cdhfEditForm.people_count);
        if (
          !cdhfEditForm.full_name.trim() ||
          !cdhfEditForm.phone.trim() ||
          !cdhfEditForm.calling.trim() ||
          !cdhfEditForm.date ||
          !cdhfEditForm.time
        ) {
          setEditError("Complete todos los campos obligatorios de la cita.");
          return;
        }
        if (!Number.isInteger(peopleCount) || peopleCount < 1) {
          setEditError("Ingrese una cantidad válida de personas.");
          return;
        }

        const result = await onUpdateCdhf(editTarget.appointment.id, {
          date: cdhfEditForm.date,
          time: cdhfEditForm.time,
          modality: cdhfEditForm.modality,
          full_name: cdhfEditForm.full_name.trim(),
          phone: cdhfEditForm.phone.trim(),
          has_lds_account: cdhfEditForm.has_lds_account,
          calling: cdhfEditForm.calling.trim(),
          people_count: peopleCount,
        });

        if (result.error) {
          setEditError(result.error);
          return;
        }
        setFeedbackSuccess("Cita CdHF actualizada correctamente.");
        setEditTarget(null);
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
    const isCancelled = appointment.status === "cancelled";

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
            <Badge
              variant="outline"
              className={statusStyles[appointment.status]}
            >
              {statusLabels[appointment.status]}
            </Badge>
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
              · {appointment.calling}
            </span>
          </p>
          <p className="text-sm text-slate-600">
            Tel: {appointment.phone} · {appointment.people_count} persona(s) ·
            Cuenta LDS: {appointment.has_lds_account ? "Sí" : "No"}
          </p>
          <p className="text-sm font-medium text-emerald-800">
            {formatDateDMY(appointment.date)} · {formatTime(appointment.time)} hs
          </p>
          {isCancelled && appointment.cancellation_reason && (
            <p className="text-xs italic text-rose-600">
              Motivo de cancelación: {appointment.cancellation_reason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="gap-1 bg-emerald-700 hover:bg-emerald-800"
            disabled={appointment.status !== "pending" || confirmingId !== null}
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
    const isCancelled = appointment.status === "cancelled";

    return (
      <div
        key={appointment.id}
        className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 transition hover:border-emerald-300 hover:bg-emerald-50/40 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={statusStyles[appointment.status]}
            >
              {statusLabels[appointment.status]}
            </Badge>
          </div>
          <p className="font-semibold text-slate-800">
            {appointment.full_name}
            <span className="ml-2 text-sm font-normal text-slate-500">
              · {appointment.calling}
            </span>
          </p>
          <p className="text-sm text-slate-600">{appointment.unit}</p>
          <p className="text-sm font-medium text-emerald-800">
            {formatDateDMY(appointment.date)} · {formatTime(appointment.time)} hs
          </p>
          {isCancelled && appointment.cancellation_reason && (
            <p className="text-xs italic text-rose-600">
              Motivo de cancelación: {appointment.cancellation_reason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="gap-1 bg-emerald-700 hover:bg-emerald-800"
            disabled={appointment.status !== "pending" || confirmingId !== null}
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          Sesión iniciada como{" "}
          <strong className="text-emerald-800">Administración</strong>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
              onClick={() => setCreateUserOpen(true)}
            >
              <UserPlus className="h-4 w-4" />
              Crear usuario
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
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

      <div className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ["pending", "Pendientes", counts.pending, "text-amber-700"],
            ["confirmed", "Confirmadas", counts.confirmed, "text-emerald-700"],
            ["cancelled", "Canceladas", counts.cancelled, "text-rose-700"],
          ] as const
        ).map(([key, label, value, color]) => (
          <Card
            key={key}
            className="rounded-2xl border-slate-200 bg-white shadow-sm"
          >
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <p className={`text-3xl font-bold ${color}`}>{value}</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100">
                <CalendarClock className={`h-5 w-5 ${color}`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="rounded-2xl border-slate-200 bg-white shadow-md">
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                <ClipboardList className="h-5 w-5 text-emerald-700" />
                {activeTab === "historial"
                  ? "Historial y actividad"
                  : "Solicitudes de citas"}
              </CardTitle>
              <CardDescription>
                {activeTab === "historial"
                  ? "Consulte el registro de acciones del sistema."
                  : `Gestione las citas CdHF y los turnos itinerantes de ${monthLabel(activeMonth)}.`}
              </CardDescription>
            </div>
            {activeTab !== "historial" && (
              <div className="space-y-1 lg:min-w-52">
                <Label
                  htmlFor="active-month"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-500"
                >
                  Mes activo
                </Label>
                <Select value={activeMonth} onValueChange={setActiveMonth}>
                  <SelectTrigger id="active-month">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {months.map((month) => (
                      <SelectItem key={month} value={month}>
                        {monthLabel(month)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {activeTab !== "historial" && (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Buscar por nombre, llamamiento, teléfono..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  setStatusFilter(value as StatusFilter)
                }
              >
                <SelectTrigger className="sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="pending">Pendientes</SelectItem>
                  <SelectItem value="confirmed">Confirmadas</SelectItem>
                  <SelectItem value="cancelled">Canceladas</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </CardHeader>

        <CardContent className="pt-6">
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              setActiveTab(value as PanelTab);
              if (value === "historial") void refreshAuditLogs();
            }}
          >
            <TabsList className="mb-5 h-auto flex-wrap justify-start gap-1 rounded-xl bg-slate-100 p-1">
              <TabsTrigger
                value="cdhf"
                className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
              >
                <CalendarDays className="h-4 w-4" />
                Citas CdHF
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {cdhfAppointments.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="itinerant"
                className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
              >
                <CalendarClock className="h-4 w-4" />
                Turnos Itinerantes
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {itinerantAppointments.length}
                </span>
              </TabsTrigger>
              {isAdmin && (
                <TabsTrigger
                  value="historial"
                  className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
                >
                  <History className="h-4 w-4" />
                  Historial
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="cdhf" className="space-y-4">
              {loading ? (
                <LoadingBlock label="Cargando citas CdHF..." />
              ) : filteredCdhf.length === 0 ? (
                <EmptyBlock
                  title={`No hay citas CdHF para ${monthLabel(activeMonth)}`}
                  subtitle="Las nuevas solicitudes de este mes aparecerán aquí."
                />
              ) : (
                filteredCdhf.map(renderCdhfRow)
              )}
            </TabsContent>

            <TabsContent value="itinerant" className="space-y-4">
              {loading ? (
                <LoadingBlock label="Cargando turnos itinerantes..." />
              ) : filteredItinerant.length === 0 ? (
                <EmptyBlock
                  title={`No hay turnos itinerantes para ${monthLabel(
                    activeMonth
                  )}`}
                  subtitle="Las nuevas solicitudes de este mes aparecerán aquí."
                />
              ) : (
                filteredItinerant.map(renderItinerantRow)
              )}
            </TabsContent>

            {isAdmin && (
              <TabsContent value="historial">
                <AuditHistory
                  logs={auditLogs}
                  loading={auditLoading}
                  error={auditError}
                  onRefresh={refreshAuditLogs}
                />
              </TabsContent>
            )}
          </Tabs>
        </CardContent>
      </Card>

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
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        date: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-time">Hora</Label>
                  <Input
                    id="edit-cdhf-time"
                    type="time"
                    value={cdhfEditForm.time}
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        time: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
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
                  <Label htmlFor="edit-cdhf-calling">Llamamiento</Label>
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
                    min={1}
                    step={1}
                    value={cdhfEditForm.people_count}
                    onChange={(e) =>
                      setCdhfEditForm((prev) => ({
                        ...prev,
                        people_count: e.target.value,
                      }))
                    }
                    disabled={editLoading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-cdhf-lds">Cuenta LDS</Label>
                  <label className="flex h-10 items-center gap-3 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700">
                    <input
                      id="edit-cdhf-lds"
                      type="checkbox"
                      checked={cdhfEditForm.has_lds_account}
                      onChange={(e) =>
                        setCdhfEditForm((prev) => ({
                          ...prev,
                          has_lds_account: e.target.checked,
                        }))
                      }
                      disabled={editLoading}
                      className="h-4 w-4 accent-emerald-700"
                    />
                    Sí, tiene cuenta LDS
                  </label>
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
                  <p className="text-xs text-slate-500">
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
                className="gap-2 bg-emerald-700 hover:bg-emerald-800"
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

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeCancelDialog}
                disabled={cancelLoading}
              >
                Volver
              </Button>
              <Button
                type="submit"
                className="gap-2 bg-rose-600 text-white hover:bg-rose-700"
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
