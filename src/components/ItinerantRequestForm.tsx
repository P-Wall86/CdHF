import { useCallback, useEffect, useState } from "react";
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
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import type { ItinerantAppointment } from "@/types/database";
import type {
  ItinerantAppointmentInput,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";
import { formatDateDMY, getUpcomingSaturdays } from "@/utils/dates";

interface Props {
  onCreateItinerant?: (
    input: ItinerantAppointmentInput
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onFetchTakenItinerantDates?: (
    fromDate?: string,
    toDate?: string
  ) => Promise<ItinerantAppointmentsResult<string[]>>;
  canRequestItinerant?: boolean;
  isAdmin?: boolean;
  defaultUnit?: string;
  refreshSignal?: number;
}

interface ItinerantForm {
  date: string;
  time: string;
  full_name: string;
  calling: string;
  unit: string;
  phone: string;
}

type FormErrors = Record<string, string>;

const emptyItinerantForm: ItinerantForm = {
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

function validateItinerantForm(form: ItinerantForm): FormErrors {
  const errors: FormErrors = {};
  if (!form.date) errors.date = "Seleccione un día.";
  if (!form.time) errors.time = "Seleccione una hora.";
  if (!form.full_name.trim()) errors.full_name = "Ingrese el nombre.";
  if (!form.calling.trim()) errors.calling = "Ingrese el llamamiento.";
  if (!form.unit.trim()) errors.unit = "Ingrese barrio o rama.";
  if (!form.phone.trim()) errors.phone = "Ingrese un teléfono de contacto.";
  return errors;
}

function ErrorMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SuccessMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export default function ItinerantRequestForm({
  onCreateItinerant,
  onFetchTakenItinerantDates,
  canRequestItinerant = false,
  isAdmin = false,
  defaultUnit = "",
  refreshSignal = 0,
}: Props) {
  const [itinerantForm, setItinerantForm] = useState<ItinerantForm>(() => ({
    ...emptyItinerantForm,
    unit: defaultUnit ?? "",
  }));
  const [itinerantErrors, setItinerantErrors] = useState<FormErrors>({});
  const [itinerantSubmitting, setItinerantSubmitting] = useState(false);
  const [itinerantError, setItinerantError] = useState<string | null>(null);
  const [itinerantSuccess, setItinerantSuccess] = useState<string | null>(null);
  const [takenItinerantDates, setTakenItinerantDates] = useState<string[]>([]);
  const [takenDatesLoading, setTakenDatesLoading] = useState(false);
  const [takenDatesError, setTakenDatesError] = useState<string | null>(null);
  const [upcomingSaturdays] = useState(() => getUpcomingSaturdays(12));

  const canSubmitItinerant =
    Boolean(onCreateItinerant) && (canRequestItinerant || isAdmin);

  const refreshTakenItinerantDates = useCallback(async (): Promise<{
    dates: string[] | null;
    error: string | null;
  }> => {
    if (!onFetchTakenItinerantDates) {
      const message =
        "La verificación de disponibilidad no está disponible en este momento.";
      setTakenDatesError(message);
      return { dates: null, error: message };
    }
    setTakenDatesLoading(true);
    try {
      const result = await onFetchTakenItinerantDates();
      if (result.error) {
        setTakenDatesError(result.error);
        return { dates: null, error: result.error };
      }
      if (!result.data) {
        const message = "No se pudo obtener la lista de fechas ocupadas.";
        setTakenDatesError(message);
        return { dates: null, error: message };
      }
      setTakenItinerantDates(result.data);
      setTakenDatesError(null);
      return { dates: result.data, error: null };
    } catch {
      const message =
        "No se pudo conectar para verificar las fechas ocupadas. Intente nuevamente.";
      setTakenDatesError(message);
      return { dates: null, error: message };
    } finally {
      setTakenDatesLoading(false);
    }
  }, [onFetchTakenItinerantDates]);

  useEffect(() => {
    if (canSubmitItinerant) {
      void refreshTakenItinerantDates();
    }
  }, [
    canSubmitItinerant,
    refreshSignal,
    refreshTakenItinerantDates,
  ]);

  const setItinerantField = (key: keyof ItinerantForm, value: string) => {
    setItinerantForm((prev) => ({ ...prev, [key]: value }));
    setItinerantErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleItinerantDateChange = (value: string) => {
    setItinerantField("date", value);
    if (value && takenItinerantDates.includes(value)) {
      setItinerantErrors((prev) => ({
        ...prev,
        date: `La fecha ${formatDateDMY(value)} ya tiene un turno itinerante asignado. Seleccione otra fecha.`,
      }));
    }
  };

  const handleItinerantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateItinerant || !canSubmitItinerant) return;

    const errors = validateItinerantForm(itinerantForm);
    if (!errors.date && takenItinerantDates.includes(itinerantForm.date)) {
      errors.date = `La fecha ${formatDateDMY(itinerantForm.date)} no está disponible porque ya tiene un turno itinerante activo.`;
    }
    setItinerantErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setItinerantSubmitting(true);
    setItinerantError(null);
    setItinerantSuccess(null);

    try {
      // Live re-check right before submitting against active appointments.
      // Never submit blind when the availability check fails.
      const liveCheck = await refreshTakenItinerantDates();
      if (!liveCheck.dates || liveCheck.error) {
        setItinerantError(
          liveCheck.error ??
            "No se pudo verificar la disponibilidad en vivo. Intente nuevamente antes de enviar la solicitud."
        );
        return;
      }
      const effectiveTaken = liveCheck.dates;
      if (effectiveTaken.includes(itinerantForm.date)) {
        setItinerantErrors({
          ...errors,
          date: `La fecha ${formatDateDMY(itinerantForm.date)} ya está reservada. Elija otro día.`,
        });
        setItinerantError(
          `Ya existe un turno itinerante activo para la fecha ${formatDateDMY(itinerantForm.date)}. Por favor seleccione otra fecha disponible.`
        );
        return;
      }

      const result = await onCreateItinerant({
        date: itinerantForm.date,
        time: itinerantForm.time,
        full_name: itinerantForm.full_name.trim(),
        calling: itinerantForm.calling.trim(),
        unit: itinerantForm.unit.trim(),
        phone: itinerantForm.phone.trim(),
      });

      if (result.error || !result.data) {
        setItinerantError(
          result.error ?? "No se pudo solicitar el turno itinerante."
        );
        void refreshTakenItinerantDates();
      } else {
        setItinerantSuccess(
          `Solicitud registrada para ${result.data.full_name} el ${formatDateDMY(result.data.date)} a las ${formatTime(result.data.time)}. Estado: Pendiente.`
        );
        setItinerantForm((prev) => ({
          ...emptyItinerantForm,
          unit: defaultUnit || prev.unit,
        }));
        setItinerantErrors({});
        void refreshTakenItinerantDates();
      }
    } catch {
      setItinerantError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setItinerantSubmitting(false);
    }
  };

  if (!canSubmitItinerant) {
    return (
      <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
            <CalendarClock className="h-5 w-5 text-emerald-700" />
            Solicitud de turno itinerante
          </CardTitle>
          <CardDescription>
            Este tipo de turno está disponible para administración, consultores
            y líderes T&HF.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-600">
          <p>
            Para solicitar un turno itinerante debe iniciar sesión con una
            cuenta autorizada. Diríjase a la pestaña{" "}
            <strong className="text-emerald-800">«Administración»</strong> para
            iniciar sesión. Si aún no tiene cuenta, solicítela a la
            administración del Centro de Historia Familiar.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!onCreateItinerant) {
    return (
      <Card className="rounded-2xl border-amber-200 bg-amber-50 shadow-sm">
        <CardContent className="flex items-start gap-3 p-6 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <span>
            La solicitud de turnos itinerantes no está disponible en este
            momento.
          </span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div id="itinerant-request-section" className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
          <CardHeader className="border-b border-slate-100">
            <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
              <CalendarClock className="h-5 w-5 text-emerald-700" />
              Nueva solicitud de turno itinerante
            </CardTitle>
            <CardDescription>
              Seleccione un día disponible y complete los datos para solicitar
              una visita itinerante.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleItinerantSubmit} className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="itinerant-full-name">Nombre completo</Label>
                  <Input
                    id="itinerant-full-name"
                    placeholder="Ej. Juan Pérez"
                    value={itinerantForm.full_name}
                    onChange={(e) =>
                      setItinerantField("full_name", e.target.value)
                    }
                    disabled={itinerantSubmitting}
                  />
                  {itinerantErrors.full_name && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.full_name}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="itinerant-calling">Llamamiento</Label>
                  <Input
                    id="itinerant-calling"
                    placeholder="Ej. Líder T&HF, Consultor"
                    value={itinerantForm.calling}
                    onChange={(e) =>
                      setItinerantField("calling", e.target.value)
                    }
                    disabled={itinerantSubmitting}
                  />
                  {itinerantErrors.calling && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.calling}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="itinerant-unit">Barrio / Rama</Label>
                  <Input
                    id="itinerant-unit"
                    placeholder="Ej. Barrio Posadas Centro"
                    value={itinerantForm.unit}
                    onChange={(e) => setItinerantField("unit", e.target.value)}
                    disabled={itinerantSubmitting}
                  />
                  {itinerantErrors.unit && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.unit}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="itinerant-phone">Teléfono</Label>
                  <Input
                    id="itinerant-phone"
                    type="tel"
                    placeholder="Ej. 376 400-0000"
                    value={itinerantForm.phone}
                    onChange={(e) => setItinerantField("phone", e.target.value)}
                    disabled={itinerantSubmitting}
                  />
                  {itinerantErrors.phone && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="itinerant-date">
                    Día · Próximos sábados
                  </Label>
                  {takenDatesLoading && (
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Verificando fechas disponibles...
                    </span>
                  )}
                </div>

                {takenDatesError && (
                  <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <span>{takenDatesError}</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                      disabled={takenDatesLoading}
                      onClick={() => void refreshTakenItinerantDates()}
                    >
                      Reintentar
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {upcomingSaturdays.map((dateKey) => {
                    const isTaken = takenItinerantDates.includes(dateKey);
                    const isSelected = itinerantForm.date === dateKey;
                    return (
                      <button
                        key={dateKey}
                        type="button"
                        disabled={isTaken || itinerantSubmitting}
                        aria-pressed={isSelected}
                        title={
                          isTaken
                            ? "Fecha no disponible: ya tiene un turno itinerante"
                            : `Seleccionar ${formatDateDMY(dateKey)}`
                        }
                        onClick={() => handleItinerantDateChange(dateKey)}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                          isTaken
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                            : isSelected
                              ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                              : "border-emerald-200 bg-white text-emerald-900 hover:border-emerald-400 hover:bg-emerald-50"
                        }`}
                      >
                        <span
                          className={`text-sm font-semibold ${isTaken ? "line-through" : ""}`}
                        >
                          {formatDateDMY(dateKey)}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            isTaken
                              ? "text-rose-500/90"
                              : isSelected
                                ? "text-emerald-100"
                                : "text-emerald-700"
                          }`}
                        >
                          {isTaken ? "No disponible" : "Disponible"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <Input
                  id="itinerant-date"
                  type="date"
                  value={itinerantForm.date}
                  onChange={(e) => handleItinerantDateChange(e.target.value)}
                  disabled={itinerantSubmitting}
                />
                <p className="text-xs text-slate-500">
                  Fecha seleccionada:{" "}
                  <strong className="text-slate-700">
                    {itinerantForm.date
                      ? formatDateDMY(itinerantForm.date)
                      : "ninguna"}
                  </strong>
                  . Un turno por día: las fechas ocupadas no se pueden
                  seleccionar y las canceladas quedan libres nuevamente.
                </p>
                {itinerantErrors.date && (
                  <p className="text-xs text-rose-600">
                    {itinerantErrors.date}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="itinerant-time">Hora</Label>
                  <Input
                    id="itinerant-time"
                    type="time"
                    value={itinerantForm.time}
                    onChange={(e) => setItinerantField("time", e.target.value)}
                    disabled={itinerantSubmitting}
                  />
                  {itinerantErrors.time && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.time}
                    </p>
                  )}
                </div>
              </div>

              <ErrorMessage message={itinerantError} />
              <SuccessMessage message={itinerantSuccess} />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-500">
                  La solicitud quedará <strong>pendiente</strong> hasta ser
                  confirmada por la administración.
                </p>
                <Button
                  type="submit"
                  className="gap-2 bg-emerald-700 hover:bg-emerald-800"
                  disabled={itinerantSubmitting}
                >
                  {itinerantSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Registrando...
                    </>
                  ) : (
                    <>
                      <CalendarClock className="h-4 w-4" />
                      Registrar solicitud
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-serif text-lg text-slate-800">
              <CalendarClock className="h-5 w-5 text-emerald-700" />
              Sobre los turnos itinerantes
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              Los turnos itinerantes se realizan los sábados (y excepcionalmente
              los domingos).
            </p>
            <p>
              Administración, consultores y líderes T&HF pueden solicitar este
              tipo de turno. La administración es la encargada de confirmarlos.
            </p>
            <p>
              Cada fecha admite un único turno activo. Las fechas marcadas como{" "}
              <strong className="text-rose-600">«No disponible»</strong> ya
              tienen un turno asignado.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
