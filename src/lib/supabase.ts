import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const supabaseAnonKey =
  (
    import.meta.env.VITE_SUPABASE_ANON_KEY ??
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    ""
  ).trim();

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function createSupabaseClient(): {
  client: SupabaseClient<Database> | null;
  error: string | null;
} {
  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      client: null,
      error:
        "Faltan las variables de entorno VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (o VITE_SUPABASE_PUBLISHABLE_KEY). Configúrelas en el entorno de despliegue y vuelva a publicar la aplicación.",
    };
  }

  if (!isValidHttpUrl(supabaseUrl)) {
    return {
      client: null,
      error:
        "La variable de entorno VITE_SUPABASE_URL no contiene una URL HTTP o HTTPS válida.",
    };
  }

  try {
    return {
      client: createClient<Database>(supabaseUrl, supabaseAnonKey),
      error: null,
    };
  } catch (error) {
    const detail =
      error instanceof Error && error.message ? ` (${error.message})` : "";
    return {
      client: null,
      error: `No se pudo inicializar la conexión con Supabase.${detail}`,
    };
  }
}

const config = createSupabaseClient();

export const supabaseConfigError = config.error;
export const isSupabaseConfigured = config.client !== null;

// Hooks only run after App verifies that supabaseConfigError is null.
export const supabase = config.client as SupabaseClient<Database>;
