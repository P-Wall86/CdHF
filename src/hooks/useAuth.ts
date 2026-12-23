import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Profile, ProfileRole } from "@/types/database";

export interface AuthActionResult {
  ok: boolean;
  error: string | null;
  message: string | null;
}

export interface CreateManagedUserInput {
  email: string;
  password: string;
  fullName: string;
  unit: string;
  role: ProfileRole;
}

function translateAuthError(error: unknown, fallback: string): string {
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
  if (!message) return fallback;

  if (message.includes("invalid login credentials")) {
    return "Correo electrónico o contraseña incorrectos.";
  }
  if (message.includes("email not confirmed")) {
    return "Debe confirmar su correo electrónico antes de iniciar sesión.";
  }
  if (message.includes("invalid email")) {
    return "El correo electrónico no es válido.";
  }
  if (message.includes("rate limit") || message.includes("too many requests")) {
    return "Demasiados intentos. Intente nuevamente en unos minutos.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "No se pudo conectar con el servidor. Verifique su conexión.";
  }
  if (message.includes("auth session missing")) {
    return "Debe iniciar sesión para continuar.";
  }
  if (message.includes("jwt expired")) {
    return "La sesión ha expirado. Inicie sesión nuevamente.";
  }

  return fallback;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const loadSession = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (!active) return;
        if (error) {
          console.error("Error al recuperar la sesión:", error.message);
        }
        const sessionUser = session?.user ?? null;
        setUser(sessionUser);
        if (!sessionUser) {
          setProfile(null);
          setLoading(false);
        }
      } catch (error) {
        console.error("Error inesperado al recuperar la sesión:", error);
        if (!active) return;
        setUser(null);
        setProfile(null);
        setLoading(false);
      }
    };

    void loadSession();

    try {
      const {
        data: { subscription: authSubscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (!nextUser) {
          setProfile(null);
          setLoading(false);
        }
      });
      subscription = authSubscription;
    } catch (error) {
      console.error("No se pudo suscribir a los cambios de sesión:", error);
      if (active) setLoading(false);
    }

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setProfile(null);
      return;
    }

    let active = true;
    setProfile(null);
    setLoading(true);

    void (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", userId)
          .maybeSingle();

        if (!active) return;
        if (error) {
          console.error("Error al cargar el perfil:", error.message);
          setProfile(null);
        } else {
          setProfile(data);
        }
      } catch (error) {
        if (!active) return;
        console.error("Error inesperado al cargar el perfil:", error);
        setProfile(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user?.id]);

  const role: ProfileRole | null = profile?.role ?? null;
  const isAdmin = role === "admin";
  const isThfLeader = role === "thf_leader";

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      const normalizedEmail = email.trim();
      if (!normalizedEmail || !password) {
        return {
          ok: false,
          error: "Ingrese su correo electrónico y contraseña.",
          message: null,
        };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        return {
          ok: false,
          error: translateAuthError(error, "No se pudo iniciar sesión."),
          message: null,
        };
      }

      return {
        ok: true,
        error: null,
        message: "Sesión iniciada correctamente.",
      };
    },
    []
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return {
        ok: false,
        error: translateAuthError(error, "No se pudo cerrar sesión."),
        message: null,
      };
    }

    return {
      ok: true,
      error: null,
      message: "Sesión cerrada correctamente.",
    };
  }, []);

  const createManagedUser = useCallback(
    async (input: CreateManagedUserInput): Promise<AuthActionResult> => {
      if (!isAdmin) {
        return {
          ok: false,
          error: "Solo la administración puede crear usuarios.",
          message: null,
        };
      }

      const email = input.email.trim();
      const fullName = input.fullName.trim();
      const unit = input.unit.trim();

      if (!email || !input.password || !fullName) {
        return {
          ok: false,
          error: "Complete el correo, la contraseña y el nombre completo.",
          message: null,
        };
      }
      if (input.password.length < 6) {
        return {
          ok: false,
          error: "La contraseña debe tener al menos 6 caracteres.",
          message: null,
        };
      }
      if (input.role !== "admin" && input.role !== "thf_leader") {
        return {
          ok: false,
          error: "Seleccione un rol válido.",
          message: null,
        };
      }

      // Admin-only user creation goes through an Edge Function.
      // The Edge Function must verify the caller's JWT and confirm
      // profiles.role === "admin" before calling
      // supabase.auth.admin.createUser() with the service_role key.
      const { data, error } = await supabase.functions.invoke(
        "admin-create-user",
        {
          body: {
            email,
            password: input.password,
            full_name: fullName,
            unit: unit || null,
            role: input.role,
          },
        }
      );

      if (error) {
        // supabase-js wraps non-2xx function responses as FunctionsHttpError;
        // try to surface the server-provided message when available.
        let serverMessage: string | null = null;
        try {
          const context = (error as { context?: Response }).context;
          if (context && typeof context.json === "function") {
            const payload = (await context.clone().json()) as {
              error?: unknown;
            };
            if (typeof payload?.error === "string" && payload.error.trim()) {
              serverMessage = payload.error;
            }
          }
        } catch {
          // ignore parse errors and fall back to generic translation
        }
        return {
          ok: false,
          error:
            serverMessage ??
            translateAuthError(error, "No se pudo crear el usuario."),
          message: null,
        };
      }

      const serverError =
        data && typeof data === "object" && "error" in data
          ? (data as { error?: unknown }).error
          : null;
      if (typeof serverError === "string" && serverError.trim()) {
        return { ok: false, error: serverError, message: null };
      }

      return {
        ok: true,
        error: null,
        message: "Usuario creado correctamente.",
      };
    },
    [isAdmin]
  );

  return useMemo(
    () => ({
      user,
      profile,
      role,
      isAdmin,
      isThfLeader,
      loading,
      signIn,
      signOut,
      createManagedUser,
    }),
    [
      user,
      profile,
      role,
      isAdmin,
      isThfLeader,
      loading,
      signIn,
      signOut,
      createManagedUser,
    ]
  );
}
