import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  MessageCircle,
  Phone,
  Save,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import type {
  AppointmentStatus,
  BlockedDate,
  BookingType,
  CdhfAppointment,
  LdsAccountStatus,
  Modality,
} from "@/types/database";
import type {
  CdhfAppointmentInput,
  CdhfAppointmentPublicUpdate,
  CdhfAppointmentsResult,
  CdhfOccupiedSlot,
} from "@/hooks/useCdhfAppointments";
import { getCdhfTimeCardsForDate } from "@/utils/cdhfSlots";
import {
  cdhfSlotKey,
  formatDateDMY,
  getBookedCdhfSlotKeys,
  getCdhfSlotsForDate,
  getUpcomingCdhfDates,
  monthKeyFromDate,
  monthLabel,
  parseLocalDate,
  toLocalDateKey,
} from "@/utils/dates";

interface Props {
  onCreateCdhf: (
    input: CdhfAppointmentInput
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment>>;
  onLookupCdhf: (
    phone: string
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment[]>>;
  onUpdateCdhf: (
    id: string,
    phone: string,
    patch: CdhfAppointmentPublicUpdate
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment>>;
  onCancelCdhf: (
    id: string,
    phone: string,
    reason: string
  ) => Promise<CdhfAppointmentsResult<CdhfAppointment>>;
  bookedAppointments?: CdhfOccupiedSlot[];
  blockedDates?: BlockedDate[];
  onFetchOccupiedSlots?: (
    fromDate?: string,
    toDate?: string
  ) => Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>>;
}

interface CdhfForm {
  date: string;
  time: string;
  modality: Modality;
  full_name: string;
  phone: string;
  ldsAccount: LdsAccountStatus;
  calling: string;
  bookingType: BookingType;
  organization: string;
  people_count: string;
}

type FormErrors = Record<string, string>;

const CDHF_GROUP_ORGANIZATIONS: readonly string[] = [
  "Sociedad de Socorro",
  "Mujeres Jóvenes",
  "Primaria",
  "Cuórum de Élderes",
  "Hombres Jóvenes",
];

const CDHF_MAX_PEOPLE = 5;

const ldsAccountLabels: Record<LdsAccountStatus, string> = {
  yes: "Sí, tengo cuenta",
  no: "No, no tengo cuenta",
  forgot_credentials: "No recuerdo usuario o contraseña",
};

const bookingTypeLabels: Record<BookingType, string> = {
  individual: "Turno individual",
  group: "Turno grupal",
};

const bookingTypeMessageLabels: Record<BookingType, string> = {
  individual: "Individual",
  group: "Grupo",
};

const emptyCdhfForm: CdhfForm = {
  date: "",
  time: "",
  modality: "in_person",
  full_name: "",
  phone: "",
  ldsAccount: "no",
  calling: "",
  bookingType: "individual",
  organization: "",
  people_count: "1",
};

const modalityLabels: Record<Modality, string> = {
  in_person: "Presencial",
  online: "En línea (videollamada)",
};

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

// Tags used by older rows that stored group/LDS extras inside `calling`.
// Only read for backward compatibility; new saves always write dedicated columns.
const LEGACY_GROUP_TAG_REGEX = /\[Grupo:\s*([^\]]+)\]/;
const LEGACY_LDS_FORGOT_TAG = "[LDS: no recuerda usuario o contraseña]";

function parseLegacyCallingTags(rawCalling: string): {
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

function getAppointmentBookingType(appointment: CdhfAppointment): BookingType {
  if (
    appointment.booking_type === "group" ||
    appointment.booking_type === "individual"
  ) {
    return appointment.booking_type;
  }
  const legacy = parseLegacyCallingTags(appointment.calling);
  return legacy.isGroup || appointment.people_count > 1
    ? "group"
    : "individual";
}

function getAppointmentOrganization(
  appointment: CdhfAppointment
): string | null {
  const direct = appointment.organization?.trim();
  if (direct) return direct;
  const legacy = parseLegacyCallingTags(appointment.calling);
  return legacy.organization || null;
}

function getAppointmentLdsStatus(
  appointment: CdhfAppointment
): LdsAccountStatus {
  if (
    appointment.lds_account_status === "yes" ||
    appointment.lds_account_status === "no" ||
    appointment.lds_account_status === "forgot_credentials"
  ) {
    return appointment.lds_account_status;
  }
  if (appointment.has_lds_account) return "yes";
  const legacy = parseLegacyCallingTags(appointment.calling);
  return legacy.hasForgotLdsTag ? "forgot_credentials" : "no";
}

function getAppointmentLdsLabel(appointment: CdhfAppointment): string {
  return ldsAccountLabels[getAppointmentLdsStatus(appointment)];
}

function getAppointmentPeopleCount(appointment: CdhfAppointment): number {
  if (getAppointmentBookingType(appointment) === "individual") return 1;
  const raw = Number(appointment.people_count);
  if (!Number.isFinite(raw)) return 2;
  return Math.min(CDHF_MAX_PEOPLE, Math.max(2, Math.trunc(raw)));
}

function getAppointmentSlotLabel(appointment: CdhfAppointment): string {
  const normalized = formatTime(appointment.time);
  if (!normalized) return "—";
  const card = getCdhfTimeCardsForDate(appointment.date).find(
    (item) => item.value === normalized
  );
  if (!card) return normalized;
  return card.title ? `${card.title} · ${card.label}` : card.label;
}

function formatCdhfSlotWithHs(appointment: CdhfAppointment): string {
  const label = getAppointmentSlotLabel(appointment);
  return label === "—" ? label : `${label} hs`;
}

function normalizeWhatsAppPhone(rawPhone: string): string | null {
  const raw = rawPhone.trim();
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  const explicitInternational =
    raw.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!digits) return null;
  if (!explicitInternational) digits = digits.replace(/^0+/, "");
  if (!digits) return null;

  // Argentina (Estaca Posadas): wa.me requires 54 9 <area code + number>.
  if (digits.startsWith("549")) {
    return digits.length >= 12 && digits.length <= 15 ? digits : null;
  }
  if (digits.startsWith("54") && digits.length === 12) {
    return `549${digits.slice(2)}`;
  }
  if (!explicitInternational) {
    if (digits.length === 10) return `549${digits}`;
    if (digits.length === 11 && digits.startsWith("9")) {
      return `549${digits.slice(1)}`;
    }
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

function buildCdhfPayload(form: CdhfForm): CdhfAppointmentInput {
  const isGroup = form.bookingType === "group";
  return {
    date: form.date,
    time: form.time,
    modality: form.modality,
    full_name: form.full_name.trim(),
    phone: form.phone.trim(),
    has_lds_account: form.ldsAccount === "yes",
    lds_account_status: form.ldsAccount,
    calling: form.calling.trim() || null,
    booking_type: form.bookingType,
    organization: isGroup ? form.organization.trim() || null : null,
    people_count: isGroup ? Number(form.people_count) : 1,
  };
}

function formatTime(time: string): string {
  return time.slice(0, 5);
}

/**
 * Removes the appointment being edited from the occupancy list, both by its
 * real id and by its current date/time when an availability RPC only exposes
 * synthetic "YYYY-MM-DDTHH:MM" slot ids.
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

function weekdayName(weekday: number): string {
  const names = [
    "Domingo",
    "Lunes",
    "Martes",
    "Miércoles",
    "Jueves",
    "Viernes",
    "Sábado",
  ];
  return names[weekday] ?? "";
}

function sortCdhfAppointments(
  appointments: CdhfAppointment[]
): CdhfAppointment[] {
  return [...appointments].sort(
    (a, b) =>
      `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) ||
      a.created_at.localeCompare(b.created_at)
  );
}

function appointmentToCdhfForm(appointment: CdhfAppointment): CdhfForm {
  const legacy = parseLegacyCallingTags(appointment.calling);
  const bookingType = getAppointmentBookingType(appointment);
  return {
    date: appointment.date,
    time: formatTime(appointment.time),
    modality: appointment.modality,
    full_name: appointment.full_name,
    phone: appointment.phone,
    ldsAccount: getAppointmentLdsStatus(appointment),
    calling: legacy.baseCalling,
    bookingType,
    organization: getAppointmentOrganization(appointment) ?? "",
    people_count:
      bookingType === "individual"
        ? "1"
        : String(
            Math.min(CDHF_MAX_PEOPLE, Math.max(2, appointment.people_count))
          ),
  };
}

function buildWhatsAppReceiptMessage(appointment: CdhfAppointment): string {
  const bookingType = getAppointmentBookingType(appointment);
  const organization = getAppointmentOrganization(appointment);
  const lines = [
    "Solicitud de turno CdHF",
    `Nombre: ${appointment.full_name}`,
    `Tipo de turno: ${bookingTypeMessageLabels[bookingType]}`,
  ];
  if (bookingType === "group" && organization) {
    lines.push(`Organización: ${organization}`);
  }
  lines.push(
    `Cuenta LDS: ${getAppointmentLdsLabel(appointment)}`,
    `Día: ${formatDateDMY(appointment.date)}`,
    `Horario: ${formatCdhfSlotWithHs(appointment)}`,
    `Personas: ${getAppointmentPeopleCount(appointment)}`,
    `Estado: ${statusLabels[appointment.status] ?? appointment.status}`,
    `Consulta por teléfono: ${appointment.phone}`,
    "Centro de Historia Familiar · Estaca Posadas"
  );
  return lines.join("\n");
}

function buildWhatsAppReceiptUrl(
  appointment: CdhfAppointment,
  phoneOverride?: string | null
): string {
  const text = encodeURIComponent(buildWhatsAppReceiptMessage(appointment));
  const target = phoneOverride ?? normalizeWhatsAppPhone(appointment.phone);
  return target
    ? `https://wa.me/${target}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

function buildWhatsAppGenericReceiptUrl(appointment: CdhfAppointment): string {
  return `https://wa.me/?text=${encodeURIComponent(
    buildWhatsAppReceiptMessage(appointment)
  )}`;
}

function validateCdhfForm(form: CdhfForm): FormErrors {
  const errors: FormErrors = {};
  if (!form.full_name.trim()) errors.full_name = "Ingrese su nombre.";
  if (!form.phone.trim()) errors.phone = "Ingrese un teléfono de contacto.";
  if (form.bookingType === "group" && !form.organization.trim()) {
    errors.organization = "Seleccione la organización.";
  }

  const isGroup = form.bookingType === "group";
  const peopleCount = isGroup ? Number(form.people_count) : 1;
  if (
    !Number.isInteger(peopleCount) ||
    peopleCount < 1 ||
    (isGroup && (peopleCount < 2 || peopleCount > CDHF_MAX_PEOPLE))
  ) {
    errors.people_count = isGroup
      ? `Seleccione entre 2 y ${CDHF_MAX_PEOPLE} personas.`
      : "Seleccione una cantidad válida de personas.";
  }

  if (!form.date) {
    errors.date = "Seleccione un día.";
  } else if (getCdhfSlotsForDate(form.date).length === 0) {
    errors.date =
      "Los turnos CdHF son solo miércoles, jueves y viernes.";
  }

  if (!form.time) {
    errors.time = "Seleccione un horario disponible.";
  } else if (
    !getCdhfTimeCardsForDate(form.date).some(
      (card) => card.value === form.time.slice(0, 5)
    )
  ) {
    errors.time =
      "El horario seleccionado no corresponde.";
  }
  return errors;
}

/**
 * First selectable CdHF date key. During December, remaining December dates
 * are not offered so availability starts on January 1 of the following year.
 * In every other month it starts today, so past dates roll off automatically.
 */
function getCdhfBookingStartKey(reference: Date = new Date()): string {
  if (reference.getMonth() === 11) {
    return toLocalDateKey(
      new Date(reference.getFullYear() + 1, 0, 1, 0, 0, 0, 0)
    );
  }
  return toLocalDateKey(reference);
}

function groupDatesByMonthLabel(dates: string[]): Array<{
  label: string;
  dates: string[];
}> {
  const groups: Array<{ label: string; dates: string[] }> = [];
  for (const key of dates) {
    const label = monthLabel(monthKeyFromDate(key));
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.dates.push(key);
    } else {
      groups.push({ label, dates: [key] });
    }
  }
  return groups;
}

function CdhfFields({
  idPrefix,
  form,
  errors,
  disabled,
  onPatch,
  knownAppointments,
  blockedDates,
  excludeAppointment,
  availabilityError,
  availabilityLoading,
  onRetryAvailability,
  autoScrollToTimeSlots = false,
}: {
  idPrefix: string;
  form: CdhfForm;
  errors: FormErrors;
  disabled?: boolean;
  onPatch: (patch: Partial<CdhfForm>) => void;
  knownAppointments: CdhfOccupiedSlot[];
  blockedDates: BlockedDate[];
  excludeAppointment?: Pick<CdhfAppointment, "id" | "date" | "time"> | null;
  availabilityError?: string | null;
  availabilityLoading?: boolean;
  onRetryAvailability?: () => void;
  autoScrollToTimeSlots?: boolean;
}) {
  const timeSlotsRef = useRef<HTMLDivElement>(null);
  const bookingStartKey = useMemo(() => getCdhfBookingStartKey(new Date()), []);
  const occupiedKeys = useMemo(
    () =>
      getBookedCdhfSlotKeys(
        omitEditedAppointmentSlots(knownAppointments, excludeAppointment),
        excludeAppointment?.id
      ),
    [knownAppointments, excludeAppointment]
  );
  const blockedDateSet = useMemo(
    () =>
      new Set(
        blockedDates
          .filter((item) => item.scope === "cdhf" || item.scope === "both")
          .map((item) => item.date)
      ),
    [blockedDates]
  );

  const dateKeys = useMemo(() => {
    const upcoming = getUpcomingCdhfDates(12, bookingStartKey);
    if (
      form.date &&
      form.date >= bookingStartKey &&
      getCdhfSlotsForDate(form.date).length > 0 &&
      !upcoming.includes(form.date)
    ) {
      return [...upcoming, form.date].sort((a, b) => a.localeCompare(b));
    }
    return upcoming;
  }, [form.date, bookingStartKey]);
  const dateGroups = useMemo(
    () => groupDatesByMonthLabel(dateKeys),
    [dateKeys]
  );

  const isGroup = form.bookingType === "group";
  const timeCards = getCdhfTimeCardsForDate(form.date);

  const handleBookingTypeChange = (nextType: BookingType) => {
    if (nextType === "individual") {
      onPatch({ bookingType: "individual", people_count: "1" });
      return;
    }
    const currentCount = Number(form.people_count);
    onPatch({
      bookingType: "group",
      organization: form.organization || CDHF_GROUP_ORGANIZATIONS[0],
      people_count:
        Number.isInteger(currentCount) && currentCount >= 2
          ? String(Math.min(CDHF_MAX_PEOPLE, currentCount))
          : "2",
    });
  };

  const handleDateSelect = (dateKey: string) => {
    if (blockedDateSet.has(dateKey)) return;
    const canKeepTime =
      Boolean(form.time) &&
      getCdhfTimeCardsForDate(dateKey).some(
        (card) => card.value === form.time.slice(0, 5)
      ) &&
      !occupiedKeys.has(cdhfSlotKey(dateKey, form.time));
    onPatch({
      date: dateKey,
      time: canKeepTime ? form.time : "",
    });
    if (autoScrollToTimeSlots) {
      window.requestAnimationFrame(() => {
        timeSlotsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
        <Label className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
          <Users className="h-4 w-4 text-emerald-700" />
          Tipo de turno
        </Label>
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Tipo de turno"
        >
          {(
            [
              { value: "individual", label: "Turno individual" },
              { value: "group", label: "Turno grupal" },
            ] as const
          ).map((option) => {
            const checked = form.bookingType === option.value;
            return (
              <label
                key={option.value}
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition focus-within:outline-none focus-within:ring-2 focus-within:ring-forest focus-within:ring-offset-2 ${
                  checked
                    ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                    : "border-line bg-white text-slate-700 hover:border-emerald-300"
                } ${disabled ? "pointer-events-none opacity-60" : ""}`}
              >
                <input
                  type="radio"
                  name={`${idPrefix}-booking-type`}
                  value={option.value}
                  checked={checked}
                  onChange={() => handleBookingTypeChange(option.value)}
                  disabled={disabled}
                  className="h-4 w-4 accent-emerald-700"
                />
                {option.label}
              </label>
            );
          })}
        </div>

        {isGroup ? (
          <div className="grid gap-4 pt-1 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-organization`}>Organización</Label>
              <Select
                value={form.organization}
                onValueChange={(value) => onPatch({ organization: value })}
                disabled={disabled}
              >
                <SelectTrigger id={`${idPrefix}-organization`}>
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
              {errors.organization && (
                <p className="text-sm text-rose-700">{errors.organization}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-people-count`}>
                Cantidad de personas
              </Label>
              <Input
                id={`${idPrefix}-people-count`}
                type="number"
                min={2}
                max={10}
                step={1}
                value={form.people_count}
                onChange={(e) => onPatch({ people_count: e.target.value })}
                disabled={disabled}
              />
              <p className="text-xs text-slate-500">
                Máximo {CDHF_MAX_PEOPLE} personas.
              </p>
              {errors.people_count && (
                <p className="text-sm text-rose-700">{errors.people_count}</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Cantidad de personas: <strong className="text-slate-700">1</strong>{" "}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-full-name`}>Nombre completo</Label>
          <Input
            id={`${idPrefix}-full-name`}
            placeholder="Ej. Juan Pérez"
            value={form.full_name}
            onChange={(e) => onPatch({ full_name: e.target.value })}
            disabled={disabled}
          />
          {errors.full_name && (
            <p className="text-sm text-rose-700">{errors.full_name}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-phone`}>Teléfono de registro</Label>
          <Input
            id={`${idPrefix}-phone`}
            type="tel"
            placeholder="Ej. 376 400-0000"
            value={form.phone}
            onChange={(e) => onPatch({ phone: e.target.value })}
            disabled={disabled}
          />
          {errors.phone && (
            <p className="text-sm text-rose-700">{errors.phone}</p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-modality`}>Modalidad</Label>
        <Select
          value={form.modality}
          onValueChange={(value) =>
            onPatch({ modality: value as Modality })
          }
          disabled={disabled}
        >
          <SelectTrigger id={`${idPrefix}-modality`}>
            <SelectValue placeholder="Seleccione una modalidad" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="in_person">
              {modalityLabels.in_person}
            </SelectItem>
            <SelectItem value="online">{modalityLabels.online}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2.5">
        <Label className="text-sm font-semibold text-emerald-900">
          Cuenta LDS
        </Label>
        <div
          className="space-y-1 rounded-xl border border-line bg-white p-2"
          role="radiogroup"
          aria-label="Cuenta LDS"
        >
          {(Object.keys(ldsAccountLabels) as LdsAccountStatus[]).map(
            (choice) => (
              <label
                key={choice}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2.5 text-sm text-slate-700 transition hover:bg-slate-50 focus-within:bg-slate-50 focus-within:outline-none focus-within:ring-2 focus-within:ring-forest"
              >
                <input
                  type="radio"
                  name={`${idPrefix}-lds-account`}
                  value={choice}
                  checked={form.ldsAccount === choice}
                  onChange={() => onPatch({ ldsAccount: choice })}
                  disabled={disabled}
                  className="h-4 w-4 accent-emerald-700"
                />
                {ldsAccountLabels[choice]}
              </label>
            )
          )}
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <Label className="flex items-center gap-1.5 text-base font-semibold text-emerald-900">
              <CalendarDays className="h-4 w-4 text-emerald-700" />
              Turnos disponibles CdHF
            </Label>
          </div>
          {availabilityLoading && (
            <span
              role="status"
              className="flex items-center gap-1.5 text-xs text-slate-500"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              Verificando disponibilidad de horarios CdHF...
            </span>
          )}
        </div>

        {availabilityError && (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{availabilityError}</span>
            </div>
            {onRetryAvailability && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                disabled={availabilityLoading}
                onClick={onRetryAvailability}
              >
                Reintentar
              </Button>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          {dateGroups.map((group) => (
            <div key={group.label} className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                {group.label}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {group.dates.map((dateKey) => {
                  const local = parseLocalDate(dateKey);
                  const cardsForDay = getCdhfTimeCardsForDate(dateKey);
                  const isBlocked = blockedDateSet.has(dateKey);
                  const isAvailabilityUnknown = Boolean(availabilityError);
                  const isUnavailable =
                    isBlocked ||
                    isAvailabilityUnknown ||
                    cardsForDay.length === 0 ||
                    cardsForDay.every((card) =>
                      occupiedKeys.has(cdhfSlotKey(dateKey, card.value))
                    );
                  const isSelected = form.date === dateKey;
                  return (
                    <button
                      key={dateKey}
                      type="button"
                      disabled={disabled || isUnavailable}
                      aria-pressed={isSelected}
                      onClick={() => handleDateSelect(dateKey)}
                      className={`flex min-h-[68px] flex-col items-start rounded-xl border px-3 py-2 text-left tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 ${
                        isUnavailable
                          ? "cursor-not-allowed border-line bg-unavailable text-unavailable-foreground"
                          : isSelected
                            ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                            : "border-emerald-200 bg-white text-emerald-900 hover:border-emerald-400 hover:bg-emerald-50"
                      }`}
                    >
                      <span
                        className={`text-xs font-semibold ${
                          isUnavailable
                            ? "text-unavailable-foreground"
                            : isSelected
                              ? "text-emerald-100"
                              : "text-emerald-700"
                        }`}
                      >
                        {local ? weekdayName(local.getDay()) : ""}
                      </span>
                      <span
                        className={`text-sm font-bold ${
                          isUnavailable ? "line-through" : ""
                        }`}
                      >
                        {formatDateDMY(dateKey)}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isUnavailable
                            ? "text-rose-700"
                            : isSelected
                              ? "text-emerald-100"
                              : "text-emerald-700"
                        }`}
                      >
                        {isAvailabilityUnknown
                          ? "Sin verificar"
                          : isUnavailable
                            ? "No disponible"
                            : "Disponible"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {errors.date && (
          <div className="border-t border-line pt-3">
            <p className="text-sm text-rose-700">{errors.date}</p>
          </div>
        )}
      </div>

      <div
        ref={timeSlotsRef}
        className="scroll-mt-4 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
            <Clock className="h-4 w-4 text-emerald-700" />
            Horarios del CdHF
          </Label>
        </div>
        {!form.date ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-500">
              Seleccione una fecha
            </p>
          ) : blockedDateSet.has(form.date) ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              Esta fecha está bloqueada por coordinación. Seleccione otra
              fecha disponible.
            </p>
          ) : timeCards.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              La fecha actual del registro ({formatDateDMY(form.date)}) no está
              entre los días habilitados. Seleccione una fecha.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              {timeCards.map((card) => {
                const isTaken =
                  blockedDateSet.has(form.date) ||
                  Boolean(availabilityError) ||
                  occupiedKeys.has(cdhfSlotKey(form.date, card.value));
                const isSelected = form.time === card.value;
                return (
                  <button
                    key={card.value}
                    type="button"
                    disabled={disabled || isTaken}
                    aria-pressed={isSelected}
                    onClick={() => onPatch({ time: card.value })}
                    className={`flex min-h-[68px] flex-col items-center rounded-xl border px-3 py-3 tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 ${
                      isTaken
                        ? "cursor-not-allowed border-line bg-unavailable text-unavailable-foreground"
                        : isSelected
                          ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                          : "border-emerald-300 bg-white text-emerald-900 hover:border-emerald-500 hover:bg-emerald-50"
                    }`}
                  >
                    <span className="text-sm font-semibold">
                      {card.title ? `${card.title} · ${card.label}` : card.label}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isTaken
                          ? "text-rose-700"
                          : isSelected
                            ? "text-emerald-100"
                            : "text-emerald-700"
                      }`}
                    >
                      {availabilityError
                        ? "Sin verificar"
                        : isTaken
                          ? "No disponible"
                          : "Disponible"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {errors.time && (
            <p className="text-sm text-rose-700">{errors.time}</p>
          )}
      </div>
    </div>
  );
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

export default function RequestForm({
  onCreateCdhf,
  onLookupCdhf,
  onUpdateCdhf,
  onCancelCdhf,
  bookedAppointments = [],
  blockedDates = [],
  onFetchOccupiedSlots,
}: Props) {
  const [activeTab, setActiveTab] = useState("cdhf");
  const availabilityRange = useMemo(() => {
    const startKey = getCdhfBookingStartKey(new Date());
    const upcoming = getUpcomingCdhfDates(12, startKey);
    return {
      from: startKey,
      to: upcoming[upcoming.length - 1] ?? startKey,
    };
  }, []);
  const [fetchedOccupiedSlots, setFetchedOccupiedSlots] = useState<
    CdhfOccupiedSlot[]
  >([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<string | null>(
    null
  );

  const refreshAvailability = useCallback(
    async (
      fromDate: string = availabilityRange.from,
      toDate: string = availabilityRange.to
    ): Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>> => {
      if (!onFetchOccupiedSlots) {
        return { data: [], error: null };
      }
      setAvailabilityLoading(true);
      try {
        const result = await onFetchOccupiedSlots(fromDate, toDate);
        if (result.error || !result.data) {
          const message =
            result.error ??
            "No se pudo verificar la disponibilidad de horarios CdHF. Intente nuevamente.";
          setAvailabilityError(message);
          return { data: null, error: message };
        }
        setFetchedOccupiedSlots((prev) => {
          const byId = new Map(prev.map((item) => [item.id, item]));
          for (const item of prev) {
            if (item.date >= fromDate && item.date <= toDate) {
              byId.delete(item.id);
            }
          }
          for (const item of result.data ?? []) {
            if (item.status !== "cancelled") byId.set(item.id, item);
          }
          return Array.from(byId.values());
        });
        setAvailabilityError(null);
        return { data: result.data, error: null };
      } catch {
        const message =
          "No se pudo conectar para verificar la disponibilidad de horarios CdHF. Intente nuevamente.";
        setAvailabilityError(message);
        return { data: null, error: message };
      } finally {
        setAvailabilityLoading(false);
      }
    },
    [availabilityRange.from, availabilityRange.to, onFetchOccupiedSlots]
  );

  useEffect(() => {
    if (!onFetchOccupiedSlots) return;
    void refreshAvailability();
  }, [onFetchOccupiedSlots, refreshAvailability]);

  // Public CdHF request
  const [cdhfForm, setCdhfForm] = useState<CdhfForm>(emptyCdhfForm);
  const [cdhfErrors, setCdhfErrors] = useState<FormErrors>({});
  const [cdhfSubmitting, setCdhfSubmitting] = useState(false);
  const [cdhfError, setCdhfError] = useState<string | null>(null);
  const [createdCdhf, setCreatedCdhf] = useState<CdhfAppointment | null>(null);

  // Manage CdHF appointments by registered phone
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupAttempted, setLookupAttempted] = useState(false);
  const [managedAppointments, setManagedAppointments] = useState<
    CdhfAppointment[]
  >([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [manageForm, setManageForm] = useState<CdhfForm>(emptyCdhfForm);
  const [manageErrors, setManageErrors] = useState<FormErrors>({});
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Appointments created/updated in this browser session (keeps occupancy fresh
  // even for anonymous visitors who cannot SELECT cdhf_appointments via RLS).
  const [localBookedAppointments, setLocalBookedAppointments] = useState<
    CdhfAppointment[]
  >([]);

  const upsertLocalBooked = (row: CdhfAppointment) => {
    setLocalBookedAppointments((prev) => [
      ...prev.filter((item) => item.id !== row.id),
      row,
    ]);
  };

  const knownAppointments = useMemo(() => {
    const byId = new Map<string, CdhfOccupiedSlot>();
    for (const item of bookedAppointments) byId.set(item.id, item);
    for (const item of fetchedOccupiedSlots) byId.set(item.id, item);
    for (const item of managedAppointments) byId.set(item.id, item);
    for (const item of localBookedAppointments) byId.set(item.id, item);
    return Array.from(byId.values());
  }, [
    bookedAppointments,
    fetchedOccupiedSlots,
    managedAppointments,
    localBookedAppointments,
  ]);

  const blockedDateSet = useMemo(
    () =>
      new Set(
        blockedDates
          .filter((item) => item.scope === "cdhf" || item.scope === "both")
          .map((item) => item.date)
      ),
    [blockedDates]
  );

  const findDateTimeErrors = (
    form: CdhfForm,
    excludeAppointment?: Pick<CdhfAppointment, "id" | "date" | "time"> | null
  ): FormErrors => {
    const extra: FormErrors = {};
    if (!form.date || !form.time) return extra;
    if (blockedDateSet.has(form.date)) {
      extra.date = "La fecha seleccionada está bloqueada. Elija otra fecha.";
    } else {
      const occupied = getBookedCdhfSlotKeys(
        omitEditedAppointmentSlots(knownAppointments, excludeAppointment),
        excludeAppointment?.id
      );
      if (occupied.has(cdhfSlotKey(form.date, form.time))) {
        extra.time = "Este horario está reservado (Ocupado). Elija otro horario.";
      }
    }
    return extra;
  };

  const patchCdhfForm = (patch: Partial<CdhfForm>) => {
    setCdhfForm((prev) => ({ ...prev, ...patch }));
    setCdhfErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      if ("date" in patch) delete next.time;
      return next;
    });
  };

  const patchManageForm = (patch: Partial<CdhfForm>) => {
    setManageForm((prev) => ({ ...prev, ...patch }));
    setManageErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key];
      if ("date" in patch) delete next.time;
      return next;
    });
  };

  const handleCdhfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = {
      ...validateCdhfForm(cdhfForm),
      ...findDateTimeErrors(cdhfForm),
    };
    if (availabilityError) {
      errors.date =
        availabilityError ??
        "No se pudo verificar la disponibilidad de horarios CdHF.";
    }
    setCdhfErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setCdhfSubmitting(true);
    setCdhfError(null);
    setCreatedCdhf(null);

    try {
      // Live re-check right before submitting (same reliability rule as
      // itinerant booking): never submit blind if availability can't be read.
      if (onFetchOccupiedSlots) {
        const liveCheck = await refreshAvailability(
          cdhfForm.date,
          cdhfForm.date
        );
        if (!liveCheck.data || liveCheck.error) {
          const message =
            liveCheck.error ??
            "No se pudo verificar la disponibilidad en vivo. Intente nuevamente antes de enviar la solicitud.";
          setCdhfError(message);
          setCdhfErrors((prev) => ({
            ...prev,
            date: message,
          }));
          return;
        }
        const liveOccupied = getBookedCdhfSlotKeys([
          ...knownAppointments,
          ...liveCheck.data,
        ]);
        if (liveOccupied.has(cdhfSlotKey(cdhfForm.date, cdhfForm.time))) {
          const message =
            "Ese horario acaba de ser reservado o está ocupado. Elija otro horario.";
          setCdhfError(message);
          setCdhfErrors((prev) => ({ ...prev, time: message }));
          return;
        }
      }

      const result = await onCreateCdhf(buildCdhfPayload(cdhfForm));

      if (result.error || !result.data) {
        setCdhfError(result.error ?? "No se pudo registrar la solicitud.");
      } else {
        upsertLocalBooked(result.data);
        setCreatedCdhf(result.data);
        setCdhfForm(emptyCdhfForm);
        setCdhfErrors({});
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {
      setCdhfError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setCdhfSubmitting(false);
    }
  };

  const lookupByPhone = async (phoneValue: string) => {
    const phone = phoneValue.trim();
    if (!phone) {
      setLookupError("Ingrese su número de teléfono.");
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    setUpdateError(null);
    setUpdateSuccess(null);
    setCancelError(null);
    setEditingId(null);
    setCancellingId(null);
    setCancelReason("");

    try {
      const result = await onLookupCdhf(phone);
      if (result.error || !result.data) {
        setManagedAppointments([]);
        setLookupError(
          result.error ?? "No se pudieron consultar las citas."
        );
      } else {
        setManagedAppointments(sortCdhfAppointments(result.data));
        setLookupPhone(phone);
        setManageErrors({});
      }
    } catch {
      setManagedAppointments([]);
      setLookupError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setLookupLoading(false);
      setLookupAttempted(true);
    }
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void lookupByPhone(lookupPhone);
  };

  const applyManagedUpdate = (updated: CdhfAppointment) => {
    setManagedAppointments((prev) =>
      sortCdhfAppointments(
        prev.map((item) => (item.id === updated.id ? updated : item))
      )
    );
  };

  const startEditing = (appointment: CdhfAppointment) => {
    setEditingId(appointment.id);
    setCancellingId(null);
    setManageForm(appointmentToCdhfForm(appointment));
    setManageErrors({});
    setUpdateError(null);
    setCancelError(null);
    setUpdateSuccess(null);
    setCancelReason("");
  };

  const stopEditing = () => {
    if (updateLoading) return;
    setEditingId(null);
    setManageErrors({});
    setUpdateError(null);
  };

  const startCancelling = (appointment: CdhfAppointment) => {
    setCancellingId(appointment.id);
    setEditingId(null);
    setCancelReason("");
    setCancelError(null);
    setUpdateError(null);
    setUpdateSuccess(null);
  };

  const stopCancelling = () => {
    if (cancelLoading) return;
    setCancellingId(null);
    setCancelReason("");
    setCancelError(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const appointment = managedAppointments.find(
      (item) => item.id === editingId
    );
    if (!appointment) return;

    const errors = {
      ...validateCdhfForm(manageForm),
      ...findDateTimeErrors(manageForm, appointment),
    };
    if (availabilityError) {
      errors.date =
        availabilityError ??
        "No se pudo verificar la disponibilidad de horarios CdHF.";
    }
    setManageErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setUpdateLoading(true);
    setUpdateError(null);
    setUpdateSuccess(null);

    try {
      if (onFetchOccupiedSlots) {
        const liveCheck = await refreshAvailability(
          manageForm.date,
          manageForm.date
        );
        if (!liveCheck.data || liveCheck.error) {
          const message =
            liveCheck.error ??
            "No se pudo verificar la disponibilidad en vivo. Intente nuevamente antes de guardar los cambios.";
          setUpdateError(message);
          setManageErrors((prev) => ({ ...prev, date: message }));
          return;
        }
        const liveOccupied = getBookedCdhfSlotKeys(
          omitEditedAppointmentSlots(
            [...knownAppointments, ...liveCheck.data],
            appointment
          ),
          appointment.id
        );
        if (liveOccupied.has(cdhfSlotKey(manageForm.date, manageForm.time))) {
          const message =
            "Ese horario ya está ocupado por otra cita. Elija otro horario.";
          setUpdateError(message);
          setManageErrors((prev) => ({ ...prev, time: message }));
          return;
        }
      }

      const result = await onUpdateCdhf(
        appointment.id,
        appointment.phone,
        buildCdhfPayload(manageForm)
      );

      if (result.error || !result.data) {
        setUpdateError(result.error ?? "No se pudo actualizar el turno.");
      } else {
        const updated = result.data;
        const phoneChanged =
          updated.phone.trim() !== appointment.phone.trim();
        const previousTime = formatTime(appointment.time);
        const updatedTime = formatTime(updated.time);
        const hasMovedSlot =
          updated.date !== appointment.date ||
          updatedTime !== previousTime;

        // Free the previous slot immediately in local state (including
        // synthetic availability rows from public RPCs) and keep the updated
        // appointment occupied in its new slot.
        setFetchedOccupiedSlots((prev) =>
          prev.filter((slot) => {
            if (slot.id === appointment.id || slot.id === updated.id) {
              return false;
            }
            if (slot.id !== `${slot.date}T${formatTime(slot.time)}`) {
              return true;
            }
            const isPreviousSlot =
              slot.date === appointment.date &&
              formatTime(slot.time) === previousTime;
            const isUpdatedSlot =
              slot.date === updated.date &&
              formatTime(slot.time) === updatedTime;
            return !(isPreviousSlot || isUpdatedSlot);
          })
        );
        upsertLocalBooked(updated);
        applyManagedUpdate(updated);
        setEditingId(null);
        setManageErrors({});
        if (hasMovedSlot) {
          const affectedDates = Array.from(
            new Set([appointment.date, updated.date].filter(Boolean))
          );
          await Promise.all(
            affectedDates.map((date) => refreshAvailability(date, date))
          );
        }
        setUpdateSuccess(
          phoneChanged
            ? "Turno actualizado correctamente. Use el nuevo teléfono para futuras consultas."
            : "Turno actualizada correctamente."
        );
      }
    } catch {
      setUpdateError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setUpdateLoading(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    const appointment = managedAppointments.find(
      (item) => item.id === cancellingId
    );
    if (!appointment) return;

    const reason = cancelReason.trim();
    if (!reason) {
      setCancelError("Debe indicar el motivo de cancelación.");
      return;
    }

    setCancelLoading(true);
    setCancelError(null);
    setUpdateSuccess(null);

    try {
      const result = await onCancelCdhf(
        appointment.id,
        appointment.phone,
        reason
      );

      if (result.error || !result.data) {
        setCancelError(result.error ?? "No se pudo cancelar el turno.");
      } else {
        upsertLocalBooked(result.data);
        applyManagedUpdate(result.data);
        setCancellingId(null);
        setCancelReason("");
        setUpdateSuccess("El turno fue cancelado correctamente.");
      }
    } catch {
      setCancelError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setCancelLoading(false);
    }
  };

  const createdWhatsAppPhone = createdCdhf
    ? normalizeWhatsAppPhone(createdCdhf.phone)
    : null;
  const createdWhatsAppDirectUrl = createdCdhf
    ? buildWhatsAppReceiptUrl(createdCdhf, createdWhatsAppPhone)
    : null;
  const createdWhatsAppGenericUrl = createdCdhf
    ? buildWhatsAppGenericReceiptUrl(createdCdhf)
    : null;
  const showDirectWhatsAppPrimary = Boolean(createdWhatsAppPhone);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="mx-auto mb-6 grid h-auto w-full max-w-2xl grid-cols-2 rounded-xl bg-white p-1 shadow-sm ring-1 ring-line">
        <TabsTrigger
          value="cdhf"
          className="h-11 gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:px-4"
        >
          <CalendarPlus className="h-4 w-4 shrink-0" />
          <span className="truncate">Solicitar turno</span>
        </TabsTrigger>
        <TabsTrigger
          value="manage"
          className="h-11 gap-2 rounded-lg px-3 text-sm font-semibold data-[state=active]:bg-forest data-[state=active]:text-white sm:h-10 sm:px-4"
        >
          <Phone className="h-4 w-4 shrink-0" />
          <span className="truncate">Consultar turno</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="cdhf">
        <div className="mx-auto w-full max-w-2xl space-y-6">
            {createdCdhf && (
              <Card className="rounded-2xl border-emerald-300 bg-emerald-50 shadow-md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                    <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                    ¡Solicitud registrada!
                  </CardTitle>
                  <CardDescription className="text-emerald-800">
                    Su turno del CdHF quedó pendiente de confirmación.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-sm text-slate-700 tabular-nums sm:grid-cols-2">
                    <p>
                      <span className="text-slate-500">Nombre: </span>
                      <strong className="text-slate-800">
                        {createdCdhf.full_name}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Día: </span>
                      <strong className="text-slate-800">
                        {formatDateDMY(createdCdhf.date)}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Horario: </span>
                      <strong className="text-slate-800">
                        {formatCdhfSlotWithHs(createdCdhf)}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Modalidad: </span>
                      <strong className="text-slate-800">
                        {modalityLabels[createdCdhf.modality]}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Tipo de cita: </span>
                      <strong className="text-slate-800">
                        {bookingTypeLabels[getAppointmentBookingType(createdCdhf)]}
                      </strong>
                    </p>
                    {getAppointmentBookingType(createdCdhf) === "group" &&
                      getAppointmentOrganization(createdCdhf) && (
                        <p>
                          <span className="text-slate-500">Organización: </span>
                          <strong className="text-slate-800">
                            {getAppointmentOrganization(createdCdhf)}
                          </strong>
                        </p>
                      )}
                    <p>
                      <span className="text-slate-500">Personas: </span>
                      <strong className="text-slate-800">
                        {getAppointmentPeopleCount(createdCdhf)}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Cuenta LDS: </span>
                      <strong className="text-slate-800">
                        {getAppointmentLdsLabel(createdCdhf)}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Estado: </span>
                      <strong className="text-slate-800">
                        {statusLabels[createdCdhf.status] ??
                          createdCdhf.status}
                      </strong>
                    </p>
                  </div>
                  <p className="text-sm text-emerald-900">
                    Su turno quedó registrado como <strong>pendiente</strong> de
                    confirmación. Para consultar, modificar o cancelar su turno,
                    ingrese su número de teléfono en «Consultar turno».
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {showDirectWhatsAppPrimary && createdWhatsAppDirectUrl && (
                      <a
                        href={createdWhatsAppDirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({
                          className:
                            "gap-2",
                        })}
                      >
                        <MessageCircle className="h-4 w-4" />
                        Enviar por WhatsApp
                      </a>
                    )}
                    {createdWhatsAppGenericUrl && (
                      <a
                        href={createdWhatsAppGenericUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({
                          variant: showDirectWhatsAppPrimary
                            ? "outline"
                            : "default",
                          className: showDirectWhatsAppPrimary
                            ? "gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                            : "gap-2",
                        })}
                      >
                        <MessageCircle className="h-4 w-4" />
                        {showDirectWhatsAppPrimary
                          ? "Compartir con otro contacto"
                          : "Compartir por WhatsApp"}
                      </a>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      className="gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                      onClick={() => {
                        setLookupPhone(createdCdhf.phone);
                        setActiveTab("manage");
                        void lookupByPhone(createdCdhf.phone);
                      }}
                    >
                      <Phone className="h-4 w-4" />
                      Consultar citas
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="rounded-2xl border-line bg-white shadow-md">
              <CardHeader className="border-b border-line">
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <CalendarPlus className="h-5 w-5 text-emerald-700" />
                  Solicitar turno
                </CardTitle>
                <CardDescription>
                  Atención presencial o por videollamada.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleCdhfSubmit} className="space-y-6">
                  <CdhfFields
                    idPrefix="cdhf"
                    form={cdhfForm}
                    errors={cdhfErrors}
                    disabled={cdhfSubmitting}
                    onPatch={patchCdhfForm}
                    knownAppointments={knownAppointments}
                    blockedDates={blockedDates}
                    availabilityError={availabilityError}
                    availabilityLoading={availabilityLoading}
                    onRetryAvailability={
                      onFetchOccupiedSlots
                        ? () => void refreshAvailability()
                        : undefined
                    }
                    autoScrollToTimeSlots
                  />

                  <ErrorMessage message={cdhfError} />

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-slate-500">
                      La solicitud quedará <strong>pendiente</strong> hasta ser
                      confirmada por un coordinador.
                    </p>
                    <Button
                      type="submit"
                      className="gap-2"
                      disabled={cdhfSubmitting}
                    >
                      {cdhfSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Registrando...
                        </>
                      ) : (
                        <>
                          <CalendarPlus className="h-4 w-4" />
                          Registrar solicitud
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
        </div>
      </TabsContent>

      <TabsContent value="manage">
        <div className="mx-auto w-full max-w-2xl space-y-6">
            <Card className="rounded-2xl border-line bg-white shadow-md">
              <CardHeader className="border-b border-line">
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <Phone className="h-5 w-5 text-emerald-700" />
                  Mis turnos
                </CardTitle>
                <CardDescription>
                  Consulte, reprograme o cancele sus turnos con el número de teléfono de registro.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleLookup} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="manage-phone">Teléfono de registro</Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="manage-phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="Ej. 376 412-3456"
                        value={lookupPhone}
                        onChange={(e) => setLookupPhone(e.target.value)}
                        disabled={lookupLoading}
                      />
                      <Button
                        type="submit"
                        className="gap-2"
                        disabled={lookupLoading}
                      >
                        {lookupLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Buscando...
                          </>
                        ) : (
                          <>
                            <Search className="h-4 w-4" />
                            Buscar turnos
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                  <ErrorMessage message={lookupError} />
                </form>
              </CardContent>
            </Card>

            {lookupLoading ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500 shadow-sm">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                Buscando citas...
              </div>
            ) : lookupAttempted && !lookupError && managedAppointments.length === 0 ? (
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                <CardContent className="flex flex-col items-center gap-2 p-8 text-center text-sm text-slate-600">
                  <Search className="h-8 w-8 text-slate-500" />
                  <p className="font-medium">
                    No se encontraron turnos para ese teléfono.
                  </p>
                  <p className="text-sm text-slate-500">
                    Verifique el número ingresado e intente nuevamente.
                  </p>
                </CardContent>
              </Card>
            ) : managedAppointments.length > 0 ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-bold text-emerald-900">
                    Turnos encontrados
                  </h2>
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-50 text-emerald-800"
                  >
                    {managedAppointments.length} cita(s)
                  </Badge>
                </div>

                <SuccessMessage message={updateSuccess} />

                {managedAppointments.map((appointment) => {
                  const isEditing = editingId === appointment.id;
                  const isCancelling = cancellingId === appointment.id;
                  const isCancelled = appointment.status === "cancelled";

                  return (
                    <Card
                      key={appointment.id}
                      className="rounded-2xl border-line bg-white shadow-md"
                    >
                      <CardHeader className="border-b border-line">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="font-serif text-xl tabular-nums text-emerald-900">
                              {formatDateDMY(appointment.date)} ·{" "}
                              {formatTime(appointment.time)} hs
                            </CardTitle>
                            <CardDescription className="mt-1">
                              {appointment.full_name} ·{" "}
                              {modalityLabels[appointment.modality]}
                            </CardDescription>
                          </div>
                          <Badge
                            variant="outline"
                            className={statusStyles[appointment.status]}
                          >
                            {statusLabels[appointment.status]}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4 pt-6">
                        <div className="grid gap-3 text-sm tabular-nums sm:grid-cols-2">
                          <p>
                            <span className="text-slate-500">Nombre: </span>
                            <span className="font-medium text-slate-800">
                              {appointment.full_name}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Fecha: </span>
                            <span className="font-medium text-slate-800">
                              {formatDateDMY(appointment.date)}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Horario: </span>
                            <span className="font-medium text-slate-800">
                              {formatCdhfSlotWithHs(appointment)}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Modalidad: </span>
                            <span className="font-medium text-slate-800">
                              {modalityLabels[appointment.modality]}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Tipo de cita: </span>
                            <span className="font-medium text-slate-800">
                              {bookingTypeLabels[getAppointmentBookingType(appointment)]}
                            </span>
                          </p>
                          {getAppointmentBookingType(appointment) === "group" &&
                            getAppointmentOrganization(appointment) && (
                              <p>
                                <span className="text-slate-500">
                                  Organización:{" "}
                                </span>
                                <span className="font-medium text-slate-800">
                                  {getAppointmentOrganization(appointment)}
                                </span>
                              </p>
                            )}
                          <p>
                            <span className="text-slate-500">Personas: </span>
                            <span className="font-medium text-slate-800">
                              {getAppointmentPeopleCount(appointment)}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Cuenta LDS: </span>
                            <span className="font-medium text-slate-800">
                              {getAppointmentLdsLabel(appointment)}
                            </span>
                          </p>
                        </div>

                        {isCancelled && (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                            <p className="font-semibold">Turno cancelado</p>
                            <p className="mt-1">
                              Motivo:{" "}
                              {appointment.cancellation_reason ??
                                "Sin motivo registrado."}
                            </p>
                          </div>
                        )}

                        {!isCancelled && !isEditing && !isCancelling && (
                          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                            <Button
                              type="button"
                              variant="outline"
                              className="gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                              onClick={() => startEditing(appointment)}
                            >
                              <Edit3 className="h-4 w-4" />
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="gap-2 border-rose-300 text-rose-700 hover:bg-rose-50"
                              onClick={() => startCancelling(appointment)}
                            >
                              <XCircle className="h-4 w-4" />
                              Cancelar turno
                            </Button>
                          </div>
                        )}

                        {isEditing && (
                          <div className="border-t border-slate-100 pt-5">
                            <form onSubmit={handleUpdate} className="space-y-5">
                              <div>
                                <h3 className="flex items-center gap-2 font-serif text-lg font-bold text-emerald-900">
                                  <Edit3 className="h-5 w-5 text-emerald-700" />
                                  Modificar turno
                                </h3>
                                <p className="mt-1 text-sm text-slate-600">
                                  Actualice los datos de su turno y guarde los cambios.
                                </p>
                              </div>
                              <CdhfFields
                                idPrefix={`manage-${appointment.id}`}
                                form={manageForm}
                                errors={manageErrors}
                                disabled={updateLoading}
                                onPatch={patchManageForm}
                                knownAppointments={knownAppointments}
                                blockedDates={blockedDates}
                                excludeAppointment={appointment}
                                availabilityError={availabilityError}
                                availabilityLoading={availabilityLoading}
                                onRetryAvailability={
                                  onFetchOccupiedSlots
                                    ? () => void refreshAvailability()
                                    : undefined
                                }
                              />
                              <ErrorMessage message={updateError} />
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="submit"
                                  className="gap-2"
                                  disabled={updateLoading}
                                >
                                  {updateLoading ? (
                                    <>
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                      Guardando...
                                    </>
                                  ) : (
                                    <>
                                      <Save className="h-4 w-4" />
                                      Guardar cambios
                                    </>
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={stopEditing}
                                  disabled={updateLoading}
                                >
                                  Cancelar edición
                                </Button>
                              </div>
                            </form>
                          </div>
                        )}

                        {isCancelling && (
                          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                            <form onSubmit={handleCancel} className="space-y-4">
                              <div>
                                <h3 className="flex items-center gap-2 font-serif text-lg font-bold text-rose-900">
                                  <XCircle className="h-5 w-5 text-rose-700" />
                                  Cancelar turno
                                </h3>
                                <p className="mt-1 text-sm text-rose-800">
                                  Indique el motivo de cancelación
                                </p>
                              </div>
                              <div className="space-y-2">
                                <Label
                                  htmlFor={`cancel-reason-${appointment.id}`}
                                >
                                  Motivo
                                </Label>
                                <Textarea
                                  id={`cancel-reason-${appointment.id}`}
                                  placeholder="Ej. No podré asistir."
                                  value={cancelReason}
                                  onChange={(e) =>
                                    setCancelReason(e.target.value)
                                  }
                                  rows={3}
                                  disabled={cancelLoading}
                                />
                              </div>
                              <ErrorMessage message={cancelError} />
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="submit"
                                  className="gap-2"
                                  variant="destructive"
                                  disabled={cancelLoading}
                                >
                                  {cancelLoading ? (
                                    <>
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                      Cancelando...
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-4 w-4" />
                                      Confirmar cancelación
                                    </>
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={stopCancelling}
                                  disabled={cancelLoading}
                                >
                                  Volver
                                </Button>
                              </div>
                            </form>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : null}
        </div>
      </TabsContent>
    </Tabs>
  );
}
