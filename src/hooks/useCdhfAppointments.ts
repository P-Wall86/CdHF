import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { currentMonthKey, monthKeyFromDate } from "@/utils/dates";
import type { CdhfAppointment, Database } from "@/types/database";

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

export function useCdhfAppointments({
  isAdmin = false,
}: { isAdmin?: boolean } = {}) {
  const [appointments, setAppointments] = useState<CdhfAppointment[]>([]);
  const [activeMonth, setActiveMonthState] = useState<string>(() =>
    currentMonthKey()
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setActiveMonth = useCallback((month: string) => {
    setActiveMonthState(month);
  }, []);

  const syncAppointment = useCallback(
    (row: CdhfAppointment) => {
      setAppointments((prev) => {
        const exists = prev.some((item) => item.id === row.id);
        if (!exists) return prev;
        if (monthKeyFromDate(row.date) !== activeMonth) {
          return prev.filter((item) => item.id !== row.id);
        }
        return sortAppointments(
          prev.map((item) => (item.id === row.id ? row : item))
        );
      });
    },
    [activeMonth]
  );

  const refresh = useCallback(
    async (
      month?: string
    ): Promise<CdhfAppointmentsResult<CdhfAppointment[]>> => {
      const targetMonth = month ?? activeMonth;
      if (!isValidMonthKey(targetMonth)) {
        const message = "El mes indicado no es válido.";
        setError(message);
        return { data: null, error: message };
      }

      setLoading(true);
      setError(null);
      if (targetMonth !== activeMonth) {
        setActiveMonthState(targetMonth);
      }

      const { start, end } = getMonthRange(targetMonth);

      try {
        const { data, error: queryError } = await db
          .from("cdhf_appointments")
          .select("*")
          .gte("date", start)
          .lt("date", end)
          .order("date", { ascending: true })
          .order("time", { ascending: true });

        if (!mountedRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }

        if (queryError) {
          const message = translateError(
            queryError,
            "No se pudieron cargar las citas del mes."
          );
          setError(message);
          setLoading(false);
          return { data: null, error: message };
        }

        const rows = sortAppointments(
          (data ?? []).filter(
            (row) => monthKeyFromDate(row.date) === targetMonth
          )
        );
        setAppointments(rows);
        setError(null);
        setLoading(false);
        return { data: rows, error: null };
      } catch (unexpectedError) {
        if (!mountedRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }
        const message = translateError(
          unexpectedError,
          "No se pudieron cargar las citas del mes."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }
    },
    [activeMonth]
  );

  const createAppointment = useCallback(
    async (
      input: CdhfAppointmentInput
    ): Promise<CdhfAppointmentsResult<CdhfAppointment>> => {
      const { data, error: rpcError } = await db.rpc(
        "create_cdhf_appointment",
        {
          p_date: input.date,
          p_time: input.time,
          p_modality: input.modality,
          p_full_name: input.full_name,
          p_phone: input.phone,
          p_has_lds_account: input.has_lds_account ?? false,
          p_calling: input.calling,
          p_people_count: input.people_count ?? 1,
        }
      );

      if (rpcError) {
        return {
          data: null,
          error: translateError(
            rpcError,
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

      return { data, error: null };
    },
    []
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

      return {
        data: sortAppointments((data ?? []) as CdhfAppointment[]),
        error: null,
      };
    },
    []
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

      const { data, error: rpcError } = await db.rpc(
        "update_cdhf_appointment_by_id",
        {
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
        }
      );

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

      syncAppointment(data);
      return { data, error: null };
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
    activeMonth,
    setActiveMonth,
    loading,
    error,
    refresh,
    createAppointment,
    lookupByPhone,
    updateByPhone,
    cancelByPhone,
    updateAppointment,
    cancelAppointment,
  };
}
