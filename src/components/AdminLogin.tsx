import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Lock,
  LogIn,
  Loader2,
  ShieldCheck,
  UserPlus,
} from "lucide-react";

type AuthMode = "sign_in" | "sign_up";

interface AuthActionResult {
  error: string | null;
  message?: string | null;
}

interface Props {
  onSignIn: (
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  onSignUp?: (
    email: string,
    password: string,
    fullName: string,
    unit: string
  ) => Promise<AuthActionResult>;
}

export default function AdminLogin({ onSignIn, onSignUp }: Props) {
  const [mode, setMode] = useState<AuthMode>("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [unit, setUnit] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canSignUp = Boolean(onSignUp);
  const isSignUp = mode === "sign_up";

  const switchMode = (nextMode: AuthMode) => {
    if (loading || nextMode === mode) return;
    setMode(nextMode);
    setPassword("");
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      setError("Ingrese su correo electrónico.");
      return;
    }
    if (!password) {
      setError("Ingrese su contraseña.");
      return;
    }

    if (isSignUp) {
      if (!onSignUp) return;
      if (!fullName.trim()) {
        setError("Ingrese su nombre completo.");
        return;
      }
      if (!unit.trim()) {
        setError("Ingrese su barrio o rama.");
        return;
      }
      if (password.length < 6) {
        setError("La contraseña debe tener al menos 6 caracteres.");
        return;
      }
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const result = isSignUp && onSignUp
        ? await onSignUp(
            normalizedEmail,
            password,
            fullName.trim(),
            unit.trim()
          )
        : await onSignIn(normalizedEmail, password);

      if (result.error) {
        setError(result.error);
      } else if (result.message) {
        setSuccess(result.message);
      }
    } catch {
      setError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setLoading(false);
    }
  };

  const submitDisabled =
    loading ||
    !email.trim() ||
    !password ||
    (isSignUp && (!fullName.trim() || !unit.trim()));

  return (
    <div className="mx-auto max-w-md">
      <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
        <CardHeader className="border-b border-slate-100 text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100">
            <Lock className="h-7 w-7 text-emerald-700" />
          </div>
          <CardTitle className="font-serif text-xl text-emerald-900">
            Acceso del sistema
          </CardTitle>
          <CardDescription>
            Ingrese con su correo y contraseña para continuar.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          {canSignUp && (
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchMode("sign_in")}
                disabled={loading}
                aria-pressed={!isSignUp}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  !isSignUp
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "text-slate-600 hover:bg-white hover:text-emerald-800"
                }`}
              >
                <LogIn className="h-4 w-4" />
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => switchMode("sign_up")}
                disabled={loading}
                aria-pressed={isSignUp}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  isSignUp
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "text-slate-600 hover:bg-white hover:text-emerald-800"
                }`}
              >
                <UserPlus className="h-4 w-4" />
                Crear cuenta
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="auth-full-name">Nombre completo</Label>
                  <Input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Ej. Juan Pérez"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="auth-unit">Barrio / Rama</Label>
                  <Input
                    id="auth-unit"
                    type="text"
                    autoComplete="organization"
                    placeholder="Ej. Barrio Posadas Centro"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    disabled={loading}
                    required
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="auth-email">Correo electrónico</Label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="correo@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="auth-password">Contraseña</Label>
              <Input
                id="auth-password"
                type="password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                required
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </p>
            )}

            {success && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {success}
              </p>
            )}

            <Button
              type="submit"
              className="w-full gap-2 bg-emerald-700 hover:bg-emerald-800"
              disabled={submitDisabled}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isSignUp ? "Creando cuenta..." : "Ingresando..."}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {isSignUp ? "Crear cuenta" : "Iniciar sesión"}
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
