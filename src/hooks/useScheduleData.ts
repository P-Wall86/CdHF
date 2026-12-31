import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type {
  BlockedDate,
  Database,
  ScheduleConfig,
  TempleTrip,
} from "@/types/database";

type Tables = Database["public"]["Tables"];

type Flatten<T> = { [K in keyof T]: T[K] };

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
    Functions: { [_ in never]: never };
    Enums: Database["public"]["Enums"];
    CompositeTypes: { [_ in never]: never };
  };
};

const db = supabase as unknown as SupabaseClient<CompatibleDatabase>;

export type TempleTripInput = Omit<
  Tables["temple_trips"]["Insert"],
  "id" | "created_at"
>;
export type TempleTripUpdate = Omit<
  Tables["temple_trips"]["Update"],
  "id" | "created_at"
>;

export type BlockedDateInput = Omit<
  Tables["blocked_dates"]["Insert"],
  "id"
>;
export type BlockedDateUpdate = Omit<
  Tables["blocked_dates"]["Update"],
  "id"
>;

export type ScheduleConfigInput = Omit<
  Tables["schedule_configs"]["Insert"],
  "id"
>;
export type ScheduleConfigUpdate = Omit<
  Tables["schedule_configs"]["Update"],
  "id"
>;

export interface ScheduleDataResult<T> {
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

function sortTempleTrips(trips: TempleTrip[]): TempleTrip[] {
  return [...trips].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.title.localeCompare(b.title)
  );
}

function sortBlockedDates(dates: BlockedDate[]): BlockedDate[] {
  return [...dates].sort((a, b) => a.date.localeCompare(b.date));
}

function sortScheduleConfigs(configs: ScheduleConfig[]): ScheduleConfig[] {
  return [...configs].sort(
    (a, b) =>
      a.day_of_week - b.day_of_week ||
      a.start_time.localeCompare(b.start_time) ||
      a.season.localeCompare(b.season) ||
      a.appointment_type.localeCompare(b.appointment_type)
  );
}

