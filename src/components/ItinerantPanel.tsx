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
import {
  CalendarClock,
  Inbox,
  Info,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  UserCheck,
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
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";

interface Props {
  profile: Profile | null;
  role: ProfileRole | null;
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
  canRequestItinerant?: boolean;
  onLogout: () => Promise<void> | void;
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
  appointments,
  loading = false,
  onRefresh,
  onCreateItinerant,
  onFetchTakenItinerantDates,
  canRequestItinerant = false,
  onLogout,
}: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [takenRefreshKey, setTakenRefreshKey] = useState(0);
  const isAdmin = role === "admin";
  const confirmedCount = appointments.filter(
    (appt) => appt.status === "confirmed"
  ).length;
  const pendingCount = appointments.filter(
    (appt) => appt.status === "pending"
  ).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    setTakenRefreshKey((prev) => prev + 1);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleNewRequest = () => {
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
              {role ? profileRoleLabels[role] : "Sin rol asignado"}
            </Badge>
          </div>
          {profile?.unit && (
            <p className="text-sm text-slate-600">Barrio / Rama: {profile.unit}</p>
          )}
          <p className="text-xs text-slate-500">
            Perfil con permiso para solicitar y consultar turnos itinerantes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="gap-2 bg-emerald-700 hover:bg-emerald-800"
            onClick={handleNewRequest}
          >
            <Plus className="h-4 w-4" />
            Nueva solicitud
          </Button>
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
            ? "Desde aquí puede consultar las fechas ocupadas y registrar solicitudes itinerantes. La confirmación y cancelación de turnos se gestionan en la pestaña «Administración»."
            : "Las solicitudes quedan pendientes hasta que la administración las apruebe. La confirmación, el rechazo y la cancelación son gestionados exclusivamente por administración."}
        </p>
      </div>

      {canRequestItinerant && (
        <ItinerantRequestForm
          onCreateItinerant={onCreateItinerant}
          onFetchTakenItinerantDates={onFetchTakenItinerantDates}
          canRequestItinerant={canRequestItinerant}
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
                  ? "Turnos itinerantes registrados del período seleccionado (pendientes, confirmados y cancelados)."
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
        <CardContent className="pt-6">
          {loading && appointments.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              Cargando sus turnos itinerantes...
            </div>
          ) : appointments.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
              <Inbox className="h-8 w-8 text-slate-400" />
              <p className="font-medium text-slate-700">
                Todavía no hay turnos itinerantes registrados
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-1 gap-2 bg-emerald-700 hover:bg-emerald-800"
                onClick={handleNewRequest}
              >
                <Plus className="h-4 w-4" />
                Crear primera solicitud
              </Button>
            </div>
          ) : (
            <ul className="space-y-3">
              {appointments.map((appt) => (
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
                    <Badge
                      variant="outline"
                      className={statusStyles[appt.status]}
                    >
                      {statusLabels[appt.status]}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
