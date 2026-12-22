import { useCallback, useEffect, useState } from "react";

const PASSWORD_KEY = "fs-agenda-admin-password";
const SESSION_KEY = "fs-agenda-admin-session";
const DEFAULT_PASSWORD = "Soydelrojo.1";

function readPassword(): string {
  try {
    return localStorage.getItem(PASSWORD_KEY) ?? DEFAULT_PASSWORD;
  } catch {
    return DEFAULT_PASSWORD;
  }
}

export function useAdminAuth() {
  const [isAuthed, setIsAuthed] = useState<boolean>(false);

  useEffect(() => {
    try {
      setIsAuthed(sessionStorage.getItem(SESSION_KEY) === "1");
    } catch {
      setIsAuthed(false);
    }
  }, []);

  const login = useCallback((password: string) => {
    const ok = password === readPassword();
    if (ok) {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* ignore */
      }
      setIsAuthed(true);
    }
    return ok;
  }, []);

  const logout = useCallback(() => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
    setIsAuthed(false);
  }, []);

  const changePassword = useCallback(
    (current: string, next: string) => {
      if (current !== readPassword()) {
        return { ok: false, message: "La contraseña actual no es correcta." };
      }
      if (next.length < 6) {
        return {
          ok: false,
          message: "La nueva contraseña debe tener al menos 6 caracteres.",
        };
      }
      try {
        localStorage.setItem(PASSWORD_KEY, next);
      } catch {
        return { ok: false, message: "No se pudo guardar la contraseña." };
      }
      return { ok: true, message: "Contraseña actualizada correctamente." };
    },
    []
  );

  return { isAuthed, login, logout, changePassword };
}