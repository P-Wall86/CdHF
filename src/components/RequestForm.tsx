import { useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CalendarPlus, CheckCircle2, MapPin, User } from "lucide-react";
import type { Appointment, AppointmentType } from "@/types/appointment";

interface Props {
  onSubmit: (
    data: Omit<Appointment, "id" | "status" | "createdAt">
  ) => Appointment;
}

const PLACES = [
  "Centro de Atención FamilySearch - Estaca Posadas",
  "Capilla Barrio Posadas Centro",
  "Capilla Barrio Villa Cabello",
  "Capilla Barrio Itaembé Miní",
  "Virtual (videollamada)",
];

const TYPES: AppointmentType[] = ["Atención Personalizada", "Itinerante"];

const emptyForm = {
  type: "Atención Personalizada" as AppointmentType,
  date: "",
  time: "",
  place: PLACES[0],
  requesterName: "",
  calling: "",
  ward: "",
  notes: "",
};

export default function RequestForm({ onSubmit }: Props) {
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState<string | null>(null);

  const set = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.date) e.date = "Seleccione un día.";
    if (!form.time) e.time = "Seleccione una hora.";
    if (!form.requesterName.trim()) e.requesterName = "Ingrese el nombre.";
    if (!form.calling.trim()) e.calling = "Ingrese el llamamiento.";
    if (!form.ward.trim()) e.ward = "Ingrese barrio o rama.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    const created = onSubmit(form);
    setSuccess(
      `Solicitud registrada para ${created.requesterName} el ${created.date} a las ${created.time}.`
    );
    setForm(emptyForm);
    setErrors({});
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2 rounded-2xl border-emerald-900/10 bg-white shadow-md">
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
            <CalendarPlus className="h-5 w-5 text-emerald-700" />
            Nueva solicitud de cita
          </CardTitle>
          <CardDescription>
            Complete los datos para reservar una cita de Itinerante o Atención
            Personalizada.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-3">
              <Label className="text-sm font-semibold text-slate-700">
                Tipo de cita
              </Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {TYPES.map((t) => {
                  const active = form.type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => set("type", t)}
                      aria-pressed={active}
                      className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                        active
                          ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600"
                          : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          active
                            ? "border-emerald-600 bg-emerald-600"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {active && (
                          <span className="h-2 w-2 rounded-full bg-white" />
                        )}
                      </span>
                      <span className="text-sm font-medium text-slate-800">
                        {t}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="date">Día</Label>
                <Input
                  id="date"
                  type="date"
                  value={form.date}
                  onChange={(e) => set("date", e.target.value)}
                />
                {errors.date && (
                  <p className="text-xs text-rose-600">{errors.date}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="time">Hora</Label>
                <Input
                  id="time"
                  type="time"
                  value={form.time}
                  onChange={(e) => set("time", e.target.value)}
                />
                {errors.time && (
                  <p className="text-xs text-rose-600">{errors.time}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="place">Lugar</Label>
              <Select value={form.place} onValueChange={(v) => set("place", v)}>
                <SelectTrigger id="place">
                  <SelectValue placeholder="Seleccione un lugar" />
                </SelectTrigger>
                <SelectContent>
                  {PLACES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="requesterName">Nombre del solicitante</Label>
                <Input
                  id="requesterName"
                  placeholder="Ej. Juan Pérez"
                  value={form.requesterName}
                  onChange={(e) => set("requesterName", e.target.value)}
                />
                {errors.requesterName && (
                  <p className="text-xs text-rose-600">
                    {errors.requesterName}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="calling">Llamamiento</Label>
                <Input
                  id="calling"
                  placeholder="Ej. Élder, Consultor de templo"
                  value={form.calling}
                  onChange={(e) => set("calling", e.target.value)}
                />
                {errors.calling && (
                  <p className="text-xs text-rose-600">{errors.calling}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ward">Barrio / Rama</Label>
              <Input
                id="ward"
                placeholder="Ej. Barrio Posadas Centro"
                value={form.ward}
                onChange={(e) => set("ward", e.target.value)}
              />
              {errors.ward && (
                <p className="text-xs text-rose-600">{errors.ward}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">Notas adicionales (opcional)</Label>
              <Textarea
                id="notes"
                placeholder="Detalles sobre la consulta o necesidad"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
                rows={3}
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                La solicitud quedará <strong>pendiente</strong> hasta ser
                confirmada por el administrador.
              </p>
              <Button
                type="submit"
                className="gap-2 bg-emerald-700 hover:bg-emerald-800"
              >
                <CalendarPlus className="h-4 w-4" />
                Registrar solicitud
              </Button>
            </div>

            {success && (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <span>{success}</span>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card className="rounded-2xl border-amber-200 bg-amber-50 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-amber-900">
              <MapPin className="h-5 w-5 text-amber-700" />
              Centro de Atención
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-amber-900/90">
            <p className="font-semibold">FamilySearch · Estaca Posadas</p>
            <p>
              Atención de consultas genealógicas, indexación y apoyo a
              consultores.
            </p>
            <p className="pt-2 text-xs text-amber-800/80">
              Las citas itinerantes se coordinan con los líderes de estaca.
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-slate-800">
              <User className="h-5 w-5 text-emerald-700" />
              ¿Qué necesito?
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>· Día y hora preferida para la cita.</p>
            <p>· Lugar de atención (capilla o virtual).</p>
            <p>· Nombre, llamamiento y barrio/rama del solicitante.</p>
            <p>· Notas sobre la necesidad de la consulta.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}