import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { Profile, ProfileRole } from "@/types/database";
import { isValidProfileRole } from "@/utils/roles";
import { isValidUsernameInput, toAuthEmail } from "@/utils/auth";

export interface AuthActionResult {
  ok: boolean;
  error: string | null;
  message: string | null;
}

export interface CreateManagedUserInput {
  username: string;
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
    return "Usuario o contraseña incorrectos.";
  }
  if (message.includes("email not confirmed")) {
    return "La cuenta no está habilitada para iniciar sesión. Consulte a administración.";
  }
  if (message.includes("invalid email")) {
    return "El usuario ingresado no es válido.";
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

interface RpcRoleFlags {
  isAdmin: boolean;
  canRequestItinerant: boolean;
}

async function fetchRpcRoleFlags(): Promise<RpcRoleFlags | null> {
  try {
    const [adminRes, itinerantRes] = await Promise.all([
      supabase.rpc("is_admin"),
      supabase.rpc("can_request_itinerant"),
    ]);
    if (adminRes.error && itinerantRes.error) return null;
    const rpcIsAdmin = !adminRes.error && adminRes.data === true;
    const rpcCanItinerant =
      (!itinerantRes.error && itinerantRes.data === true) || rpcIsAdmin;
    return {
      isAdmin: rpcIsAdmin,
      canRequestItinerant: rpcCanItinerant,
    };
  } catch {
    return null;
  }
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [rpcRoles, setRpcRoles] = useState<RpcRoleFlags | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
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
          setRpcRoles(null);
          setProfileError(null);
          setLoading(false);
        }
      } catch (error) {
        console.error("Error inesperado al recuperar la sesión:", error);
        if (!active) return;
        setUser(null);
        setProfile(null);
        setRpcRoles(null);
        setProfileError(null);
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
          setRpcRoles(null);
          setProfileError(null);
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
      setRpcRoles(null);
      setProfileError(null);
      return;
    }

    let active = true;
    setProfile(null);
    setRpcRoles(null);
    setProfileError(null);
    setLoading(true);

    void (async () => {
      try {
        const [profileResult, rpcFlags] = await Promise.all([
          supabase
            .from("profiles")
            .select("*")
            .eq("id", userId)
            .maybeSingle(),
          fetchRpcRoleFlags(),
        ]);

        if (!active) return;
        setRpcRoles(rpcFlags);
        const { data, error } = profileResult;
        if (error) {
          console.error("Error al cargar el perfil:", error.message);
          setProfile(null);
          setProfileError(error.message);
        } else if (!data) {
          setProfile(null);
          setProfileError(
            "No se encontró el perfil del usuario en la base de datos."
          );
        } else {
          setProfile(data);
          setProfileError(null);
        }
      } catch (error) {
        if (!active) return;
        console.error("Error inesperado al cargar el perfil:", error);
        setProfile(null);
        setProfileError("No se pudo cargar el perfil del usuario.");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user?.id]);

  const role: ProfileRole | null = profile?.role ?? null;
  const isAdmin = profile
    ? profile.role === "admin"
    : (rpcRoles?.isAdmin ?? false);
  const isThfLeader = profile?.role === "thf_leader";
  const isConsultant = profile?.role === "consultant";
  const canRequestItinerant = profile
    ? isAdmin || isThfLeader || isConsultant
    : (rpcRoles?.canRequestItinerant ?? rpcRoles?.isAdmin ?? false);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!user?.id) {
      setProfile(null);
      setRpcRoles(null);
      setProfileError(null);
      return null;
    }
    try {
      const [{ data, error }, rpcFlags] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("id", user.id)
          .maybeSingle(),
        fetchRpcRoleFlags(),
      ]);
      setRpcRoles(rpcFlags);
      if (error) {
        console.error("Error al actualizar el perfil:", error.message);
        setProfileError(error.message);
        return null;
      }
      if (!data) {
        setProfileError(
          "No se encontró el perfil del usuario en la base de datos."
        );
        return null;
      }
      setProfile(data);
      setProfileError(null);
      return data;
    } catch (error) {
      console.error("Error inesperado al actualizar el perfil:", error);
      setProfileError("No se pudo cargar el perfil del usuario.");
      return null;
    }
  }, [user?.id]);

  // Re-check the profile role when returning to the tab so DB role changes
  // are reflected without requiring a full sign-out/sign-in.
  useEffect(() => {
    if (!user?.id) return;
    const handleFocus = () => {
      void refreshProfile();
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [user?.id, refreshProfile]);

  const signIn = useCallback(
    async (identifier: string, password: string): Promise<AuthActionResult> => {
      const normalizedIdentifier = identifier.trim();
      if (!normalizedIdentifier || !password) {
        return {
          ok: false,
          error: "Ingrese su usuario y contraseña.",
          message: null,
        };
      }
      if (!isValidUsernameInput(normalizedIdentifier)) {
        return {
          ok: false,
          error: "El usuario ingresado no tiene un formato válido.",
          message: null,
        };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: toAuthEmail(normalizedIdentifier),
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

      const username = input.username.trim();
      const email = toAuthEmail(username);
      const fullName = input.fullName.trim();
      const unit = input.unit.trim();

      if (!username || !input.password || !fullName) {
        return {
          ok: false,
          error: "Complete el usuario, la contraseña y el nombre completo.",
          message: null,
        };
      }
      if (!isValidUsernameInput(username)) {
        return {
          ok: false,
          error:
            "El usuario solo puede contener letras, números, puntos, guiones bajos o guiones (o ser un correo electrónico válido).",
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
      if (!isValidProfileRole(input.role)) {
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
        "quick-task",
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
      profileError,
      role,
      isAdmin,
      isThfLeader,
      isConsultant,
      canRequestItinerant,
      loading,
      signIn,
      signOut,
      createManagedUser,
      refreshProfile,
    }),
    [
      user,
      profile,
      profileError,
      role,
      isAdmin,
      isThfLeader,
      isConsultant,
      canRequestItinerant,
      loading,
      signIn,
      signOut,
      createManagedUser,
      refreshProfile,
    ]
  );
}
