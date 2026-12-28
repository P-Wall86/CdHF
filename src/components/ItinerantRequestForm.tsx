import { useCallback, useEffect, useMemo, useState } from "react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  Snowflake,
  Sun,
} from "lucide-react";
import type { ItinerantAppointment } from "@/types/database";
import type {
  ItinerantAppointmentInput,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";
import {
  formatDateDMY,
  getActiveQuarter,
  getItinerantDaysInQuarter,
  getItinerantSeason,
  getItinerantSeasonLabel,
  getItinerantSlotsForDate,
  getQuarterByOffset,
  isItinerantTimeValidForDate,
  parseLocalDate,
  toLocalDateKey,
} from "@/utils/dates";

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

function getItinerantDateError(
  dateKey: string,
  allowExceptionalSundays: boolean,
  todayKey: string,
  selectableDates: string[]
): string | null {
  if (!dateKey) return "Seleccione una fecha de las tarjetas del trimestre.";
  const local = parseLocalDate(dateKey);
  if (!local) {
    return "La fecha seleccionada no es válida. Elija una tarjeta del trimestre.";
  }
  if (dateKey < todayKey) {
    return "La fecha seleccionada ya pasó. Elija una tarjeta con fecha futura.";
  }
  const weekday = local.getDay(); // 0 = domingo, 6 = sábado (hora local)
  if (weekday === 0 && !allowExceptionalSundays) {
    return "Los domingos solo se permiten de forma excepcional. Active la opción «Habilitar domingo excepcional» para continuar.";
  }
  if (weekday !== 6 && weekday !== 0) {
    return "Los turnos itinerantes se realizan los sábados (y domingos únicamente de forma excepcional). No se aplican los días entre semana del CdHF.";
  }
  if (!selectableDates.includes(dateKey)) {
    return "La fecha elegida no está entre las tarjetas disponibles del trimestre mostrado. Seleccione una de las tarjetas visibles.";
  }
  return null;
}

function validateItinerantForm(
  form: ItinerantForm,
  allowExceptionalSundays: boolean,
  todayKey: string,
  selectableDates: string[]
): FormErrors {
  const errors: FormErrors = {};
  const dateError = getItinerantDateError(
    form.date,
    allowExceptionalSundays,
    todayKey,
    selectableDates
  );
  if (dateError) errors.date = dateError;
  if (!form.time) {
    errors.time = "Seleccione uno de los horarios de temporada disponibles.";
  } else if (!isItinerantTimeValidForDate(form.date, form.time)) {
    errors.time =
      "El horario seleccionado no corresponde a la temporada de la fecha elegida. Seleccione un horario válido.";
  }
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
  const [todayKey, setTodayKey] = useState(() => toLocalDateKey(new Date()));
  const [quarterOffset, setQuarterOffset] = useState<0 | 1>(0);
  const [allowExceptionalSundays, setAllowExceptionalSundays] = useState(false);

  const canSubmitItinerant =
    Boolean(onCreateItinerant) && (canRequestItinerant || isAdmin);

  // Keep local "today" fresh so the active quarter advances automatically when
  // the calendar quarter ends, even if the page stays open.
  useEffect(() => {
    const syncToday = () => {
      const nextKey = toLocalDateKey(new Date());
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    const intervalId = window.setInterval(syncToday, 60_000);
    window.addEventListener("focus", syncToday);
    document.addEventListener("visibilitychange", syncToday);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", syncToday);
      document.removeEventListener("visibilitychange", syncToday);
    };
  }, []);

  const activeQuarter = useMemo(
    () => getActiveQuarter(parseLocalDate(todayKey) ?? new Date()),
    [todayKey]
  );
  const nextQuarter = useMemo(
    () => getQuarterByOffset(1, parseLocalDate(todayKey) ?? new Date()),
    [todayKey]
  );
  const displayedQuarter = quarterOffset === 0 ? activeQuarter : nextQuarter;

  const quarterDays = useMemo(
    () =>
      getItinerantDaysInQuarter(displayedQuarter, {
        includeSundays: allowExceptionalSundays,
        fromDateKey: todayKey,
      }),
    [displayedQuarter, allowExceptionalSundays, todayKey]
  );
  const selectableCardDates = useMemo(
    () => [...quarterDays.saturdays, ...quarterDays.sundays],
    [quarterDays]
  );

  const selectedSeason = getItinerantSeason(itinerantForm.date);
  const seasonalSlots = getItinerantSlotsForDate(itinerantForm.date);
  const seasonRangeLabel = seasonalSlots[0]
    ? `${seasonalSlots[0].startTime} - ${seasonalSlots[0].endTime}`
    : "";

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

  const clearFieldErrors = (keys: string[]) => {
    setItinerantErrors((prev) => {
      if (!keys.some((key) => prev[key])) return prev;
      const next = { ...prev };
      keys.forEach((key) => delete next[key]);
      return next;
    });
  };

  const setItinerantField = (key: keyof ItinerantForm, value: string) => {
    setItinerantForm((prev) => ({ ...prev, [key]: value }));
    setItinerantErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleQuarterOffsetChange = (nextOffset: 0 | 1) => {
    setQuarterOffset(nextOffset);
    // `date` stays strictly driven by a card of the displayed quarter.
    if (itinerantForm.date) {
      setItinerantForm((prev) => ({ ...prev, date: "" }));
      clearFieldErrors(["date"]);
    }
  };

  const handleItinerantDateChange = (value: string) => {
    if (!value || !selectableCardDates.includes(value)) return;
    setItinerantForm((prev) => {
      const next = { ...prev, date: value };
      // Reset the time when the new date belongs to a season with different
      // itinerant slots (never carry a summer hour into a winter date).
      if (next.time && !isItinerantTimeValidForDate(value, next.time)) {
        next.time = "";
      }
      return next;
    });
    clearFieldErrors(["date", "time"]);
    if (value && takenItinerantDates.includes(value)) {
      setItinerantErrors((prev) => ({
        ...prev,
        date: `La fecha ${formatDateDMY(value)} ya tiene un turno itinerante asignado. Seleccione otra fecha.`,
      }));
    }
  };

  const handleToggleExceptionalSundays = (checked: boolean) => {
    setAllowExceptionalSundays(checked);
    if (!checked) {
      const selectedLocal = parseLocalDate(itinerantForm.date);
      if (selectedLocal && selectedLocal.getDay() === 0) {
        setItinerantForm((prev) => ({ ...prev, date: "" }));
      }
      clearFieldErrors(["date"]);
    }
  };

  const handleItinerantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateItinerant || !canSubmitItinerant) return;

    const errors = validateItinerantForm(
      itinerantForm,
      allowExceptionalSundays,
      todayKey,
      selectableCardDates
    );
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
        setAllowExceptionalSundays(false);
        setItinerantErrors({});
        void refreshTakenItinerantDates();
      }
    } catch {
      setItinerantError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setItinerantSubmitting(false);
    }
  };

  const renderDayButton = (dateKey: string) => {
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
              Seleccione un sábado disponible del trimestre (o un domingo
              excepcional habilitado) y el horario según la temporada.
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

              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <Label className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                      <CalendarDays className="h-4 w-4 text-emerald-700" />
                      Disponibilidad por trimestre
                    </Label>
                    <p className="text-xs text-slate-600">
                      Trimestre mostrado:{" "}
                      <strong className="font-semibold text-emerald-800">
                        {quarterDays.label}
                      </strong>{" "}
                      ({displayedQuarter.year})
                      {quarterOffset === 1 && (
                        <span className="ml-2 inline-flex rounded-md bg-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-800">
                          Vista anticipada
                        </span>
                      )}
                    </p>
                  </div>
                  {takenDatesLoading && (
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Verificando fechas disponibles...
                    </span>
                  )}
                </div>

                <div
                  className="grid gap-2 sm:grid-cols-2"
                  role="group"
                  aria-label="Selector de trimestre"
                >
                  <button
                    type="button"
                    aria-pressed={quarterOffset === 0}
                    onClick={() => handleQuarterOffsetChange(0)}
                    disabled={itinerantSubmitting}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                      quarterOffset === 0
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                        : "border-emerald-200 bg-white text-emerald-900 hover:border-emerald-400 hover:bg-emerald-50"
                    }`}
                  >
                    <span className="text-xs font-semibold uppercase tracking-wide opacity-90">
                      Trimestre actual
                    </span>
                    <span className="text-sm font-semibold">
                      {activeQuarter.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={quarterOffset === 1}
                    onClick={() => handleQuarterOffsetChange(1)}
                    disabled={itinerantSubmitting}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition ${
                      quarterOffset === 1
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                        : "border-teal-200 bg-white text-teal-900 hover:border-teal-400 hover:bg-teal-50"
                    }`}
                  >
                    <span className="text-xs font-semibold uppercase tracking-wide opacity-90">
                      Ver siguiente trimestre
                    </span>
                    <span className="text-sm font-semibold">
                      {nextQuarter.label}
                    </span>
                  </button>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                  <input
                    id="itinerant-sundays-toggle"
                    type="checkbox"
                    checked={allowExceptionalSundays}
                    onChange={(e) =>
                      handleToggleExceptionalSundays(e.target.checked)
                    }
                    disabled={itinerantSubmitting}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
                  />
                  <div className="space-y-0.5">
                    <Label
                      htmlFor="itinerant-sundays-toggle"
                      className="cursor-pointer text-sm font-medium text-amber-950"
                    >
                      Habilitar domingo excepcional (opcional)
                    </Label>
                    <p className="text-xs text-amber-900/80">
                      Por defecto solo se ofrecen sábados. Active esta opción
                      únicamente para solicitar un domingo de forma excepcional.
                    </p>
                  </div>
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

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Sábados · {quarterDays.label}
                  </p>
                  {quarterDays.saturdays.length === 0 ? (
                    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                      <span>
                        {quarterOffset === 0
                          ? `No quedan sábados disponibles en ${activeQuarter.label}. Puede consultar el siguiente trimestre.`
                          : `No se encontraron sábados en ${displayedQuarter.label}.`}
                      </span>
                      {quarterOffset === 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="shrink-0 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                          onClick={() => handleQuarterOffsetChange(1)}
                        >
                          Ver {nextQuarter.label}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                      {quarterDays.saturdays.map(renderDayButton)}
                    </div>
                  )}
                </div>

                {allowExceptionalSundays && (
                  <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                      Domingos (excepcionalmente) · {quarterDays.label}
                    </p>
                    {quarterDays.sundays.length === 0 ? (
                      <p className="text-xs text-slate-600">
                        No quedan domingos disponibles en este trimestre.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {quarterDays.sundays.map(renderDayButton)}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5 border-t border-slate-200 pt-3">
                  <p className="text-xs text-slate-500">
                    Fecha seleccionada:{" "}
                    <strong className="text-slate-700">
                      {itinerantForm.date
                        ? formatDateDMY(itinerantForm.date)
                        : "ninguna (elija una tarjeta)"}
                    </strong>
                    . Solo puede seleccionar sábados desde las tarjetas (o
                    domingos cuando la opción excepcional está habilitada). Un
                    turno por día: las fechas ocupadas no se pueden seleccionar
                    y las canceladas quedan libres nuevamente.
                  </p>
                  {itinerantErrors.date && (
                    <p className="text-xs text-rose-600">
                      {itinerantErrors.date}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label
                    htmlFor="itinerant-time"
                    className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900"
                  >
                    <Clock className="h-4 w-4 text-emerald-700" />
                    Horario itinerante
                  </Label>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                    {selectedSeason === "winter" ? (
                      <Snowflake className="h-3.5 w-3.5" />
                    ) : (
                      <Sun className="h-3.5 w-3.5" />
                    )}
                    {getItinerantSeasonLabel(selectedSeason)} ·{" "}
                    {seasonRangeLabel}
                  </span>
                </div>
                <Select
                  value={itinerantForm.time}
                  onValueChange={(value) =>
                    setItinerantField("time", value)
                  }
                  disabled={itinerantSubmitting}
                >
                  <SelectTrigger id="itinerant-time" className="bg-white">
                    <SelectValue placeholder="Seleccione el horario según la temporada" />
                  </SelectTrigger>
                  <SelectContent>
                    {seasonalSlots.map((slot) => (
                      <SelectItem key={slot.value} value={slot.value}>
                        {slot.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-slate-500">
                  {selectedSeason === "winter"
                    ? "Invierno (21/06 al 21/09): horario itinerante de 16:00 a 18:00 (turno a las 16:00)."
                    : selectedSeason === "autumn"
                      ? "Otoño (21/03 al 20/06): horario estándar itinerante de 17:00 a 19:00 (turno a las 17:00)."
                      : selectedSeason === "spring"
                        ? "Primavera (22/09 al 20/12): horario estándar itinerante de 17:00 a 19:00 (turno a las 17:00)."
                        : "Verano (21/12 al 20/03): horario itinerante de 17:00 a 19:00 (turno a las 17:00)."}{" "}
                  Al cambiar la fecha a otra temporada, el horario se valida o
                  reinicia automáticamente. No se usan los horarios entre semana
                  del CdHF.
                </p>
                {itinerantErrors.time && (
                  <p className="text-xs text-rose-600">
                    {itinerantErrors.time}
                  </p>
                )}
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
              Los turnos itinerantes se realizan los <strong>sábados</strong> y,
              únicamente de forma excepcional, los <strong>domingos</strong>{" "}
              cuando active la opción correspondiente.
            </p>
            <p>
              Las fechas se agrupan por trimestre calendario (
              <span className="text-xs">enero-febrero-marzo</span>,{" "}
              <span className="text-xs">abril-mayo-junio</span>,{" "}
              <span className="text-xs">julio-agosto-septiembre</span>,{" "}
              <span className="text-xs">octubre-noviembre-diciembre</span>) y
              pasan automáticamente al trimestre vigente. Puede adelantarse al
              siguiente trimestre con el selector.
            </p>
            <div className="space-y-1.5 rounded-xl border border-teal-100 bg-teal-50/60 p-3 text-xs text-teal-900">
              <p className="font-semibold">Horarios según temporada:</p>
              <p>Verano (21/12–20/03): 17:00 - 19:00 (turno a las 17:00)</p>
              <p>Otoño (21/03–20/06): 17:00 - 19:00 (turno a las 17:00)</p>
              <p>Invierno (21/06–21/09): 16:00 - 18:00 (turno a las 16:00)</p>
              <p>Primavera (22/09–20/12): 17:00 - 19:00 (turno a las 17:00)</p>
            </div>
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
