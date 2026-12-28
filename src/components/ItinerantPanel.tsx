import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  CheckCircle2,
  Inbox,
  Info,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  UserCheck,
  XCircle,
} from "lucide-react";
import type {
  AppointmentStatus,
  ItinerantAppointment,
  Profile,
  ProfileRole,
} from "@/types/database";
import { profileRoleLabels } from "@/utils/roles";
import { formatDateDMY } from "@/utils/dates";
import ItinerantRequestForm from "@/components/ItinerantRequestForm";
import type {
  ItinerantAppointmentInput,
  ItinerantAppointmentUpdate,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";

interface Props {
  profile: Profile | null;
  role: ProfileRole | null;
  isAdmin?: boolean;
  appointments: ItinerantAppointment[];
  loading?: boolean;
  onRefresh: () => Promise<unknown>;
  onCreateItinerant?: (
    input: ItinerantAppointmentInput
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onFetchTakenItinerantDates?: (
    fromDate?: string,
    toDate?: string
  ) => Promise<ItinerantAppointmentsResult<string[]>>;
  onUpdateItinerant?: (
    id: string,
    patch: ItinerantAppointmentUpdate
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onCancelItinerant?: (
    id: string,
    reason: string
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  canRequestItinerant?: boolean;
  onLogout: () => Promise<void> | void;
}

interface ReasonDialogTarget {
  mode: "reject" | "cancel";
  appointment: ItinerantAppointment;
}

const statusLabels: Record<AppointmentStatus, string> = {
  pending: "Pendiente de aprobación",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
};

const statusStyles: Record<AppointmentStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  confirmed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  cancelled: "border-rose-200 bg-rose-50 text-rose-700",
};

export default function ItinerantPanel({
  profile,
  role,
  isAdmin: isAdminProp,
  appointments,
  loading = false,
  onRefresh,
  onCreateItinerant,
  onFetchTakenItinerantDates,
  onUpdateItinerant,
  onCancelItinerant,
  canRequestItinerant = false,
  onLogout,
}: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [takenRefreshKey, setTakenRefreshKey] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const [reasonTarget, setReasonTarget] = useState<ReasonDialogTarget | null>(
    null
  );
  const [reasonText, setReasonText] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [reasonSubmitting, setReasonSubmitting] = useState(false);

  const isAdmin = Boolean(isAdminProp) || role === "admin";
  const canShowRequestForm = canRequestItinerant || isAdmin;
  const confirmedCount = appointments.filter(
    (appt) => appt.status === "confirmed"
  ).length;
  const pendingCount = appointments.filter(
    (appt) => appt.status === "pending"
  ).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    setActionError(null);
    setTakenRefreshKey((prev) => prev + 1);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleNewRequest = () => {
    if (!canShowRequestForm) return;
    const section = document.getElementById("itinerant-request-section");
    if (section) {
      section.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const firstInput = document.getElementById(
      "itinerant-full-name"
    ) as HTMLInputElement | null;
    if (firstInput) {
      window.setTimeout(() => firstInput.focus(), 250);
    }
  };

  const handleLogout = async () => {
    setLogoutLoading(true);
    try {
      await onLogout();
    } finally {
      setLogoutLoading(false);
    }
  };

  const handleApprove = async (appointment: ItinerantAppointment) => {
    if (!isAdmin || !onUpdateItinerant) return;
    setActingId(appointment.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const result = await onUpdateItinerant(appointment.id, {
        status: "confirmed",
      });
      if (result.error) {
        setActionError(result.error);
      } else {
        setActionSuccess(
          `Turno itinerante del ${formatDateDMY(appointment.date)} confirmado correctamente.`
        );
      }
    } catch {
      setActionError("No se pudo aprobar el turno itinerante. Intente nuevamente.");
    } finally {
      setActingId(null);
    }
  };

  const openReasonDialog = (
    mode: "reject" | "cancel",
    appointment: ItinerantAppointment
  ) => {
    setReasonTarget({ mode, appointment });
    setReasonText("");
    setReasonError(null);
  };

  const closeReasonDialog = () => {
    if (reasonSubmitting) return;
    setReasonTarget(null);
    setReasonText("");
    setReasonError(null);
  };

  const handleReasonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonTarget || !isAdmin) return;

    const reason = reasonText.trim();
    if (!reason) {
      setReasonError(
        reasonTarget.mode === "reject"
          ? "Debe indicar el motivo del rechazo."
          : "Debe indicar el motivo de cancelación."
      );
      return;
    }

    const { mode, appointment } = reasonTarget;
    setReasonSubmitting(true);
    setReasonError(null);
    setActionError(null);
    setActionSuccess(null);

    try {
      const result =
        mode === "reject"
          ? onUpdateItinerant
            ? await onUpdateItinerant(appointment.id, {
                status: "cancelled",
                cancellation_reason: reason,
              })
            : onCancelItinerant
              ? await onCancelItinerant(appointment.id, reason)
              : { data: null, error: "Acción no disponible." }
          : onCancelItinerant
            ? await onCancelItinerant(appointment.id, reason)
            : onUpdateItinerant
              ? await onUpdateItinerant(appointment.id, {
                  status: "cancelled",
                  cancellation_reason: reason,
                })
              : { data: null, error: "Acción no disponible." };

      if (result.error) {
        setReasonError(result.error);
        return;
      }

      setActionSuccess(
        mode === "reject"
          ? `Solicitud del ${formatDateDMY(appointment.date)} rechazada. La fecha quedó liberada.`
          : `Turno itinerante del ${formatDateDMY(appointment.date)} cancelado. La fecha quedó liberada.`
      );
      setReasonTarget(null);
      setReasonText("");
      setTakenRefreshKey((prev) => prev + 1);
    } catch {
      setReasonError(
        "Ocurrió un error inesperado al procesar la solicitud. Intente nuevamente."
      );
    } finally {
      setReasonSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-md sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <UserCheck className="h-5 w-5 text-emerald-700" />
            <span className="font-serif text-xl font-bold text-emerald-900">
              {profile?.full_name || "Sesión iniciada"}
            </span>
            <Badge
              className="border-emerald-200 bg-emerald-50 text-emerald-800"
              variant="outline"
            >
              {role
                ? profileRoleLabels[role]
                : isAdmin
                  ? profileRoleLabels.admin
                  : "Sin rol asignado"}
            </Badge>
          </div>
          {profile?.unit && (
            <p className="text-sm text-slate-600">Barrio / Rama: {profile.unit}</p>
          )}
          <p className="text-xs text-slate-500">
            {isAdmin
              ? "Acceso de administración: solicitudes, aprobaciones, rechazos y cancelaciones."
              : "Perfil con permiso para solicitar y consultar turnos itinerantes de su unidad."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canShowRequestForm && (
            <Button
              type="button"
              className="gap-2 bg-emerald-700 hover:bg-emerald-800"
              onClick={handleNewRequest}
            >
              <Plus className="h-4 w-4" />
              Nueva solicitud
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="gap-2 border-rose-300 text-rose-700 hover:bg-rose-50"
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

      <div className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <p>
          {isAdmin
            ? "Desde aquí puede solicitar turnos itinerantes y aprobar, rechazar o cancelar solicitudes. Los rechazos y las cancelaciones exigen un motivo, conservan el registro y liberan la fecha. También puede gestionarlos desde la pestaña «Administración»."
            : "Las solicitudes quedan pendientes hasta que la administración las apruebe. La confirmación, el rechazo y la cancelación son gestionados exclusivamente por administración."}
        </p>
      </div>

      {canShowRequestForm && (
        <ItinerantRequestForm
          onCreateItinerant={onCreateItinerant}
          onFetchTakenItinerantDates={onFetchTakenItinerantDates}
          canRequestItinerant={canShowRequestForm}
          isAdmin={isAdmin}
          defaultUnit={profile?.unit ?? ""}
          refreshSignal={takenRefreshKey}
        />
      )}

      <Card className="rounded-2xl border-slate-200 bg-white shadow-md">
        <CardHeader className="border-b border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                <CalendarClock className="h-5 w-5 text-emerald-700" />
                {isAdmin
                  ? "Turnos itinerantes"
                  : "Turnos itinerantes de la unidad"}
              </CardTitle>
              <CardDescription>
                {isAdmin
                  ? "Todos los turnos itinerantes registrados (pendientes, confirmados y cancelados)."
                  : profile?.unit
                    ? `Turnos itinerantes registrados para ${profile.unit} (pendientes, confirmados y cancelados).`
                    : "Turnos itinerantes disponibles según sus permisos (pendientes, confirmados y cancelados)."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {appointments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-50 text-emerald-800"
                  >
                    {confirmedCount} confirmados
                  </Badge>
                  <Badge
                    variant="outline"
                    className="border-amber-200 bg-amber-50 text-amber-800"
                  >
                    {pendingCount} pendientes
                  </Badge>
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                disabled={refreshing || loading}
                onClick={() => void handleRefresh()}
              >
                <RefreshCw
                  className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
                />
                Actualizar
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          {actionError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}
          {actionSuccess && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {loading && appointments.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              Cargando turnos itinerantes...
            </div>
          ) : appointments.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
              <Inbox className="h-8 w-8 text-slate-400" />
              <p className="font-medium text-slate-700">
                Todavía no hay turnos itinerantes registrados
              </p>
              {canShowRequestForm && (
                <Button
                  type="button"
                  size="sm"
                  className="mt-1 gap-2 bg-emerald-700 hover:bg-emerald-800"
                  onClick={handleNewRequest}
                >
                  <Plus className="h-4 w-4" />
                  Crear primera solicitud
                </Button>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {appointments.map((appt) => {
                const isActing = actingId === appt.id;
                return (
                  <li
                    key={appt.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 px-4 py-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-800">
                            {formatDateDMY(appt.date)} · {appt.time.slice(0, 5)}
                          </p>
                          {appt.user_id === profile?.id && (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
                              Solicitado por usted
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-600">
                          {appt.full_name} · {appt.calling}
                        </p>
                        <p className="text-xs text-slate-500">{appt.unit}</p>
                        {appt.status === "cancelled" &&
                          appt.cancellation_reason && (
                            <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                              Motivo de cancelación: {appt.cancellation_reason}
                            </p>
                          )}
                      </div>
                      <div className="flex flex-col items-start gap-2 sm:items-end">
                        <Badge
                          variant="outline"
                          className={statusStyles[appt.status]}
                        >
                          {statusLabels[appt.status]}
                        </Badge>
                        {isAdmin && appt.status !== "cancelled" && (
                          <div className="flex flex-wrap gap-2">
                            {appt.status === "pending" && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 gap-1 bg-emerald-700 text-xs hover:bg-emerald-800"
                                disabled={
                                  isActing ||
                                  (!onUpdateItinerant && !onCancelItinerant)
                                }
                                onClick={() => void handleApprove(appt)}
                              >
                                {isActing ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Aprobar
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 border-rose-300 text-xs text-rose-700 hover:bg-rose-50"
                              disabled={
                                isActing ||
                                (!onUpdateItinerant && !onCancelItinerant)
                              }
                              onClick={() =>
                                openReasonDialog(
                                  appt.status === "pending" ? "reject" : "cancel",
                                  appt
                                )
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {appt.status === "pending"
                                ? "Rechazar"
                                : "Cancelar"}
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!reasonTarget}
        onOpenChange={(open) => {
          if (!open) closeReasonDialog();
        }}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-rose-900">
              <XCircle className="h-5 w-5 text-rose-700" />
              {reasonTarget?.mode === "reject"
                ? "Rechazar solicitud itinerante"
                : "Cancelar turno itinerante"}
            </DialogTitle>
            <DialogDescription>
              {reasonTarget
                ? `${reasonTarget.appointment.full_name} · ${formatDateDMY(reasonTarget.appointment.date)}. El registro se conservará con estado cancelado, el motivo indicado y la fecha quedará disponible nuevamente.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReasonSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="itinerant-reason-text">
                {reasonTarget?.mode === "reject"
                  ? "Motivo del rechazo"
                  : "Motivo de cancelación"}
              </Label>
              <Textarea
                id="itinerant-reason-text"
                placeholder={
                  reasonTarget?.mode === "reject"
                    ? "Ej. La fecha ya fue coordinada con otra unidad"
                    : "Ej. La unidad solicitante canceló la visita"
                }
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                rows={3}
                disabled={reasonSubmitting}
              />
            </div>

            {reasonError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{reasonError}</span>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={closeReasonDialog}
                disabled={reasonSubmitting}
              >
                Volver
              </Button>
              <Button
                type="submit"
                className="gap-2 bg-rose-600 text-white hover:bg-rose-700"
                disabled={reasonSubmitting}
              >
                {reasonSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {reasonTarget?.mode === "reject"
                  ? "Confirmar rechazo"
                  : "Confirmar cancelación"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