export function useScheduleData() {
  const [templeTrips, setTempleTrips] = useState<TempleTrip[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [scheduleConfigs, setScheduleConfigs] = useState<ScheduleConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<ScheduleDataResult<true>> => {
    setLoading(true);
    setError(null);

    try {
      const [tripsResult, blockedDatesResult, configsResult] = await Promise.all([
        db
          .from("temple_trips")
          .select("*")
          .order("date", { ascending: true }),
        db
          .from("blocked_dates")
          .select("*")
          .order("date", { ascending: true }),
        db
          .from("schedule_configs")
          .select("*")
          .eq("is_active", true)
          .order("day_of_week", { ascending: true })
          .order("start_time", { ascending: true }),
      ]);

      if (!mountedRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }

      const firstError =
        tripsResult.error ?? blockedDatesResult.error ?? configsResult.error;

      if (firstError) {
        const message = translateError(
          firstError,
          "No se pudieron cargar los horarios, fechas bloqueadas y viajes al templo."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }

      if (tripsResult.data) setTempleTrips(sortTempleTrips(tripsResult.data));
      if (blockedDatesResult.data) {
        setBlockedDates(sortBlockedDates(blockedDatesResult.data));
      }
      if (configsResult.data) {
        setScheduleConfigs(sortScheduleConfigs(configsResult.data));
      }

      setError(null);
      setLoading(false);
      return { data: true, error: null };
    } catch (unexpectedError) {
      if (!mountedRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }
      const message = translateError(
        unexpectedError,
        "No se pudieron cargar los horarios, fechas bloqueadas y viajes al templo."
      );
      setError(message);
      setLoading(false);
      return { data: null, error: message };
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createTempleTrip = useCallback(
    async (input: TempleTripInput): Promise<ScheduleDataResult<TempleTrip>> => {
      const { data, error: insertError } = await db
        .from("temple_trips")
        .insert(input)
        .select("*")
        .single();

      if (insertError) {
        return {
          data: null,
          error: translateError(
            insertError,
            "No se pudo crear el viaje al templo."
          ),
        };
      }

      setTempleTrips((prev) =>
        sortTempleTrips([...prev.filter((trip) => trip.id !== data.id), data])
      );
      return { data, error: null };
    },
    []
  );

  const updateTempleTrip = useCallback(
    async (
      id: string,
      patch: TempleTripUpdate
    ): Promise<ScheduleDataResult<TempleTrip>> => {
      const { data, error: updateError } = await db
        .from("temple_trips")
        .update(patch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return {
          data: null,
          error: translateError(
            updateError,
            "No se pudo actualizar el viaje al templo."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el viaje al templo o no tiene permisos para modificarlo.",
        };
      }

      setTempleTrips((prev) =>
        data.is_active
          ? sortTempleTrips([...prev.filter((trip) => trip.id !== id), data])
          : prev.filter((trip) => trip.id !== id)
      );
      return { data, error: null };
    },
    []
  );

  const deleteTempleTrip = useCallback(
    async (id: string): Promise<ScheduleDataResult<TempleTrip>> => {
      const { data, error: deleteError } = await db
        .from("temple_trips")
        .delete()
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (deleteError) {
        return {
          data: null,
          error: translateError(
            deleteError,
            "No se pudo eliminar el viaje al templo."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el viaje al templo o no tiene permisos para eliminarlo.",
        };
      }

      setTempleTrips((prev) => prev.filter((trip) => trip.id !== id));
      return { data, error: null };
    },
    []
  );

  const uploadTempleTripFlyer = useCallback(
    async (file: File): Promise<ScheduleDataResult<string>> => {
      try {
        const rawName = file.name || "flyer";
        const extensionMatch = /\.([a-zA-Z0-9]+)$/.exec(rawName);
        const rawExtension = extensionMatch?.[1]?.toLowerCase();
        const extension =
          rawExtension === "jpg" ||
          rawExtension === "jpeg" ||
          rawExtension === "png" ||
          rawExtension === "webp"
            ? rawExtension
            : file.type === "image/png"
              ? "png"
              : file.type === "image/webp"
                ? "webp"
                : "jpg";
        const uniqueId =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const path = `flyers/${uniqueId}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("temple-flyers")
          .upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type || undefined,
          });

        if (uploadError) {
          return {
            data: null,
            error: translateError(
              uploadError,
              "No se pudo subir el flyer. Verifique que el bucket temple-flyers exista, sea público y permita cargas de administración."
            ),
          };
        }

        const { data: publicUrlData } = supabase.storage
          .from("temple-flyers")
          .getPublicUrl(path);
        const publicUrl = publicUrlData?.publicUrl;

        if (!publicUrl) {
          return {
            data: null,
            error: "No se pudo obtener la URL pública del flyer subido.",
          };
        }

        return { data: publicUrl, error: null };
      } catch (unexpectedError) {
        return {
          data: null,
          error: translateError(
            unexpectedError,
            "No se pudo subir el flyer. Verifique su conexión e intente nuevamente."
          ),
        };
      }
    },
    []
  );

  const createBlockedDate = useCallback(
    async (input: BlockedDateInput): Promise<ScheduleDataResult<BlockedDate>> => {
      const { data, error: insertError } = await db
        .from("blocked_dates")
        .insert(input)
        .select("*")
        .single();

      if (insertError) {
        return {
          data: null,
          error: translateError(
            insertError,
            "No se pudo crear la fecha bloqueada."
          ),
        };
      }

      setBlockedDates((prev) =>
        sortBlockedDates([
          ...prev.filter((blocked) => blocked.id !== data.id),
          data,
        ])
      );
      return { data, error: null };
    },
    []
  );

  const updateBlockedDate = useCallback(
    async (
      id: string,
      patch: BlockedDateUpdate
    ): Promise<ScheduleDataResult<BlockedDate>> => {
      const { data, error: updateError } = await db
        .from("blocked_dates")
        .update(patch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return {
          data: null,
          error: translateError(
            updateError,
            "No se pudo actualizar la fecha bloqueada."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró la fecha bloqueada o no tiene permisos para modificarla.",
        };
      }

      setBlockedDates((prev) =>
        sortBlockedDates([
          ...prev.filter((blocked) => blocked.id !== id),
          data,
        ])
      );
      return { data, error: null };
    },
    []
  );

  const deleteBlockedDate = useCallback(
    async (id: string): Promise<ScheduleDataResult<BlockedDate>> => {
      const { data, error: deleteError } = await db
        .from("blocked_dates")
        .delete()
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (deleteError) {
        return {
          data: null,
          error: translateError(
            deleteError,
            "No se pudo eliminar la fecha bloqueada."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró la fecha bloqueada o no tiene permisos para eliminarla.",
        };
      }

      setBlockedDates((prev) => prev.filter((blocked) => blocked.id !== id));
      return { data, error: null };
    },
    []
  );

  const createScheduleConfig = useCallback(
    async (
      input: ScheduleConfigInput
    ): Promise<ScheduleDataResult<ScheduleConfig>> => {
      const { data, error: insertError } = await db
        .from("schedule_configs")
        .insert(input)
        .select("*")
        .single();

      if (insertError) {
        return {
          data: null,
          error: translateError(insertError, "No se pudo crear el horario."),
        };
      }

      setScheduleConfigs((prev) =>
        sortScheduleConfigs([
          ...prev.filter((config) => config.id !== data.id),
          data,
        ])
      );
      return { data, error: null };
    },
    []
  );

  const updateScheduleConfig = useCallback(
    async (
      id: string,
      patch: ScheduleConfigUpdate
    ): Promise<ScheduleDataResult<ScheduleConfig>> => {
      const { data, error: updateError } = await db
        .from("schedule_configs")
        .update(patch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (updateError) {
        return {
          data: null,
          error: translateError(
            updateError,
            "No se pudo actualizar el horario."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el horario o no tiene permisos para modificarlo.",
        };
      }

      setScheduleConfigs((prev) =>
        data.is_active
          ? sortScheduleConfigs([
              ...prev.filter((config) => config.id !== id),
              data,
            ])
          : prev.filter((config) => config.id !== id)
      );
      return { data, error: null };
    },
    []
  );

  const deleteScheduleConfig = useCallback(
    async (id: string): Promise<ScheduleDataResult<ScheduleConfig>> => {
      const { data, error: deleteError } = await db
        .from("schedule_configs")
        .delete()
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (deleteError) {
        return {
          data: null,
          error: translateError(
            deleteError,
            "No se pudo eliminar el horario."
          ),
        };
      }
      if (!data) {
        return {
          data: null,
          error:
            "No se encontró el horario o no tiene permisos para eliminarlo.",
        };
      }

      setScheduleConfigs((prev) =>
        prev.filter((config) => config.id !== id)
      );
      return { data, error: null };
    },
    []
  );

  return {
    templeTrips,
    blockedDates,
    scheduleConfigs,
    loading,
    error,
    refresh,
    createTempleTrip,
    updateTempleTrip,
    deleteTempleTrip,
    uploadTempleTripFlyer,
    createBlockedDate,
    updateBlockedDate,
    deleteBlockedDate,
    createScheduleConfig,
    updateScheduleConfig,
    deleteScheduleConfig,
  };
}
