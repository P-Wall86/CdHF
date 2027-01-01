import { useEffect, useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  Inbox,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { AuditLog, ProfileRole } from "@/types/database";
import { profileRoleLabels } from "@/utils/roles";
import { displayUsername } from "@/utils/auth";
import { formatDateDMY } from "@/utils/dates";

interface Props {
  logs: AuditLog[];
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void | Promise<unknown>;
}

const actionLabels: Record<string, string> = {
  "user.created": "Usuario creado",
  "cdhf_appointments.created": "Cita CdHF registrada",
  "cdhf_appointments.approved": "Cita CdHF confirmada",
  "cdhf_appointments.cancelled": "Cita CdHF cancelada",
  "cdhf_appointments.status_changed": "Estado de cita CdHF actualizado",
  "itinerant_appointments.created": "Itinerante solicitado",
  "itinerant_appointments.approved": "Itinerante aprobado",
  "itinerant_appointments.cancelled": "Itinerante cancelado",
  "itinerant_appointments.status_changed": "Itinerante actualizado",
  "schedule_configs.created": "Horario agregado",
  "schedule_configs.updated": "Horario actualizado",
  "schedule_configs.deleted": "Horario eliminado",
  "blocked_dates.created": "Fecha bloqueada agregada",
  "blocked_dates.updated": "Fecha bloqueada actualizada",
  "blocked_dates.deleted": "Fecha bloqueada eliminada",
  "temple_trips.created": "Viaje al templo agregado",
  "temple_trips.updated": "Viaje al templo actualizado",
  "temple_trips.deleted": "Viaje al templo eliminado",
};

const entityLabels: Record<string, string> = {
  profiles: "Usuarios",
  cdhf_appointments: "Citas CdHF",
  itinerant_appointments: "Itinerantes",
  schedule_configs: "Horarios",
  blocked_dates: "Fechas bloqueadas",
  temple_trips: "Viajes al templo",
};

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDetails(details: Record<string, unknown>): string[] {
  const chips: string[] = [];
  const reason = details.cancellation_reason;
  if (typeof reason === "string" && reason.trim()) {
    chips.push(`Motivo: ${reason.trim()}`);
  }
  const createdUsername = details.username;
  if (typeof createdUsername === "string" && createdUsername.trim()) {
    chips.push(`Usuario: ${displayUsername(createdUsername)}`);
  }
  const assignedRole = details.role;
  if (typeof assignedRole === "string" && assignedRole in profileRoleLabels) {
    chips.push(
      `Rol asignado: ${profileRoleLabels[assignedRole as ProfileRole]}`
    );
  }
  if (typeof details.date === "string" && details.date.trim()) {
    chips.push(`Fecha: ${formatDateDMY(details.date)}`);
  }
  if (typeof details.time === "string" && details.time.trim()) {
    chips.push(`Hora: ${details.time.slice(0, 5)}`);
  }
  return chips;
}

function actionBadgeClass(action: string): string {
  if (action.endsWith(".cancelled") || action.endsWith(".deleted")) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (action.endsWith(".approved") || action === "user.created") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (action.endsWith(".created")) {
    return "border-teal-200 bg-teal-50 text-teal-800";
  }
  return "border-slate-200 bg-slate-50 text-slate-700";
}

const PAGE_SIZE = 10;

type SortOrder = "newest" | "oldest";

function timestampOf(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export default function AuditHistory({
  logs,
  loading = false,
  error = null,
  onRefresh,
}: Props) {
  const [page, setPage] = useState(1);
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");

  const sortedLogs = useMemo(() => {
    const direction = sortOrder === "newest" ? -1 : 1;
    return [...logs].sort(
      (a, b) => (timestampOf(a.created_at) - timestampOf(b.created_at)) * direction
    );
  }, [logs, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(sortedLogs.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const visibleLogs = sortedLogs.slice(startIndex, startIndex + PAGE_SIZE);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return (
    <Card className="rounded-2xl border-line bg-white shadow-sm">
      <CardHeader className="border-b border-line">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
              <History className="h-5 w-5 text-emerald-700" />
              Historial
            </CardTitle>
            <CardDescription className="tabular-nums">
              {sortedLogs.length > 0
                ? ` Mostrando ${startIndex + 1}-${startIndex + visibleLogs.length} de ${sortedLogs.length} eventos.`
                : " Sin eventos disponibles."}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="w-full space-y-1 sm:w-56">
              <label
                htmlFor="audit-sort"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Ordenar historial
              </label>
              <Select
                value={sortOrder}
                onValueChange={(value) => {
                  setSortOrder(value as SortOrder);
                  setPage(1);
                }}
              >
                <SelectTrigger
                  id="audit-sort"
                  aria-label="Ordenar historial por antigüedad"
                  className="bg-white"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Más recientes primero</SelectItem>
                  <SelectItem value="oldest">Más antiguas primero</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {onRefresh && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50 sm:mt-5"
                disabled={loading}
                onClick={() => void onRefresh()}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                Actualizar
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-6">
        {error && (
          <p className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        {loading && logs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
            Cargando historial...
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-slate-50/60 px-6 py-10 text-center">
            <Inbox className="h-8 w-8 text-slate-500" />
            <p className="font-medium text-slate-700">
              Todavía no hay eventos registrados
            </p>
            <p className="text-xs text-slate-500">
              Las altas, aprobaciones y cancelaciones aparecerán aquí
              automáticamente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="space-y-2">
              {visibleLogs.map((log) => {
              const chips = formatDetails(log.details ?? {});
              return (
                <li
                  key={log.id}
                  className="rounded-xl border border-line bg-slate-50/40 px-4 py-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          className={actionBadgeClass(log.action)}
                          variant="outline"
                        >
                          {actionLabels[log.action] ?? log.action}
                        </Badge>
                        <span className="text-xs font-medium text-slate-500">
                          {entityLabels[log.target_entity] ?? log.target_entity}
                        </span>
                      </div>
                      <p className="flex items-center gap-1.5 text-sm text-slate-800">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span className="font-medium">
                          {log.actor_full_name ||
                            displayUsername(log.actor_email) ||
                            "Solicitud pública"}
                        </span>
                        {log.actor_full_name && log.actor_email && (
                          <span className="text-xs text-slate-500">
                            ({displayUsername(log.actor_email)})
                          </span>
                        )}
                      </p>
                      {chips.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {chips.map((chip) => (
                            <span
                              key={chip}
                              className="rounded-md bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-line tabular-nums"
                            >
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                      <span className="text-xs tabular-nums text-slate-500">
                        {formatDateTime(log.created_at)}
                      </span>
                      <span className="text-xs font-medium text-slate-600">
                        {log.actor_role
                          ? profileRoleLabels[log.actor_role]
                          : "Público"}
                      </span>
                    </div>
                  </div>
                </li>
              );
              })}
            </ul>
            {totalPages > 1 && (
              <div className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm tabular-nums text-slate-500">
                  Página {currentPage} de {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setPage((prev) => Math.min(totalPages, prev + 1))
                    }
                  >
                    Siguiente
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
