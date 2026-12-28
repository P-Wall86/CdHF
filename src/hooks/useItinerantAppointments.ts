import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { formatDateDMY } from "@/utils/dates";
import type { Database, ItinerantAppointment } from "@/types/database";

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
  isAdmin: boolean;
  canRequestItinerant: boolean;
  authLoading: boolean;
}

export function useItinerantAppointments({
  user,
  isAdmin,
  canRequestItinerant,
  authLoading,
}: ItinerantAuthState) {
  const [appointments, setAppointments] = useState<ItinerantAppointment[]>([]);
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

  // Fetch every row RLS allows the signed-in role to see:
  // - admin: all rows (itinerant_appointments admin policy).
  // - consultant / thf_leader: own rows plus rows of their unit (RLS policy).
  // No user_id, status or month filtering happens on the client.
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

  useEffect(() => {
    if (authLoading) return;

    if (canRequestItinerant) {
      void fetchVisibleAppointments();
      return;
    }

    requestIdRef.current += 1;
    setAppointments([]);
    setError(null);
    setLoading(false);
  }, [authLoading, canRequestItinerant, user?.id, fetchVisibleAppointments]);

  const refresh = useCallback(async (): Promise<
    ItinerantAppointmentsResult<ItinerantAppointment[]>
  > => {
    if (canRequestItinerant) {
      return fetchVisibleAppointments();
    }
    return { data: [], error: null };
  }, [canRequestItinerant, fetchVisibleAppointments]);

  const syncAppointment = useCallback((row: ItinerantAppointment) => {
    setAppointments((prev) => {
      const exists = prev.some((item) => item.id === row.id);
      const next = exists
        ? prev.map((item) => (item.id === row.id ? row : item))
        : [...prev, row];
      return sortAppointments(next);
    });
  }, []);

  // Active (non-cancelled) dates across all units, exposed via a SECURITY
  // DEFINER RPC that only returns dates (no personal data). Never falls back
  // to unit-limited direct queries for non-admin roles, which would hide other
  // units' occupied dates and give false "Disponible" results.
  const fetchTakenItinerantDates = useCallback(
    async (
      fromDate?: string,
      toDate?: string
    ): Promise<ItinerantTakenDatesResult> => {
      const parseDates = (raw: unknown[]): string[] => {
        const dates = raw
          .map((item) => {
            if (typeof item === "string") return item.slice(0, 10);
            if (item && typeof item === "object") {
              const values = Object.values(item as Record<string, unknown>);
              if (values.length === 1 && typeof values[0] === "string") {
                return values[0].slice(0, 10);
              }
            }
            return "";
          })
          .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value));
        return Array.from(new Set(dates));
      };

      try {
        const { data, error: rpcError } = await db.rpc(
          "get_taken_itinerant_dates",
          {
            p_from: fromDate ?? null,
            p_to: toDate ?? null,
          }
        );

        if (!rpcError) {
          return { data: parseDates(Array.isArray(data) ? data : []), error: null };
        }

        const rpcMessage = String(rpcError.message ?? "");
        const lowerRpcMessage = rpcMessage.toLowerCase();
        const isMissingFunction =
          rpcError.code === "PGRST202" ||
          lowerRpcMessage.includes("could not find the function") ||
          (rpcError.code !== "22P02" &&
            lowerRpcMessage.includes("does not exist"));

        if (isMissingFunction) {
          if (!isAdmin) {
            return {
              data: null,
              error:
                "La función de disponibilidad de fechas (get_taken_itinerant_dates) no está actualizada en la base de datos. Contacte a administración.",
            };
          }
          // Admin-only fallback: admin RLS sees every row, so this direct
          // query is complete (unlike unit-scoped non-admin queries).
          let query = db
            .from("itinerant_appointments")
            .select("date")
            .neq("status", "cancelled");
          if (fromDate) query = query.gte("date", fromDate);
          if (toDate) query = query.lte("date", toDate);

          const { data: fallbackData, error: queryError } = await query;
          if (!queryError && fallbackData) {
            return {
              data: Array.from(
                new Set(fallbackData.map((row) => String(row.date).slice(0, 10)))
              ),
              error: null,
            };
          }
          return {
            data: null,
            error:
              "La función de disponibilidad de fechas no está actualizada y no se pudo consultar directamente.",
          };
        }

        if (
          rpcError.code === "22P02" ||
          lowerRpcMessage.includes("invalid input value for enum")
        ) {
          return {
            data: null,
            error:
              "La función de disponibilidad tiene una definición antigua en la base de datos. Ejecute la migración SQL actualizada.",
          };
        }

        return {
          data: null,
          error: `No se pudieron verificar las fechas ocupadas: ${
            translateError(rpcError, rpcMessage || "error de base de datos")
          }`,
        };
      } catch {
        return {
          data: null,
          error:
            "No se pudo conectar con el servidor para verificar las fechas ocupadas. Verifique su conexión.",
        };
      }
    },
    [isAdmin]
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
            "Solo la administración, consultores y líderes T&HF pueden solicitar turnos itinerantes.",
        };
      }

      // Pre-submit re-check against active appointments (excludes cancelled).
      const availability = await fetchTakenItinerantDates(
        input.date,
        input.date
      );
      if (availability.error || !availability.data) {
        return {
          data: null,
          error:
            availability.error ??
            "No se pudo verificar la disponibilidad de la fecha seleccionada. Intente nuevamente.",
        };
      }
      if (availability.data.some((d) => d === input.date)) {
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

      syncAppointment(data);
      return { data, error: null };
    },
    [
      canRequestItinerant,
      user?.id,
      fetchTakenItinerantDates,
      syncAppointment,
    ]
  );

  const updateAppointment = useCallback(
    async (
      id: string,
      patch: ItinerantAppointmentUpdate
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment>> => {
      if (!isAdmin) {
        return {
          data: null,
          error: "Solo la administración puede modificar turnos itinerantes.",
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

      const normalizedPatch: ItinerantAppointmentUpdate =
        patch.status === "cancelled"
          ? {
              ...patch,
              cancellation_reason: patch.cancellation_reason?.trim() ?? null,
            }
          : patch.status
            ? { ...patch, cancellation_reason: null }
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
    [isAdmin, syncAppointment]
  );

  const cancelAppointment = useCallback(
    async (
      id: string,
      reason: string
    ): Promise<ItinerantAppointmentsResult<ItinerantAppointment>> => {
      if (!isAdmin) {
        return {
          data: null,
          error: "Solo la administración puede cancelar turnos itinerantes.",
        };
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
    [isAdmin, syncAppointment]
  );

  return {
    appointments,
    loading,
    error,
    refresh,
    fetchTakenItinerantDates,
    createAppointment,
    updateAppointment,
    cancelAppointment,
  };
}
