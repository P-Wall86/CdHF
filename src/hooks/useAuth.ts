import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Profile, ProfileRole } from "@/types/database";

export interface AuthActionResult {
  ok: boolean;
  error: string | null;
  message: string | null;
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
  if (
    message.includes("already registered") ||
    message.includes("already been registered")
  ) {
    return "Ya existe una cuenta con este correo electrónico.";
  }
  if (message.includes("password should be at least")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (message.includes("new password should be different")) {
    return "La nueva contraseña debe ser diferente a la actual.";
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

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
      unit: string
    ): Promise<AuthActionResult> => {
      const normalizedEmail = email.trim();
      if (!normalizedEmail || !password) {
        return {
          ok: false,
          error: "Ingrese su correo electrónico y contraseña.",
          message: null,
        };
      }
      if (password.length < 6) {
        return {
          ok: false,
          error: "La contraseña debe tener al menos 6 caracteres.",
          message: null,
        };
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim() || null,
            unit: unit.trim() || null,
          },
        },
      });

      if (error) {
        return {
          ok: false,
          error: translateAuthError(error, "No se pudo crear la cuenta."),
          message: null,
        };
      }

      return {
        ok: true,
        error: null,
        message: data.session
          ? "Cuenta creada correctamente."
          : "Cuenta creada. Revise su correo electrónico para confirmar el registro.",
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

  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (newPassword.length < 6) {
        return {
          ok: false,
          error: "La nueva contraseña debe tener al menos 6 caracteres.",
          message: null,
        };
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        return {
          ok: false,
          error: translateAuthError(
            error,
            "No se pudo actualizar la contraseña."
          ),
          message: null,
        };
      }

      return {
        ok: true,
        error: null,
        message: "Contraseña actualizada correctamente.",
      };
    },
    []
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
      signUp,
      signOut,
      updatePassword,
    }),
    [
      user,
      profile,
      role,
      isAdmin,
      isThfLeader,
      loading,
      signIn,
      signUp,
      signOut,
      updatePassword,
    ]
  );
}
