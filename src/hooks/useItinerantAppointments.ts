import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  currentMonthKey,
  formatDateDMY,
  monthKeyFromDate,
} from "@/utils/dates";
import type {
  Database,
  ItinerantAppointment,
  ProfileRole,
} from "@/types/database";

type Tables = Database["public"]["Tables"];
type ItinerantTable = Tables["itinerant_appointments"];

type Flatten<T> = { [K in keyof T]: T[K] };

type ItinerantRpcFunctions = {
  get_taken_itinerant_dates: {
    Args: {
      p_from: string | null;
      p_to: string | null;
    };
    Returns: string[];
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
    Functions: ItinerantRpcFunctions;
    Enums: Database["public"]["Enums"];
    CompositeTypes: { [_ in never]: never };
  };
};

const db = supabase as unknown as SupabaseClient<CompatibleDatabase>;

export type ItinerantAppointmentInput = Omit<
  ItinerantTable["Insert"],
  "id" | "user_id" | "status" | "cancellation_reason" | "created_at"
>;
export type ItinerantAppointmentUpdate = Omit<
  ItinerantTable["Update"],
  "id" | "user_id" | "created_at"
>;

export interface ItinerantAppointmentsResult<T> {
  data: T | null;
  error: string | null;
}

export type ItinerantTakenDatesResult = ItinerantAppointmentsResult<string[]>;

export const ITINERANT_DATE_TAKEN_MESSAGE =
  "Ya existe un turno itinerante activo para esta fecha. Por favor seleccione otro día.";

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
  appointments: ItinerantAppointment[]
): ItinerantAppointment[] {
  return [...appointments].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.time.localeCompare(b.time) ||
      a.created_at.localeCompare(b.created_at)
  );
}

export interface ItinerantAuthState {
  user: User | null;
  role: ProfileRole | null;
  canRequestItinerant: boolean;
  authLoading: boolean;
}

