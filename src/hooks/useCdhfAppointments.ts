import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { currentMonthKey, monthKeyFromDate } from "@/utils/dates";
import type {
  AppointmentStatus,
  BookingType,
  CdhfAppointment,
  Database,
  LdsAccountStatus,
} from "@/types/database";

type Tables = Database["public"]["Tables"];
type CdhfTable = Tables["cdhf_appointments"];

type Flatten<T> = { [K in keyof T]: T[K] };
type Modality = Database["public"]["Enums"]["modality_type"];
type CdhfAppointmentRow = Flatten<CdhfAppointment>;

type CdhfRpcFunctions = {
  create_cdhf_appointment: {
    Args: {
      p_date: string;
      p_time: string;
      p_modality: Modality;
      p_full_name: string;
      p_phone: string;
      p_has_lds_account: boolean;
      p_calling: string;
      p_people_count: number;
    };
    Returns: CdhfAppointmentRow;
  };
  get_cdhf_appointments_by_phone: {
    Args: {
      p_phone: string;
    };
    Returns: CdhfAppointmentRow[];
  };
  update_cdhf_appointment_by_id: {
    Args: {
      p_id: string;
      p_phone: string;
      p_date: string | null;
      p_time: string | null;
      p_modality: Modality | null;
      p_full_name: string | null;
      p_new_phone: string | null;
      p_has_lds_account: boolean | null;
      p_calling: string | null;
      p_people_count: number | null;
      p_booking_type?: BookingType | null;
      p_organization?: string | null;
      p_lds_account_status?: LdsAccountStatus | null;
    };
    Returns: CdhfAppointmentRow | null;
  };
  cancel_cdhf_appointment_by_id: {
    Args: {
      p_id: string;
      p_phone: string;
      p_reason: string;
    };
    Returns: CdhfAppointmentRow | null;
  };
  get_taken_cdhf_slots: {
    Args: {
      p_from: string | null;
      p_to: string | null;
    };
    Returns: Array<{
      date: string;
      time: string;
      status?: string | null;
    }>;
  };
};

// The row interfaces in src/types/database.ts lack index signatures, so they
// do not satisfy supabase-js's GenericTable constraint directly. Flattening
// them into mapped types keeps full table typing on the client.
type CompatibleDatabase = {
  public: {
    Tables: {
      [K in keyof Tables]: {
        Row: Flatten<Tables[K]["Row"]>;
        Insert: Flatten<Tables[K]["Insert"]>;
        Update: Flatten<Tables[K]["Update"]>;
        Relationships: Tables[K]["Relationships"];
      };
    };
    Views: { [_ in never]: never };
    Functions: CdhfRpcFunctions;
    Enums: Database["public"]["Enums"];
    CompositeTypes: { [_ in never]: never };
  };
};

const db = supabase as unknown as SupabaseClient<CompatibleDatabase>;

export type CdhfAppointmentInput = Omit<
  CdhfTable["Insert"],
  "id" | "status" | "management_code" | "cancellation_reason" | "created_at"
>;
export type CdhfAppointmentUpdate = Omit<
  CdhfTable["Update"],
  "id" | "management_code" | "created_at"
>;
export type CdhfAppointmentPublicUpdate = Omit<
  CdhfAppointmentUpdate,
  "status" | "cancellation_reason"
>;

/**
 * Minimal CdHF appointment shape needed by availability cards. Keeping this
 * separate from the full row lets public visitors use safe availability data
 * (date/time/status only) without exposing personal appointment fields.
 */
export interface CdhfOccupiedSlot {
  id: string;
  date: string;
  time: string;
  status: AppointmentStatus;
}

export interface CdhfAppointmentsResult<T> {
  data: T | null;
  error: string | null;
}

