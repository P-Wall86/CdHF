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
import { Lock, ShieldCheck } from "lucide-react";

interface Props {
  onLogin: (password: string) => boolean;
}

export default function AdminLogin({ onLogin }: Props) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = onLogin(password);
    if (!ok) {
      setError("Contraseña incorrecta. Intente nuevamente.");
      setPassword("");
    } else {
      setError(null);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <Card className="rounded-2xl border-emerald-900/10 bg-white shadow-md">
        <CardHeader className="border-b border-slate-100 text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100">
            <Lock className="h-7 w-7 text-emerald-700" />
          </div>
          <CardTitle className="font-serif text-xl text-emerald-900">
            Acceso de administrador
          </CardTitle>
          <CardDescription>
            Ingrese la contraseña para gestionar las solicitudes de citas.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="admin-password">Contraseña</Label>
              <Input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </p>
            )}
            <Button
              type="submit"
              className="w-full gap-2 bg-emerald-700 hover:bg-emerald-800"
              disabled={!password}
            >
              <ShieldCheck className="h-4 w-4" />
              Ingresar
            </Button>
            <p className="text-center text-xs text-slate-400">
              Usuario: <span className="font-semibold">Admin</span>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}