export function useItinerantAppointments({
  user,
  role,
  canRequestItinerant,
  authLoading,
}: ItinerantAuthState) {
  const [appointments, setAppointments] = useState<ItinerantAppointment[]>([]);
  const [activeMonth, setActiveMonthState] = useState<string>(() =>
    currentMonthKey()
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setActiveMonth = useCallback((month: string) => {
    setActiveMonthState(month);
  }, []);

  // For consultant / thf_leader roles: fetch every row RLS allows them to see
  // (unit appointments, all statuses including confirmed). No user_id or
  // status filtering happens on the client.
  const fetchVisibleAppointments = useCallback(async (): Promise<
    ItinerantAppointmentsResult<ItinerantAppointment[]>
  > => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await db
        .from("itinerant_appointments")
        .select("*")
        .order("date", { ascending: true })
        .order("time", { ascending: true });

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }

      if (queryError) {
        const message = translateError(
          queryError,
          "No se pudieron cargar los turnos itinerantes."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }

      const rows = sortAppointments(data ?? []);
      setAppointments(rows);
      setError(null);
      setLoading(false);
      return { data: rows, error: null };
    } catch (unexpectedError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }
      const message = translateError(
        unexpectedError,
        "No se pudieron cargar los turnos itinerantes."
      );
      setError(message);
      setLoading(false);
      return { data: null, error: message };
    }
  }, []);

  const fetchAdminMonth = useCallback(
    async (
      month: string
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment[]>> => {
      if (!isValidMonthKey(month)) {
        const message = "El mes indicado no es válido.";
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }

      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError(null);

      const { start, end } = getMonthRange(month);

      try {
        const { data, error: queryError } = await db
          .from("itinerant_appointments")
          .select("*")
          .gte("date", start)
          .lt("date", end)
          .order("date", { ascending: true })
          .order("time", { ascending: true });

        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }

        if (queryError) {
          const message = translateError(
            queryError,
            "No se pudieron cargar los turnos itinerantes del mes."
          );
          setError(message);
          setLoading(false);
          return { data: null, error: message };
        }

        const rows = sortAppointments(
          (data ?? []).filter((row) => monthKeyFromDate(row.date) === month)
        );
        setAppointments(rows);
        setError(null);
        setLoading(false);
        return { data: rows, error: null };
      } catch (unexpectedError) {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return { data: null, error: "La operación fue cancelada." };
        }
        const message = translateError(
          unexpectedError,
          "No se pudieron cargar los turnos itinerantes del mes."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }
    },
    []
  );

  useEffect(() => {
    if (authLoading) return;

    if (role === "admin") {
      void fetchAdminMonth(activeMonth);
      return;
    }

    if (canRequestItinerant) {
      void fetchVisibleAppointments();
      return;
    }

    requestIdRef.current += 1;
    setAppointments([]);
    setError(null);
    setLoading(false);
  }, [
    authLoading,
    role,
    canRequestItinerant,
    user?.id,
    activeMonth,
    fetchAdminMonth,
    fetchVisibleAppointments,
  ]);

  const refresh = useCallback(async (): Promise<
    ItinerantAppointmentsResult<ItinerantAppointment[]>
  > => {
    if (role === "admin") {
      return fetchAdminMonth(activeMonth);
    }
    if (canRequestItinerant) {
      return fetchVisibleAppointments();
    }
    return { data: [], error: null };
  }, [
    role,
    canRequestItinerant,
    activeMonth,
    fetchAdminMonth,
    fetchVisibleAppointments,
  ]);

  const syncAppointment = useCallback(
    (row: ItinerantAppointment) => {
      setAppointments((prev) => {
        const exists = prev.some((item) => item.id === row.id);
        if (!exists) return prev;

        if (
          role === "admin" &&
          monthKeyFromDate(row.date) !== activeMonth
        ) {
          return prev.filter((item) => item.id !== row.id);
        }

        return sortAppointments(
          prev.map((item) => (item.id === row.id ? row : item))
        );
      });
    },
    [role, activeMonth]
  );

  // Active (non-cancelled) dates across all units, exposed via a SECURITY
  // DEFINER RPC that only returns dates (no personal data). Falls back to a
  // direct query if the migration has not been applied yet.
  const fetchTakenItinerantDates = useCallback(
    async (
      fromDate?: string,
      toDate?: string
    ): Promise<ItinerantTakenDatesResult> => {
      try {
        const { data, error: rpcError } = await db.rpc(
          "get_taken_itinerant_dates",
          {
            p_from: fromDate ?? null,
            p_to: toDate ?? null,
          }
        );

        if (!rpcError) {
          const rawItems: unknown[] = Array.isArray(data) ? data : [];
          const dates = rawItems
            .map((item) =>
              typeof item === "string" ? item.slice(0, 10) : ""
            )
            .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
          return { data: Array.from(new Set(dates)), error: null };
        }

        const rpcMessage = String(rpcError.message ?? "").toLowerCase();
        const isMissingFunction =
          rpcError.code === "PGRST202" ||
          rpcMessage.includes("could not find the function") ||
          rpcMessage.includes("does not exist");
        if (!isMissingFunction) {
          return {
            data: null,
            error: "No se pudieron verificar las fechas disponibles.",
          };
        }
      } catch {
        // Network/unexpected RPC failure: try the direct table query below.
      }

      try {
        let query = db
          .from("itinerant_appointments")
          .select("date")
          .neq("status", "cancelled");
        if (fromDate) query = query.gte("date", fromDate);
        if (toDate) query = query.lte("date", toDate);

        const { data, error: queryError } = await query;
        if (queryError) {
          return {
            data: null,
            error: "No se pudieron verificar las fechas disponibles.",
          };
        }
        const dates = (data ?? [])
          .map((row) => String(row.date).slice(0, 10))
          .filter(Boolean);
        return { data: Array.from(new Set(dates)), error: null };
      } catch {
        return {
          data: null,
          error: "No se pudieron verificar las fechas disponibles.",
        };
      }
    },
    []
  );

  const createAppointment = useCallback(
    async (
      input: ItinerantAppointmentInput
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment>> => {
      const userId = user?.id;
      if (!userId) {
        return { data: null, error: "Debe iniciar sesión para continuar." };
      }
      if (!canRequestItinerant) {
        return {
          data: null,
          error:
            "Solo los consultores y líderes T&HF pueden solicitar turnos itinerantes.",
        };
      }

      // Pre-submit re-check against active appointments (excludes cancelled).
      const availability = await fetchTakenItinerantDates(
        input.date,
        input.date
      );
      if (
        availability.data &&
        availability.data.some((d) => d === input.date)
      ) {
        return {
          data: null,
          error: `Ya existe un turno itinerante activo para la fecha ${formatDateDMY(input.date)}. Seleccione otro día.`,
        };
      }

      const { data, error: insertError } = await db
        .from("itinerant_appointments")
        .insert({ ...input, user_id: userId, status: "pending" })
        .select("*")
        .single();

      if (insertError) {
        if (
          insertError.code === "23505" ||
          String(insertError.message ?? "")
            .toLowerCase()
            .includes("itinerant_appointments_active_date_unique")
        ) {
          return {
            data: null,
            error: `La fecha ${formatDateDMY(input.date)} acaba de ser reservada por otro usuario. Seleccione otro día.`,
          };
        }
        return {
          data: null,
          error: translateError(
            insertError,
            "No se pudo solicitar el turno itinerante."
          ),
        };
      }

      if (role !== "admin" || monthKeyFromDate(data.date) === activeMonth) {
        setAppointments((prev) =>
          sortAppointments([
            ...prev.filter((item) => item.id !== data.id),
            data,
          ])
        );
      }
      return { data, error: null };
    },
    [
      canRequestItinerant,
      user?.id,
      role,
      activeMonth,
      fetchTakenItinerantDates,
    ]
  );

  const updateAppointment = useCallback(
    async (
      id: string,
      patch: ItinerantAppointmentUpdate
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment>> => {
      if (role !== "admin") {
        return { data: null, error: "No tiene permisos para realizar esta acción." };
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

      const normalizedPatch: ItinerantAppointmentUpdate =
        patch.status === "cancelled"
          ? {
              ...patch,
              cancellation_reason: patch.cancellation_reason?.trim() ?? null,
            }
          : patch;

      const { data, error: updateError } = await db
        .from("itinerant_appointments")
        .update(normalizedPatch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        if (updateError.code === "23505") {
          return {
            data: null,
            error: ITINERANT_DATE_TAKEN_MESSAGE,
          };
        }
        return {
          data: null,
          error: translateError(
            updateError,
            "No se pudo actualizar el turno itinerante."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el turno itinerante o no tiene permisos para modificarlo.",
        };
      }

      syncAppointment(data);
      return { data, error: null };
    },
    [role, syncAppointment]
  );

  const cancelAppointment = useCallback(
    async (
      id: string,
      reason: string
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment>> => {
      if (role !== "admin") {
        return { data: null, error: "No tiene permisos para realizar esta acción." };
      }

      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        return { data: null, error: "Debe indicar el motivo de cancelación." };
      }

      const { data, error: updateError } = await db
        .from("itinerant_appointments")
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
          error: translateError(
            updateError,
            "No se pudo cancelar el turno itinerante."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el turno itinerante o no tiene permisos para cancelarlo.",
        };
      }

      syncAppointment(data);
      return { data, error: null };
    },
    [role, syncAppointment]
  );

  return {
    appointments,
    activeMonth,
    setActiveMonth,
    loading,
    error,
    refresh,
    fetchTakenItinerantDates,
    createAppointment,
    updateAppointment,
    cancelAppointment,
  };
}
