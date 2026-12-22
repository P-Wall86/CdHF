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
  CheckCircle2,
  XCircle,
  CalendarClock,
  Download,
  Trash2,
  Inbox,
  Search,
  LogOut,
  KeyRound,
  Archive,
  FolderOpen,
} from "lucide-react";
import type { Appointment, AppointmentStatus } from "@/types/appointment";
import ChangePasswordDialog from "@/components/ChangePasswordDialog";
import { monthLabel } from "@/hooks/useAppointments";

interface Props {
  appointments: Appointment[];
  archive: Appointment[];
  archiveMonths: string[];
  activeMonth: string;
  setActiveMonth: (m: string) => void;
  months: string[];
  onUpdate: (id: string, patch: Partial<Appointment>) => void;
  onRemove: (id: string) => void;
  onCloseMonth: () => void;
  onLogout: () => void;
  onChangePassword: (
    current: string,
    next: string
  ) => { ok: boolean; message: string };
}

const statusStyles: Record<AppointmentStatus, string> = {
  pendiente: "bg-amber-100 text-amber-800 border-amber-200",
  confirmada: "bg-emerald-100 text-emerald-800 border-emerald-200",
  cancelada: "bg-rose-100 text-rose-700 border-rose-200",
};

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function exportRows(rows: Appointment[], filename: string) {
  const headers = [
    "Tipo",
    "Día",
    "Hora",
    "Lugar",
    "Solicitante",
    "Llamamiento",
    "Barrio/Rama",
    "Estado",
    "Notas",
  ];
  const data = rows.map((a) => [
    a.type,
    a.date,
    a.time,
    a.place,
    a.requesterName,
    a.calling,
    a.ward,
    a.status,
    a.notes,
  ]);

  const tableRows = [headers, ...data]
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell) =>
              `<td style="border:1px solid #cbd5e1;padding:6px;">${escapeXml(
                String(cell ?? "")
              )}</td>`
          )
          .join("")}</tr>`
    )
    .join("");

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table>${tableRows}</table></body></html>`;

  const blob = new Blob(["\ufeff", html], {
    type: "application/vnd.ms-excel",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminPanel({
  appointments,
  archive,
  archiveMonths,
  activeMonth,
  setActiveMonth,
  months,
  onUpdate,
  onRemove,
  onCloseMonth,
  onLogout,
  onChangePassword,
}: Props) {
  const [filter, setFilter] = useState<AppointmentStatus | "todas">("todas");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [passOpen, setPassOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appointments
      .filter((a) => (filter === "todas" ? true : a.status === filter))
      .filter((a) =>
        q
          ? [a.requesterName, a.ward, a.calling, a.place, a.type]
              .join(" ")
              .toLowerCase()
              .includes(q)
          : true
      )
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [appointments, filter, query]);

  const archiveFiltered = useMemo(() => {
    return archive
      .filter((a) => monthKey(a.date) === archiveOpenMonth(archiveMonths))
      .sort((a, b) =>
        `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
      );
  }, [archive, archiveMonths]);

  const counts = useMemo(
    () => ({
      pendiente: appointments.filter((a) => a.status === "pendiente").length,
      confirmada: appointments.filter((a) => a.status === "confirmada").length,
      cancelada: appointments.filter((a) => a.status === "cancelada").length,
    }),
    [appointments]
  );

  const openReschedule = (a: Appointment) => {
    setEditing(a);
    setEditDate(a.date);
    setEditTime(a.time);
  };

  const saveReschedule = () => {
    if (!editing) return;
    onUpdate(editing.id, {
      date: editDate,
      time: editTime,
      status: "pendiente",
    });
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          Sesión iniciada como{" "}
          <strong className="text-emerald-800">Admin</strong>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1 border-slate-300"
            onClick={() => setArchiveOpen(true)}
          >
            <FolderOpen className="h-4 w-4" />
            Archivo ({archive.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1 border-slate-300"
            onClick={() => setPassOpen(true)}
          >
            <KeyRound className="h-4 w-4" />
            Cambiar contraseña
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
            onClick={onLogout}
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ["pendiente", "Pendientes", counts.pendiente, "text-amber-700"],
            ["confirmada", "Confirmadas", counts.confirmada, "text-emerald-700"],
            ["cancelada", "Canceladas", counts.cancelada, "text-rose-700"],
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
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-serif text-xl text-emerald-900">
                Solicitudes de citas
              </CardTitle>
              <CardDescription>
                Confirme, cancele o reprograme las solicitudes del mes activo.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="gap-2 border-amber-300 text-amber-800 hover:bg-amber-50"
                onClick={() => setConfirmClose(true)}
                disabled={appointments.length === 0}
              >
                <Archive className="h-4 w-4" />
                Cerrar mes
              </Button>
              <Button
                onClick={() =>
                  exportRows(
                    filtered,
                    `agenda-${activeMonth}-${new Date()
                      .toISOString()
                      .slice(0, 10)}.xls`
                  )
                }
                disabled={filtered.length === 0}
                className="gap-2 bg-emerald-700 hover:bg-emerald-800"
              >
                <Download className="h-4 w-4" />
                Exportar a Excel
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <Select value={activeMonth} onValueChange={setActiveMonth}>
              <SelectTrigger className="sm:w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m} value={m}>
                    {monthLabel(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Buscar por nombre, barrio, llamamiento..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={filter}
              onValueChange={(v) => setFilter(v as AppointmentStatus | "todas")}
            >
              <SelectTrigger className="sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                <SelectItem value="pendiente">Pendientes</SelectItem>
                <SelectItem value="confirmada">Confirmadas</SelectItem>
                <SelectItem value="cancelada">Canceladas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="pt-6">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-16 text-center">
              <Inbox className="h-10 w-10 text-slate-400" />
              <p className="font-medium text-slate-600">
                No hay solicitudes para {monthLabel(activeMonth)}
              </p>
              <p className="text-sm text-slate-400">
                Las nuevas solicitudes de este mes aparecerán aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 transition hover:border-emerald-300 hover:bg-emerald-50/40 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="border-emerald-300 bg-emerald-50 text-emerald-800"
                      >
                        {a.type}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={statusStyles[a.status]}
                      >
                        {a.status}
                      </Badge>
                    </div>
                    <p className="font-semibold text-slate-800">
                      {a.requesterName}
                      <span className="ml-2 text-sm font-normal text-slate-500">
                        · {a.calling}
                      </span>
                    </p>
                    <p className="text-sm text-slate-600">
                      {a.ward} · {a.place}
                    </p>
                    <p className="text-sm font-medium text-emerald-800">
                      {a.date} · {a.time} hs
                    </p>
                    {a.notes && (
                      <p className="text-xs italic text-slate-500">
                        “{a.notes}”
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      className="gap-1 bg-emerald-700 hover:bg-emerald-800"
                      disabled={a.status === "confirmada"}
                      onClick={() => onUpdate(a.id, { status: "confirmada" })}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirmar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 border-amber-300 text-amber-800 hover:bg-amber-50"
                      onClick={() => openReschedule(a)}
                    >
                      <CalendarClock className="h-4 w-4" />
                      Reprogramar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 border-rose-300 text-rose-700 hover:bg-rose-50"
                      disabled={a.status === "cancelada"}
                      onClick={() => onUpdate(a.id, { status: "cancelada" })}
                    >
                      <XCircle className="h-4 w-4" />
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1 text-slate-500 hover:bg-slate-200 hover:text-rose-700"
                      onClick={() => onRemove(a.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-emerald-900">
              Reprogramar cita
            </DialogTitle>
            <DialogDescription>
              {editing?.requesterName} · {editing?.type}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-date">Nuevo día</Label>
              <Input
                id="edit-date"
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-time">Nueva hora</Label>
              <Input
                id="edit-time"
                type="time"
                value={editTime}
                onChange={(e) => setEditTime(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button
              className="bg-emerald-700 hover:bg-emerald-800"
              onClick={saveReschedule}
              disabled={!editDate || !editTime}
            >
              Guardar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmClose} onOpenChange={setConfirmClose}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif text-emerald-900">
              Cerrar mes {monthLabel(activeMonth)}
            </DialogTitle>
            <DialogDescription>
              Las {appointments.length} citas de este mes se archivarán. Solo
              quedarán visibles las citas del nuevo mes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClose(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700"
              onClick={() => {
                onCloseMonth();
                setConfirmClose(false);
              }}
            >
              Archivar y cerrar mes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <DialogContent className="max-w-3xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-serif text-emerald-900">
              <Archive className="h-5 w-5 text-emerald-700" />
              Citas archivadas
            </DialogTitle>
            <DialogDescription>
              Consulta las citas de meses anteriores.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 space-y-3 overflow-y-auto py-2">
            {archive.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Todavía no hay citas archivadas.
              </p>
            ) : (
              archive
                .slice()
                .sort((a, b) =>
                  `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
                )
                .map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="border-slate-300 bg-white text-slate-600"
                      >
                        {a.type}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={statusStyles[a.status]}
                      >
                        {a.status}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        {monthLabel(monthKey(a.date))}
                      </span>
                    </div>
                    <p className="mt-2 font-semibold text-slate-800">
                      {a.requesterName}
                      <span className="ml-2 text-sm font-normal text-slate-500">
                        · {a.calling}
                      </span>
                    </p>
                    <p className="text-sm text-slate-600">
                      {a.ward} · {a.place}
                    </p>
                    <p className="text-sm font-medium text-emerald-800">
                      {a.date} · {a.time} hs
                    </p>
                  </div>
                ))
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="gap-2"
              disabled={archive.length === 0}
              onClick={() =>
                exportRows(
                  archive,
                  `archivo-agenda-${new Date().toISOString().slice(0, 10)}.xls`
                )
              }
            >
              <Download className="h-4 w-4" />
              Exportar archivo
            </Button>
            <Button onClick={() => setArchiveOpen(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChangePasswordDialog
        open={passOpen}
        onOpenChange={setPassOpen}
        onChangePassword={onChangePassword}
      />
    </div>
  );
}

function monthKey(date: string) {
  return date.slice(0, 7);
}

function archiveOpenMonth(months: string[]) {
  return months[0] ?? "";
}