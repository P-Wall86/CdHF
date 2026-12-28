import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  UserPlus,
} from "lucide-react";
import type {
  AuthActionResult,
  CreateManagedUserInput,
} from "@/hooks/useAuth";
import type { ProfileRole } from "@/types/database";
import {
  assignableProfileRoles,
  isValidProfileRole,
  profileRoleLabels,
} from "@/utils/roles";
import { isValidUsernameInput } from "@/utils/auth";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateUser: (input: CreateManagedUserInput) => Promise<AuthActionResult>;
}

export default function CreateUserDialog({
  open,
  onOpenChange,
  onCreateUser,
}: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [unit, setUnit] = useState("");
  const [role, setRole] = useState<ProfileRole>("thf_leader");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const clearFields = () => {
    setUsername("");
    setPassword("");
    setFullName("");
    setUnit("");
    setRole("thf_leader");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (loading) return;
    if (!nextOpen) {
      clearFields();
      setError(null);
      setSuccess(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedUsername = username.trim();
    const normalizedName = fullName.trim();
    const normalizedUnit = unit.trim();

    if (!normalizedUsername || !password || !normalizedName) {
      setError("Complete el usuario, la contraseña y el nombre completo.");
      setSuccess(null);
      return;
    }
    if (!isValidUsernameInput(normalizedUsername)) {
      setError(
        "El usuario solo puede contener letras, números, puntos, guiones bajos o guiones (o ser un correo electrónico válido)."
      );
      setSuccess(null);
      return;
    }
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      setSuccess(null);
      return;
    }
    if (!isValidProfileRole(role)) {
      setError("Seleccione un rol válido.");
      setSuccess(null);
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const result = await onCreateUser({
        username: normalizedUsername,
        password,
        fullName: normalizedName,
        unit: normalizedUnit,
        role,
      });

      if (result.error) {
        setError(result.error);
      } else {
        setSuccess(result.message ?? "Usuario creado correctamente.");
        clearFields();
      }
    } catch {
      setError("Ocurrió un error inesperado. Intente nuevamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-emerald-900">
            <UserPlus className="h-5 w-5 text-emerald-700" />
            Crear usuario
          </DialogTitle>
          <DialogDescription>
            Cree una cuenta para administración, consultor o líder T&HF. La
            cuenta podrá iniciar sesión con el usuario y la contraseña
            indicados.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="create-user-username">Usuario</Label>
            <Input
              id="create-user-username"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Ej. consultorlanus"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
              required
            />
            <p className="text-xs text-slate-500">
              Letras, números, puntos, guiones o guiones bajos, sin espacios.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-user-password">Contraseña</Label>
            <Input
              id="create-user-password"
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo 6 caracteres"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-user-name">Nombre completo</Label>
            <Input
              id="create-user-name"
              type="text"
              autoComplete="off"
              placeholder="Ej. Juan Pérez"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-user-unit">Barrio / Rama</Label>
            <Input
              id="create-user-unit"
              type="text"
              autoComplete="off"
              placeholder="Ej. Barrio Posadas Centro"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              disabled={loading}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-user-role">Rol</Label>
            <Select
              value={role}
              onValueChange={(value) => setRole(value as ProfileRole)}
              disabled={loading}
            >
              <SelectTrigger id="create-user-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assignableProfileRoles.map((value) => (
                  <SelectItem key={value} value={value}>
                    {profileRoleLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-slate-500">
              Consultores y líderes T&HF pueden solicitar turnos itinerantes;
              solo administración puede aprobarlos y gestionar el sistema.
            </p>
          </div>

          {error && (
            <p className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          {success && (
            <p className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{success}</span>
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={loading}
            >
              Cerrar
            </Button>
            <Button
              type="submit"
              className="gap-2 bg-emerald-700 hover:bg-emerald-800"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {loading ? "Creando usuario..." : "Crear usuario"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
