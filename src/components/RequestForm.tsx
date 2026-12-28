import { useCallback, useEffect, useState } from "react";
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
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Edit3,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Save,
  Search,
  User,
  XCircle,
} from "lucide-react";
import type {
  AppointmentStatus,
  CdhfAppointment,
  ItinerantAppointment,
  Modality,
} from "@/types/database";
import type {
  CdhfAppointmentInput,
  CdhfAppointmentPublicUpdate,
  CdhfAppointmentsResult,
} from "@/hooks/useCdhfAppointments";
import type {
  ItinerantAppointmentInput,
  ItinerantAppointmentsResult,
} from "@/hooks/useItinerantAppointments";
import { formatDateDMY, getUpcomingSaturdays } from "@/utils/dates";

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
  onCreateItinerant?: (
    input: ItinerantAppointmentInput
  ) => Promise<ItinerantAppointmentsResult<ItinerantAppointment>>;
  onFetchTakenItinerantDates?: (
    fromDate?: string,
    toDate?: string
  ) => Promise<ItinerantAppointmentsResult<string[]>>;
  canRequestItinerant?: boolean;
  isAdmin?: boolean;
  initialTab?: string;
}

interface CdhfForm {
  date: string;
  time: string;
  modality: Modality;
  full_name: string;
  phone: string;
  has_lds_account: boolean;
  calling: string;
  people_count: string;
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

const emptyCdhfForm: CdhfForm = {
  date: "",
  time: "",
  modality: "in_person",
  full_name: "",
  phone: "",
  has_lds_account: false,
  calling: "",
  people_count: "1",
};

const emptyItinerantForm: ItinerantForm = {
  date: "",
  time: "",
  full_name: "",
  calling: "",
  unit: "",
  phone: "",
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

function formatTime(time: string): string {
  return time.slice(0, 5);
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
  return {
    date: appointment.date,
    time: formatTime(appointment.time),
    modality: appointment.modality,
    full_name: appointment.full_name,
    phone: appointment.phone,
    has_lds_account: appointment.has_lds_account,
    calling: appointment.calling,
    people_count: String(appointment.people_count),
  };
}

function buildWhatsAppReceiptUrl(appointment: CdhfAppointment): string {
  const text = [
    "Comprobante de solicitud de cita CdHF",
    `Nombre: ${appointment.full_name}`,
    `Día: ${formatDateDMY(appointment.date)}`,
    `Hora: ${formatTime(appointment.time)} hs`,
    `Modalidad: ${modalityLabels[appointment.modality]}`,
    "Centro de Historia Familiar · Estaca Posadas",
  ].join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function validateCdhfForm(form: CdhfForm): FormErrors {
  const errors: FormErrors = {};
  if (!form.full_name.trim()) errors.full_name = "Ingrese el nombre.";
  if (!form.phone.trim()) errors.phone = "Ingrese un teléfono de contacto.";
  if (!form.calling.trim()) errors.calling = "Ingrese el llamamiento.";
  const peopleCount = Number(form.people_count);
  if (!Number.isInteger(peopleCount) || peopleCount < 1) {
    errors.people_count = "Ingrese una cantidad válida de personas.";
  }
  if (!form.date) errors.date = "Seleccione un día.";
  if (!form.time) errors.time = "Seleccione una hora.";
  return errors;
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

function CdhfFields({
  idPrefix,
  form,
  errors,
  disabled,
  onChange,
}: {
  idPrefix: string;
  form: CdhfForm;
  errors: FormErrors;
  disabled?: boolean;
  onChange: (key: keyof CdhfForm, value: string | boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-full-name`}>Nombre completo</Label>
          <Input
            id={`${idPrefix}-full-name`}
            placeholder="Ej. Juan Pérez"
            value={form.full_name}
            onChange={(e) => onChange("full_name", e.target.value)}
            disabled={disabled}
          />
          {errors.full_name && (
            <p className="text-xs text-rose-600">{errors.full_name}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-phone`}>Teléfono</Label>
          <Input
            id={`${idPrefix}-phone`}
            type="tel"
            placeholder="Ej. 376 400-0000"
            value={form.phone}
            onChange={(e) => onChange("phone", e.target.value)}
            disabled={disabled}
          />
          {errors.phone && (
            <p className="text-xs text-rose-600">{errors.phone}</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-calling`}>Llamamiento</Label>
          <Input
            id={`${idPrefix}-calling`}
            placeholder="Ej. Élder, Consultor de templo"
            value={form.calling}
            onChange={(e) => onChange("calling", e.target.value)}
            disabled={disabled}
          />
          {errors.calling && (
            <p className="text-xs text-rose-600">{errors.calling}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-people-count`}>Cantidad de personas</Label>
          <Input
            id={`${idPrefix}-people-count`}
            type="number"
            min={1}
            step={1}
            value={form.people_count}
            onChange={(e) => onChange("people_count", e.target.value)}
            disabled={disabled}
          />
          {errors.people_count && (
            <p className="text-xs text-rose-600">{errors.people_count}</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-date`}>Día</Label>
          <Input
            id={`${idPrefix}-date`}
            type="date"
            value={form.date}
            onChange={(e) => onChange("date", e.target.value)}
            disabled={disabled}
          />
          {errors.date && (
            <p className="text-xs text-rose-600">{errors.date}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-time`}>Hora</Label>
          <Input
            id={`${idPrefix}-time`}
            type="time"
            value={form.time}
            onChange={(e) => onChange("time", e.target.value)}
            disabled={disabled}
          />
          {errors.time && (
            <p className="text-xs text-rose-600">{errors.time}</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-modality`}>Modalidad</Label>
          <Select
            value={form.modality}
            onValueChange={(value) => onChange("modality", value)}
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
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-lds`}>Cuenta LDS</Label>
          <label className="flex h-10 items-center gap-3 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700">
            <input
              id={`${idPrefix}-lds`}
              type="checkbox"
              checked={form.has_lds_account}
              onChange={(e) => onChange("has_lds_account", e.target.checked)}
              disabled={disabled}
              className="h-4 w-4 accent-emerald-700"
            />
            Sí, tengo cuenta LDS
          </label>
        </div>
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
  onCreateItinerant,
  onFetchTakenItinerantDates,
  canRequestItinerant = false,
  isAdmin = false,
  initialTab = "cdhf",
}: Props) {
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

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

  // Itinerant request
  const [itinerantForm, setItinerantForm] =
    useState<ItinerantForm>(emptyItinerantForm);
  const [itinerantErrors, setItinerantErrors] = useState<FormErrors>({});
  const [itinerantSubmitting, setItinerantSubmitting] = useState(false);
  const [itinerantError, setItinerantError] = useState<string | null>(null);
  const [itinerantSuccess, setItinerantSuccess] = useState<string | null>(null);
  const [takenItinerantDates, setTakenItinerantDates] = useState<string[]>([]);
  const [takenDatesLoading, setTakenDatesLoading] = useState(false);
  const [upcomingSaturdays] = useState(() => getUpcomingSaturdays(12));

  const canSubmitItinerant =
    Boolean(onCreateItinerant) && (canRequestItinerant || isAdmin);

  const refreshTakenItinerantDates = useCallback(async (): Promise<
    string[] | null
  > => {
    if (!onFetchTakenItinerantDates) return null;
    setTakenDatesLoading(true);
    try {
      const result = await onFetchTakenItinerantDates();
      if (result.error || !result.data) return null;
      setTakenItinerantDates(result.data);
      return result.data;
    } finally {
      setTakenDatesLoading(false);
    }
  }, [onFetchTakenItinerantDates]);

  useEffect(() => {
    if (activeTab === "itinerant" && canSubmitItinerant) {
      void refreshTakenItinerantDates();
    }
  }, [activeTab, canSubmitItinerant, refreshTakenItinerantDates]);

  const setCdhfField = (key: keyof CdhfForm, value: string | boolean) => {
    setCdhfForm((prev) => ({ ...prev, [key]: value }));
    setCdhfErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setManageField = (key: keyof CdhfForm, value: string | boolean) => {
    setManageForm((prev) => ({ ...prev, [key]: value }));
    setManageErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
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

  const handleItinerantDateChange = (value: string) => {
    setItinerantField("date", value);
    if (value && takenItinerantDates.includes(value)) {
      setItinerantErrors((prev) => ({
        ...prev,
        date: `La fecha ${formatDateDMY(value)} ya tiene un turno itinerante asignado. Seleccione otra fecha.`,
      }));
    }
  };

  const handleCdhfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateCdhfForm(cdhfForm);
    setCdhfErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setCdhfSubmitting(true);
    setCdhfError(null);
    setCreatedCdhf(null);

    try {
      const result = await onCreateCdhf({
        date: cdhfForm.date,
        time: cdhfForm.time,
        modality: cdhfForm.modality,
        full_name: cdhfForm.full_name.trim(),
        phone: cdhfForm.phone.trim(),
        has_lds_account: cdhfForm.has_lds_account,
        calling: cdhfForm.calling.trim(),
        people_count: Number(cdhfForm.people_count),
      });

      if (result.error || !result.data) {
        setCdhfError(result.error ?? "No se pudo registrar la solicitud.");
      } else {
        setCreatedCdhf(result.data);
        setCdhfForm(emptyCdhfForm);
        setCdhfErrors({});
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

    const errors = validateCdhfForm(manageForm);
    setManageErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setUpdateLoading(true);
    setUpdateError(null);
    setUpdateSuccess(null);

    try {
      const result = await onUpdateCdhf(appointment.id, appointment.phone, {
        date: manageForm.date,
        time: manageForm.time,
        modality: manageForm.modality,
        full_name: manageForm.full_name.trim(),
        phone: manageForm.phone.trim(),
        has_lds_account: manageForm.has_lds_account,
        calling: manageForm.calling.trim(),
        people_count: Number(manageForm.people_count),
      });

      if (result.error || !result.data) {
        setUpdateError(result.error ?? "No se pudo actualizar la cita.");
      } else {
        const phoneChanged =
          result.data.phone.trim() !== appointment.phone.trim();
        applyManagedUpdate(result.data);
        setEditingId(null);
        setManageErrors({});
        setUpdateSuccess(
          phoneChanged
            ? "Cita actualizada correctamente. Use el nuevo teléfono para futuras consultas."
            : "Cita actualizada correctamente."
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
        setCancelError(result.error ?? "No se pudo cancelar la cita.");
      } else {
        applyManagedUpdate(result.data);
        setCancellingId(null);
        setCancelReason("");
        setUpdateSuccess("La cita fue cancelada correctamente.");
      }
    } catch {
      setCancelError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setCancelLoading(false);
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
      const freshTaken = await refreshTakenItinerantDates();
      const effectiveTaken = freshTaken ?? takenItinerantDates;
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
        setItinerantForm(emptyItinerantForm);
        setItinerantErrors({});
        void refreshTakenItinerantDates();
      }
    } catch {
      setItinerantError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setItinerantSubmitting(false);
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="mb-6 h-auto flex-wrap justify-start gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
        <TabsTrigger
          value="cdhf"
          className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
        >
          <CalendarPlus className="h-4 w-4" />
          Solicitar CdHF
        </TabsTrigger>
        <TabsTrigger
          value="manage"
          className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
        >
          <Phone className="h-4 w-4" />
          Gestionar mi cita
        </TabsTrigger>
        <TabsTrigger
          value="itinerant"
          className="h-10 gap-2 rounded-lg px-4 text-sm font-semibold data-[state=active]:bg-emerald-700 data-[state=active]:text-white"
        >
          <CalendarClock className="h-4 w-4" />
          Turno itinerante
        </TabsTrigger>
      </TabsList>

      <TabsContent value="cdhf">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {createdCdhf && (
              <Card className="rounded-2xl border-emerald-300 bg-emerald-50 shadow-md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                    <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                    ¡Solicitud registrada!
                  </CardTitle>
                  <CardDescription className="text-emerald-800/80">
                    Su cita de CdHF quedó pendiente de confirmación.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-sm text-slate-700 sm:grid-cols-2">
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
                      <span className="text-slate-500">Hora: </span>
                      <strong className="text-slate-800">
                        {formatTime(createdCdhf.time)} hs
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Modalidad: </span>
                      <strong className="text-slate-800">
                        {modalityLabels[createdCdhf.modality]}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Personas: </span>
                      <strong className="text-slate-800">
                        {createdCdhf.people_count}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Llamamiento: </span>
                      <strong className="text-slate-800">
                        {createdCdhf.calling}
                      </strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Cuenta LDS: </span>
                      <strong className="text-slate-800">
                        {createdCdhf.has_lds_account ? "Sí" : "No"}
                      </strong>
                    </p>
                  </div>
                  <p className="text-sm text-emerald-900/80">
                    Su cita quedó registrada como <strong>pendiente</strong> de
                    confirmación. Para consultar, modificar o cancelar su cita,
                    ingrese su número de teléfono en «Gestionar mi cita».
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <a
                      href={buildWhatsAppReceiptUrl(createdCdhf)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({
                        variant: "outline",
                        className:
                          "gap-2 border-emerald-300 text-emerald-800 hover:bg-emerald-100",
                      })}
                    >
                      <MessageCircle className="h-4 w-4" />
                      Guardar comprobante en WhatsApp
                    </a>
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
                      Consultar mis citas
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
              <CardHeader className="border-b border-slate-100">
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <CalendarPlus className="h-5 w-5 text-emerald-700" />
                  Nueva solicitud de cita CdHF
                </CardTitle>
                <CardDescription>
                  Complete los datos para reservar una cita en el Centro de
                  Historia Familiar.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleCdhfSubmit} className="space-y-6">
                  <CdhfFields
                    idPrefix="cdhf"
                    form={cdhfForm}
                    errors={cdhfErrors}
                    disabled={cdhfSubmitting}
                    onChange={setCdhfField}
                  />

                  <ErrorMessage message={cdhfError} />

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-slate-500">
                      La solicitud quedará <strong>pendiente</strong> hasta ser
                      confirmada por el administrador.
                    </p>
                    <Button
                      type="submit"
                      className="gap-2 bg-emerald-700 hover:bg-emerald-800"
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

          <div className="space-y-6">
            <Card className="rounded-2xl border-amber-200 bg-amber-50 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-serif text-lg text-amber-900">
                  <MapPin className="h-5 w-5 text-amber-700" />
                  Centro de Historia Familiar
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
                <p>· Modalidad presencial o en línea.</p>
                <p>· Nombre, teléfono y llamamiento.</p>
                <p>· Si cuenta con cuenta LDS y cuántas personas asistirán.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="manage">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
              <CardHeader className="border-b border-slate-100">
                <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                  <Phone className="h-5 w-5 text-emerald-700" />
                  Gestionar mis citas CdHF
                </CardTitle>
                <CardDescription>
                  Ingrese el número de teléfono con el que registró su cita
                  para consultar, modificar o cancelar sus citas.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleLookup} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="manage-phone">Teléfono registrado</Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="manage-phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="Ej. 376 400-0000"
                        value={lookupPhone}
                        onChange={(e) => setLookupPhone(e.target.value)}
                        disabled={lookupLoading}
                      />
                      <Button
                        type="submit"
                        className="gap-2 bg-emerald-700 hover:bg-emerald-800"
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
                            Buscar citas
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
                Buscando citas con ese teléfono...
              </div>
            ) : lookupAttempted && !lookupError && managedAppointments.length === 0 ? (
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
                <CardContent className="flex flex-col items-center gap-2 p-8 text-center text-sm text-slate-600">
                  <Search className="h-8 w-8 text-slate-400" />
                  <p className="font-medium">
                    No se encontraron citas CdHF para ese teléfono.
                  </p>
                  <p className="text-xs text-slate-400">
                    Verifique el número ingresado e intente nuevamente.
                  </p>
                </CardContent>
              </Card>
            ) : managedAppointments.length > 0 ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif text-xl font-bold text-emerald-900">
                    Citas encontradas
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
                      className="rounded-2xl border-emerald-900/10 bg-white shadow-md"
                    >
                      <CardHeader className="border-b border-slate-100">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <CardTitle className="font-serif text-xl text-emerald-900">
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
                        <div className="grid gap-3 text-sm sm:grid-cols-2">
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
                            <span className="text-slate-500">Hora: </span>
                            <span className="font-medium text-slate-800">
                              {formatTime(appointment.time)} hs
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Modalidad: </span>
                            <span className="font-medium text-slate-800">
                              {modalityLabels[appointment.modality]}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Personas: </span>
                            <span className="font-medium text-slate-800">
                              {appointment.people_count}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Llamamiento: </span>
                            <span className="font-medium text-slate-800">
                              {appointment.calling}
                            </span>
                          </p>
                          <p>
                            <span className="text-slate-500">Cuenta LDS: </span>
                            <span className="font-medium text-slate-800">
                              {appointment.has_lds_account ? "Sí" : "No"}
                            </span>
                          </p>
                        </div>

                        {isCancelled && (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                            <p className="font-semibold">Cita cancelada</p>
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
                              Cancelar cita
                            </Button>
                          </div>
                        )}

                        {isEditing && (
                          <div className="border-t border-slate-100 pt-5">
                            <form onSubmit={handleUpdate} className="space-y-5">
                              <div>
                                <h3 className="flex items-center gap-2 font-serif text-lg font-bold text-emerald-900">
                                  <Edit3 className="h-5 w-5 text-emerald-700" />
                                  Modificar cita
                                </h3>
                                <p className="mt-1 text-sm text-slate-500">
                                  Actualice los datos de su cita y guarde los
                                  cambios.
                                </p>
                              </div>
                              <CdhfFields
                                idPrefix={`manage-${appointment.id}`}
                                form={manageForm}
                                errors={manageErrors}
                                disabled={updateLoading}
                                onChange={setManageField}
                              />
                              <ErrorMessage message={updateError} />
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="submit"
                                  className="gap-2 bg-emerald-700 hover:bg-emerald-800"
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
                                  Cancelar cita
                                </h3>
                                <p className="mt-1 text-sm text-rose-800/80">
                                  Indique el motivo de cancelación para
                                  confirmar.
                                </p>
                              </div>
                              <div className="space-y-2">
                                <Label
                                  htmlFor={`cancel-reason-${appointment.id}`}
                                >
                                  Motivo de cancelación
                                </Label>
                                <Textarea
                                  id={`cancel-reason-${appointment.id}`}
                                  placeholder="Ej. No podré asistir ese día"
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
                                  className="gap-2 bg-rose-600 text-white hover:bg-rose-700"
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

          <div className="space-y-6">
            <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 font-serif text-lg text-slate-800">
                  <Phone className="h-5 w-5 text-emerald-700" />
                  Sobre la gestión por teléfono
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-600">
                <p>
                  Puede consultar sus citas CdHF con el mismo número de teléfono
                  que ingresó al solicitarlas. No necesita recordar ningún
                  código.
                </p>
                <p>
                  Desde aquí puede modificar los datos de una cita activa o
                  cancelarla indicando el motivo.
                </p>
                <p>
                  Las citas canceladas se conservan con su motivo registrado.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="itinerant">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {!canSubmitItinerant ? (
              <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                    <User className="h-5 w-5 text-emerald-700" />
                    Solicitud de turno itinerante
                  </CardTitle>
                  <CardDescription>
                    Este tipo de turno está disponible para consultores y
                    líderes T&HF.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-slate-600">
                  <p>
                    Para solicitar un turno itinerante debe iniciar sesión con
                    una cuenta de consultor o líder T&HF. Diríjase a la pestaña{" "}
                    <strong className="text-emerald-800">«Administración»</strong>{" "}
                    para iniciar sesión. Si aún no tiene cuenta, solicítela a
                    la administración del Centro de Historia Familiar.
                  </p>
                </CardContent>
              </Card>
            ) : !onCreateItinerant ? (
              <Card className="rounded-2xl border-amber-200 bg-amber-50 shadow-sm">
                <CardContent className="flex items-start gap-3 p-6 text-sm text-amber-900">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <span>
                    La solicitud de turnos itinerantes no está disponible en
                    este momento.
                  </span>
                </CardContent>
              </Card>
            ) : (
              <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
                <CardHeader className="border-b border-slate-100">
                  <CardTitle className="flex items-center gap-2 font-serif text-xl text-emerald-900">
                    <CalendarClock className="h-5 w-5 text-emerald-700" />
                    Nueva solicitud de turno itinerante
                  </CardTitle>
                  <CardDescription>
                    Complete los datos para solicitar una visita itinerante.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <form onSubmit={handleItinerantSubmit} className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="itinerant-full-name">
                          Nombre completo
                        </Label>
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
                          onChange={(e) =>
                            setItinerantField("unit", e.target.value)
                          }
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
                          onChange={(e) =>
                            setItinerantField("phone", e.target.value)
                          }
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
                        <Label htmlFor="itinerant-date">Día</Label>
                        {takenDatesLoading && (
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Verificando fechas disponibles...
                          </span>
                        )}
                      </div>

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
                              onClick={() =>
                                handleItinerantDateChange(dateKey)
                              }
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
                        onChange={(e) =>
                          handleItinerantDateChange(e.target.value)
                        }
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
                          onChange={(e) =>
                            setItinerantField("time", e.target.value)
                          }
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
                        La solicitud quedará <strong>pendiente</strong> hasta
                        ser confirmada por el administrador.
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
            )}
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
                  Los turnos itinerantes se realizan los sábados (y
                  excepcionalmente los domingos).
                </p>
                <p>
                  Los consultores y líderes T&HF pueden solicitar este tipo de
                  turno. La administración es la encargada de confirmarlos.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
