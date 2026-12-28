import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { AuditLog, Database } from "@/types/database";

type Tables = Database["public"]["Tables"];
type AuditLogsTable = Tables["audit_logs"];

type Flatten<T> = { [K in keyof T]: T[K] };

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

export type AuditLogRow = Flatten<AuditLogsTable["Row"]>;

export interface AuditLogsResult {
  data: AuditLog[] | null;
  error: string | null;
}

function translateError(error: unknown, fallback: string): string {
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
    message.includes("row-level security") ||
    message.includes("permission denied")
  ) {
    return "No tiene permisos para consultar el historial.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "No se pudo conectar con el servidor. Verifique su conexión.";
  }
  return fallback;
}

const MAX_LOGS = 200;

export function useAuditLogs(enabled: boolean) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<AuditLogsResult> => {
    if (!enabled) {
      setLogs([]);
      setError(null);
      setLoading(false);
      return { data: [], error: null };
    }

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await db
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(MAX_LOGS);

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }

      if (queryError) {
        const message = translateError(
          queryError,
          "No se pudo cargar el historial de actividad."
        );
        setError(message);
        setLoading(false);
        return { data: null, error: message };
      }

      const rows = (data ?? []) as AuditLog[];
      setLogs(rows);
      setLoading(false);
      return { data: rows, error: null };
    } catch (unexpectedError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return { data: null, error: "La operación fue cancelada." };
      }
      const message = translateError(
        unexpectedError,
        "No se pudo cargar el historial de actividad."
      );
      setError(message);
      setLoading(false);
      return { data: null, error: message };
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      requestIdRef.current += 1;
      setLogs([]);
      setError(null);
      setLoading(false);
      return;
    }
    void refresh();
  }, [enabled, refresh]);

  return { logs, loading, error, refresh };
}