function translateError(error: unknown, fallback: string): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const rawMessage =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : error &&
            typeof error === "object" &&
            "message" in error &&
            typeof (error as { message?: unknown }).message === "string"
          ? (error as { message: string }).message
          : "";

  const message = rawMessage.toLowerCase();

  if (
    code === "23505" ||
    message.includes("duplicate key") ||
    message.includes("unique constraint")
  ) {
    return "Ya existe un registro con esos datos.";
  }
  if (
    code === "42501" ||
    message.includes("row-level security") ||
    message.includes("permission denied")
  ) {
    return "No tiene permisos para realizar esta acción.";
  }
  if (code === "23503" || message.includes("foreign key")) {
    return "El registro está vinculado a otros datos y no se puede completar la operación.";
  }
  if (code === "23502" || message.includes("null value")) {
    return "Faltan datos obligatorios para completar la operación.";
  }
  if (
    code === "23514" ||
    message.includes("check constraint") ||
    message.includes("violates check constraint")
  ) {
    return "Los datos ingresados no son válidos.";
  }
  if (code === "PGRST116" || message.includes("0 rows")) {
    return "No se encontró el registro solicitado.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "No se pudo conectar con el servidor. Verifique su conexión.";
  }

  return fallback;
}

function isValidMonthKey(monthKey: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey);
}

function getMonthRange(monthKey: string): { start: string; end: string } {
  const [yearPart, monthPart] = monthKey.split("-");
  const year = Number(yearPart);
  const month = Number(monthPart);
  const start = `${monthKey}-01`;
  const nextMonth = new Date(Date.UTC(year, month, 1));
  const end = nextMonth.toISOString().slice(0, 10);
  return { start, end };
}

function sortAppointments(
  appointments: CdhfAppointment[]
): CdhfAppointment[] {
  return [...appointments].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.time.localeCompare(b.time) ||
      a.created_at.localeCompare(b.created_at)
  );
}

function normalizeDateKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : "";
}

function normalizeTimeKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!match) return "";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "";
  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

function normalizeSlotStatus(raw: unknown): AppointmentStatus {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    value === "cancelled" ||
    value === "canceled" ||
    value === "rejected" ||
    value === "cancelada"
  ) {
    return "cancelled";
  }
  if (value === "pending" || value === "pendiente") return "pending";
  // Treat confirmed/approved/unknown non-cancelled values as occupied so an
  // approved appointment can never be shown as available.
  return "confirmed";
}

function toOccupiedSlot(
  row: Pick<CdhfAppointment, "id" | "date" | "time" | "status">
): CdhfOccupiedSlot {
  return {
    id: row.id,
    date: normalizeDateKey(row.date) || row.date.slice(0, 10),
    time: normalizeTimeKey(row.time) || row.time.slice(0, 5),
    status: normalizeSlotStatus(row.status),
  };
}

function parseSlotFromString(
  raw: string
): { date: string; time: string } | null {
  const match =
    /^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{1,2}:\d{2}))?/.exec(raw.trim());
  if (!match) return null;
  const time = normalizeTimeKey(match[2] ?? "");
  if (!time) return null;
  return { date: match[1], time };
}

/**
 * Accepts the common PostgREST shapes for read-only availability RPCs:
 * - [{ date, time, status }]
 * - [{ slot_date, slot_time, status }]
 * - ["YYYY-MM-DDTHH:MM", ...]
 * - [{ get_taken_cdhf_slots: "YYYY-MM-DDTHH:MM" }]
 */
function parseRpcOccupiedSlots(raw: unknown): CdhfOccupiedSlot[] {
  if (!Array.isArray(raw)) return [];
  const rows: CdhfOccupiedSlot[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const parsed = parseSlotFromString(item);
      if (!parsed) continue;
      rows.push({
        id: `${parsed.date}T${parsed.time}`,
        date: parsed.date,
        time: parsed.time,
        status: "confirmed",
      });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 1 && typeof record[keys[0]] === "string") {
      const parsed = parseSlotFromString(record[keys[0]] as string);
      if (parsed) {
        rows.push({
          id: `${parsed.date}T${parsed.time}`,
          date: parsed.date,
          time: parsed.time,
          status: "confirmed",
        });
      }
      continue;
    }

    const date = normalizeDateKey(
      record.date ??
        record.slot_date ??
        record.appointment_date ??
        record.fecha
    );
    const time = normalizeTimeKey(
      record.time ??
        record.slot_time ??
        record.appointment_time ??
        record.hora
    );
    if (!date || !time) continue;
    const status = normalizeSlotStatus(
      record.status ?? record.estado
    );
    if (status === "cancelled") continue;
    rows.push({
      id:
        typeof record.id === "string" && record.id
          ? record.id
          : `${date}T${time}`,
      date,
      time,
      status,
    });
  }
  return rows;
}

function mergeOccupiedSlots(
  previous: CdhfOccupiedSlot[],
  rows: CdhfOccupiedSlot[]
): CdhfOccupiedSlot[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  for (const row of rows) {
    if (!row.id || !row.date || !row.time) continue;
    if (row.status === "cancelled") {
      byId.delete(row.id);
    } else {
      byId.set(row.id, row);
    }
  }
  return Array.from(byId.values());
}

export function useCdhfAppointments({
  isAdmin = false,
}: { isAdmin?: boolean } = {}) {
  const [appointments, setAppointments] = useState<CdhfAppointment[]>([]);
  const [occupiedSlots, setOccupiedSlots] = useState<CdhfOccupiedSlot[]>([]);
  const [activeMonth, setActiveMonthState] = useState<string>(() =>
    currentMonthKey()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  // Tracks the last known date/time of each appointment so slot changes can
  // clear stale synthetic ("YYYY-MM-DDTHH:MM") availability rows immediately.
  const knownSlotsRef = useRef(new Map<string, { date: string; time: string }>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setActiveMonth = useCallback((month: string) => {
    setActiveMonthState(month);
  }, []);

  const rememberSlot = useCallback(
    (row: Pick<CdhfAppointment, "id" | "date" | "time">) => {
      const slot = toOccupiedSlot({
        ...row,
        status: "confirmed",
      });
      knownSlotsRef.current.set(row.id, {
        date: slot.date,
        time: slot.time,
      });
    },
    []
  );

  const syncOccupiedSlot = useCallback(
    (row: Pick<CdhfAppointment, "id" | "date" | "time" | "status">) => {
      rememberSlot(row);
      setOccupiedSlots((prev) => {
        const slot = toOccupiedSlot(row);
        const cleaned = prev.filter((item) => {
          if (item.id === row.id) return true;
          const isSynthetic =
            item.id === `${item.date}T${item.time}`;
          if (!isSynthetic) return true;
          return !(item.date === slot.date && item.time === slot.time);
        });
        return mergeOccupiedSlots(cleaned, [slot]);
      });
    },
    [rememberSlot]
  );

  const syncAppointment = useCallback(
    (row: CdhfAppointment) => {
      const nextSlot = toOccupiedSlot(row);
      const previousSlot = knownSlotsRef.current.get(row.id);
      knownSlotsRef.current.set(row.id, {
        date: nextSlot.date,
        time: nextSlot.time,
      });
      setOccupiedSlots((prev) => {
        const cleaned = prev.filter((item) => {
          if (item.id === row.id) return true;
          const isSynthetic =
            item.id === `${item.date}T${item.time}`;
          if (!isSynthetic) return true;
          if (item.date === nextSlot.date && item.time === nextSlot.time) {
            return false;
          }
          if (
            previousSlot &&
            item.date === previousSlot.date &&
            item.time === previousSlot.time
          ) {
            return false;
          }
          return true;
        });
        return mergeOccupiedSlots(cleaned, [nextSlot]);
      });
      setAppointments((prev) => {
        const exists = prev.some((item) => item.id === row.id);
        const next = exists
          ? prev.map((item) => (item.id === row.id ? row : item))
          : [...prev, row];
        return sortAppointments(next);
      });
    },
    []
  );

  const refresh = useCallback(
    async (
      month?: string
    ): Promise<CdhfAppointmentsResult<CdhfAppointment[]>> => {
      if (month !== undefined) {
        if (!isValidMonthKey(month)) {
          const message = "El mes indicado no es válido.";
          setError(message);
          return { data: null, error: message };
        }
        setActiveMonthState(month);
      }

      setLoading(true);
      setError(null);

      try {
        // Admin RLS can read every appointment, so load all months instead of
        // only the active month. This prevents appointments from other months
        // (e.g. January and February 2027) from disappearing from the admin
        // counters and lists when the month selector is on a different month.
        const { data, error: queryError } = await db
          .from("cdhf_appointments")
          .select("*")
          .order("date", { ascending: true })
          .order("time", { ascending: true });

        if (!mountedRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }

        if (queryError) {
          const message = translateError(
            queryError,
            "No se pudieron cargar las citas CdHF."
          );
          setError(message);
          setLoading(false);
          return { data: null, error: message };
        }

        const rows = sortAppointments((data ?? []) as CdhfAppointment[]);
        for (const row of rows) rememberSlot(row);
        setAppointments(rows);
        setOccupiedSlots((prev) =>
          mergeOccupiedSlots(prev, rows.map(toOccupiedSlot))
        );
        setError(null);
        setLoading(false);
        return { data: rows, error: null };
      } catch (unexpectedError) {
        if (!mountedRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }
        const message = translateError(
          unexpectedError,
          "No se pudieron cargar las citas CdHF."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }
    },
    [rememberSlot]
  );

  const fetchAdminOccupiedSlots = useCallback(
    async (
      fromDate?: string,
      toDate?: string
    ): Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>> => {
      let query = db
        .from("cdhf_appointments")
        .select("id,date,time,status")
        .neq("status", "cancelled");
      if (fromDate) query = query.gte("date", fromDate);
      if (toDate) query = query.lte("date", toDate);

      const { data, error: queryError } = await query;
      if (queryError) {
        return {
          data: null,
          error: translateError(
            queryError,
            "No se pudo cargar la disponibilidad de horarios CdHF."
          ),
        };
      }
      const rows = (
        (data ?? []) as Array<
          Pick<CdhfAppointment, "id" | "date" | "time" | "status">
        >
      )
        .map(toOccupiedSlot)
        .filter((row) => row.status !== "cancelled");
      return { data: rows, error: null };
    },
    []
  );

  /**
   * Loads occupied date/time slots in a date range using the same pattern as
   * itinerant availability:
   * 1. Call the read-only SECURITY DEFINER RPC `get_taken_cdhf_slots` so it
   *    bypasses RLS and works for anonymous/authenticated visitors without
   *    exposing personal appointment fields.
   * 2. If the RPC is missing, ONLY admin falls back to a direct table query
   *    (admin RLS sees every row). Non-admins get an explicit error instead of
   *    silently receiving `[]`, which would falsely mark every slot available.
   */
  const fetchOccupiedSlots = useCallback(
    async (
      fromDate?: string,
      toDate?: string
    ): Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>> => {
      try {
        const { data, error: rpcError } = await db.rpc(
          "get_taken_cdhf_slots",
          {
            p_from: fromDate ?? null,
            p_to: toDate ?? null,
          }
        );
        if (!rpcError) {
          return { data: parseRpcOccupiedSlots(data), error: null };
        }

        const code = (rpcError as { code?: string }).code;
        const rawMessage = String(rpcError.message ?? "");
        const lowerMessage = rawMessage.toLowerCase();
        const isMissingFunction =
          code === "PGRST202" ||
          lowerMessage.includes("could not find the function") ||
          (code !== "22P02" && lowerMessage.includes("does not exist"));

        if (isMissingFunction) {
          if (!isAdmin) {
            return {
              data: null,
              error:
                "La función de disponibilidad de horarios CdHF (get_taken_cdhf_slots) no está disponible en la base de datos. No se puede verificar si el horario está ocupado; intente más tarde o contacte a administración.",
            };
          }
          return fetchAdminOccupiedSlots(fromDate, toDate);
        }

        if (isAdmin) {
          // Admin can still read the full table if the RPC has an older
          // definition; never show a false "Disponible" state to an admin.
          const fallback = await fetchAdminOccupiedSlots(fromDate, toDate);
          if (!fallback.error) return fallback;
        }

        return {
          data: null,
          error: `No se pudo verificar la disponibilidad de horarios CdHF: ${translateError(
            rpcError,
            rawMessage || "error de base de datos"
          )}`,
        };
      } catch (unexpectedError) {
        if (isAdmin) {
          const fallback = await fetchAdminOccupiedSlots(fromDate, toDate);
          if (!fallback.error) return fallback;
        }
        return {
          data: null,
          error: translateError(
            unexpectedError,
            "No se pudo cargar la disponibilidad de horarios CdHF."
          ),
        };
      }
    },
    [fetchAdminOccupiedSlots, isAdmin]
  );

  const refreshOccupiedSlots = useCallback(
    async (
      fromDate?: string,
      toDate?: string
    ): Promise<CdhfAppointmentsResult<CdhfOccupiedSlot[]>> => {
      const result = await fetchOccupiedSlots(fromDate, toDate);
      if (!result.error && result.data) {
        setOccupiedSlots((prev) => {
          const inRange = (date: string) =>
            (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
          const retained = prev.filter((slot) => !inRange(slot.date));
          return mergeOccupiedSlots(retained, result.data ?? []);
        });
      }
      return result;
    },
    [fetchOccupiedSlots]
  );

  const createAppointment = useCallback(
    async (
      input: CdhfAppointmentInput
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      const bookingType: BookingType =
        input.booking_type === "group" ? "group" : "individual";
      const ldsStatus: LdsAccountStatus =
        input.lds_account_status ??
        ((input.has_lds_account ?? false) ? "yes" : "no");
      const insertPayload: CdhfTable["Insert"] = {
        date: input.date,
        time: input.time,
        modality: input.modality,
        full_name: input.full_name,
        phone: input.phone,
        has_lds_account: ldsStatus === "yes",
        calling: input.calling ?? "",
        people_count: bookingType === "individual" ? 1 : (input.people_count ?? 1),
        booking_type: bookingType,
        organization:
          bookingType === "group" ? (input.organization ?? null) : null,
        lds_account_status: ldsStatus,
        status: "pending",
      };

      // Admin has SELECT privilege and RLS access, so we can insert and return
      // the full row in a single request.
      if (isAdmin) {
        const { data, error: insertError } = await db
          .from("cdhf_appointments")
          .insert(insertPayload)
          .select("*")
          .single();

        if (insertError) {
          return {
            data: null,
            error: translateError(
              insertError,
              "No se pudo registrar la solicitud."
            ),
          };
        }
        if (!data) {
          return {
            data: null,
            error: "No se pudo registrar la solicitud.",
          };
        }
        const created = data as CdhfAppointment;
        syncAppointment(created);
        return { data: created, error: null };
      }

      // Anonymous/non-admin visitors cannot SELECT the table, so capture the
      // visible ids first and use the phone lookup RPC to retrieve the new row.
      const beforeRes = await db.rpc("get_cdhf_appointments_by_phone", {
        p_phone: input.phone,
      });
      const beforeIds = new Set(
        ((beforeRes.data ?? []) as CdhfAppointment[]).map((row) => row.id)
      );

      // Direct table insert (no `.select()`) works with anon INSERT grant + RLS
      // (`status = 'pending'`) and persists the dedicated columns.
      const { error: insertError } = await db
        .from("cdhf_appointments")
        .insert(insertPayload);

      if (insertError) {
        return {
          data: null,
          error: translateError(insertError, "No se pudo registrar la solicitud."),
        };
      }

      const afterRes = await db.rpc("get_cdhf_appointments_by_phone", {
        p_phone: input.phone,
      });
      if (afterRes.error) {
        return {
          data: null,
          error:
            "La solicitud se registró, pero no se pudo recuperar el comprobante. Consulte por teléfono para verificarla.",
        };
      }

      const afterRows = (afterRes.data ?? []) as CdhfAppointment[];
      const matching = afterRows.filter(
        (row) =>
          row.phone === insertPayload.phone &&
          row.date === insertPayload.date &&
          row.time.slice(0, 5) === insertPayload.time.slice(0, 5) &&
          row.full_name === insertPayload.full_name
      );
      const newMatches = matching.filter((row) => !beforeIds.has(row.id));
      const newRows = afterRows.filter((row) => !beforeIds.has(row.id));
      const pool =
        newMatches.length > 0
          ? newMatches
          : matching.length > 0
            ? matching
            : newRows.length > 0
              ? newRows
              : afterRows;
      const created = [...pool].sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      )[0];

      if (!created) {
        return {
          data: null,
          error:
            "La solicitud se registró, pero no se pudo recuperar el comprobante. Consulte por teléfono para verificarla.",
        };
      }

      syncOccupiedSlot(created);
      return { data: created, error: null };
    },
    [isAdmin, syncOccupiedSlot]
  );

  const lookupByPhone = useCallback(
    async (
      phone: string
    ): Promise<CdhfAppointmentsResult<CdhfAppointment[]>> => {
      const trimmedPhone = phone.trim();
      if (!trimmedPhone) {
        return { data: null, error: "Ingrese su número de teléfono." };
      }

      const { data, error: rpcError } = await db.rpc(
        "get_cdhf_appointments_by_phone",
        { p_phone: trimmedPhone }
      );

      if (rpcError) {
        return {
          data: null,
          error: translateError(
            rpcError,
            "No se pudieron consultar las citas."
          ),
        };
      }

      const rows = sortAppointments((data ?? []) as CdhfAppointment[]);
      for (const row of rows) rememberSlot(row);
      return {
        data: rows,
        error: null,
      };
    },
    [rememberSlot]
  );

  const updateByPhone = useCallback(
    async (
      id: string,
      phone: string,
      patch: CdhfAppointmentPublicUpdate
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      if (!id.trim()) {
        return { data: null, error: "No se indicó la cita a actualizar." };
      }
      const trimmedPhone = phone.trim();
      if (!trimmedPhone) {
        return { data: null, error: "Ingrese su número de teléfono." };
      }
      if (!Object.values(patch).some((value) => value !== undefined)) {
        return { data: null, error: "No hay cambios para guardar." };
      }

      const extendedPatch: CdhfAppointmentUpdate = {};
      if (patch.booking_type !== undefined) {
        extendedPatch.booking_type = patch.booking_type;
      }
      if (patch.organization !== undefined) {
        extendedPatch.organization = patch.organization;
      }
      if (patch.lds_account_status !== undefined) {
        extendedPatch.lds_account_status = patch.lds_account_status;
      }

      // Prefer the extended RPC when the live function accepts the new columns.
      const extendedRes = await db.rpc("update_cdhf_appointment_by_id", {
        p_id: id,
        p_phone: trimmedPhone,
        p_date: patch.date ?? null,
        p_time: patch.time ?? null,
        p_modality: patch.modality ?? null,
        p_full_name: patch.full_name ?? null,
        p_new_phone: patch.phone ?? null,
        p_has_lds_account: patch.has_lds_account ?? null,
        p_calling: patch.calling ?? null,
        p_people_count: patch.people_count ?? null,
        p_booking_type: patch.booking_type ?? null,
        p_organization: patch.organization ?? null,
        p_lds_account_status: patch.lds_account_status ?? null,
      });

      const extendedMissing =
        Boolean(extendedRes.error) &&
        ((extendedRes.error as { code?: string }).code === "PGRST202" ||
          `${(extendedRes.error as { message?: string }).message ?? ""}`.includes(
            "Could not find the function"
          ));

      if (extendedMissing) {
        // Live RPC still has the legacy 10-arg signature: update legacy fields
        // through it, then best-effort update the dedicated columns directly
        // (allowed for admins; blocked by RLS for anonymous visitors).
        const legacyRes = await db.rpc("update_cdhf_appointment_by_id", {
          p_id: id,
          p_phone: trimmedPhone,
          p_date: patch.date ?? null,
          p_time: patch.time ?? null,
          p_modality: patch.modality ?? null,
          p_full_name: patch.full_name ?? null,
          p_new_phone: patch.phone ?? null,
          p_has_lds_account: patch.has_lds_account ?? null,
          p_calling: patch.calling ?? null,
          p_people_count: patch.people_count ?? null,
        });

        if (legacyRes.error) {
          return {
            data: null,
            error: translateError(
              legacyRes.error,
              "No se pudo actualizar la cita."
            ),
          };
        }
        if (!legacyRes.data) {
          return {
            data: null,
            error: "No se encontró una cita activa con ese teléfono.",
          };
        }

        if (Object.keys(extendedPatch).length > 0) {
          const { data: directData } = await db
            .from("cdhf_appointments")
            .update(extendedPatch)
            .eq("id", id)
            .select("*")
            .maybeSingle();
          if (directData) {
            syncAppointment(directData as CdhfAppointment);
            return { data: directData as CdhfAppointment, error: null };
          }
        }

        syncAppointment(legacyRes.data as CdhfAppointment);
        return { data: legacyRes.data as CdhfAppointment, error: null };
      }

      const { data, error: rpcError } = extendedRes;
      if (rpcError) {
        return {
          data: null,
          error: translateError(rpcError, "No se pudo actualizar la cita."),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró una cita activa con ese teléfono.",
        };
      }

      syncAppointment(data as CdhfAppointment);
      return { data: data as CdhfAppointment, error: null };
    },
    [syncAppointment]
  );

  const cancelByPhone = useCallback(
    async (
      id: string,
      phone: string,
      reason: string
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      if (!id.trim()) {
        return { data: null, error: "No se indicó la cita a cancelar." };
      }
      const trimmedPhone = phone.trim();
      const trimmedReason = reason.trim();
      if (!trimmedPhone) {
        return { data: null, error: "Ingrese su número de teléfono." };
      }
      if (!trimmedReason) {
        return { data: null, error: "Debe indicar el motivo de cancelación." };
      }

      const { data, error: rpcError } = await db.rpc(
        "cancel_cdhf_appointment_by_id",
        {
          p_id: id,
          p_phone: trimmedPhone,
          p_reason: trimmedReason,
        }
      );

      if (rpcError) {
        return {
          data: null,
          error: translateError(rpcError, "No se pudo cancelar la cita."),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró una cita activa con ese teléfono.",
        };
      }

      syncAppointment(data);
      return { data, error: null };
    },
    [syncAppointment]
  );

  const updateAppointment = useCallback(
    async (
      id: string,
      patch: CdhfAppointmentUpdate
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      if (!isAdmin) {
        return {
          data: null,
          error: "Solo la administración puede modificar citas CdHF.",
        };
      }
      if (!Object.values(patch).some((value) => value !== undefined)) {
        return { data: null, error: "No hay cambios para guardar." };
      }
      if (
        patch.status === "cancelled" &&
        !(patch.cancellation_reason ?? "").trim()
      ) {
        return { data: null, error: "Debe indicar el motivo de cancelación." };
      }

      const normalizedPatch: CdhfAppointmentUpdate =
        patch.status && patch.status !== "cancelled"
          ? { ...patch, cancellation_reason: null }
          : patch.status === "cancelled"
            ? {
                ...patch,
                cancellation_reason: patch.cancellation_reason?.trim() ?? null,
              }
            : patch;

      const { data, error: updateError } = await db
        .from("cdhf_appointments")
        .update(normalizedPatch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return {
          data: null,
          error: translateError(updateError, "No se pudo actualizar la cita."),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró la cita o no tiene permisos para modificarla.",
        };
      }

      syncAppointment(data);
      return { data, error: null };
    },
    [isAdmin, syncAppointment]
  );

  const cancelAppointment = useCallback(
    async (
      id: string,
      reason: string
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      if (!isAdmin) {
        return {
          data: null,
          error: "Solo la administración puede cancelar citas CdHF.",
        };
      }
      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        return { data: null, error: "Debe indicar el motivo de cancelación." };
      }

      const { data, error: updateError } = await db
        .from("cdhf_appointments")
        .update({
          status: "cancelled",
          cancellation_reason: trimmedReason,
        })
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return {
          data: null,
          error: translateError(updateError, "No se pudo cancelar la cita."),
        };
      }
      if (!data) {
        return {
          data: null,
          error: "No se encontró la cita o no tiene permisos para cancelarla.",
        };
      }

      syncAppointment(data);
      return { data, error: null };
    },
    [isAdmin, syncAppointment]
  );

  return {
    appointments,
    occupiedSlots,
    activeMonth,
    setActiveMonth,
    loading,
    error,
    refresh,
    fetchOccupiedSlots,
    refreshOccupiedSlots,
    createAppointment,
    lookupByPhone,
    updateByPhone,
    cancelByPhone,
    updateAppointment,
    cancelAppointment,
  };
}
