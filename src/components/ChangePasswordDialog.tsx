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
import { KeyRound } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChangePassword: (
    current: string,
    next: string
  ) => { ok: boolean; message: string };
}

export default function ChangePasswordDialog({
  open,
  onOpenChange,
  onChangePassword,
}: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const reset = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setFeedback(null);
  };

  const handleSave = () => {
    if (next !== confirm) {
      setFeedback({ ok: false, message: "Las contraseñas no coinciden." });
      return;
    }
    const result = onChangePassword(current, next);
    setFeedback(result);
    if (result.ok) {
      setTimeout(() => {
        reset();
        onOpenChange(false);
      }, 900);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-emerald-900">
            <KeyRound className="h-5 w-5 text-emerald-700" />
            Cambiar contraseña
          </DialogTitle>
          <DialogDescription>
            Actualice la contraseña de administrador del sistema.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="current-pass">Contraseña actual</Label>
            <Input
              id="current-pass"
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-pass">Nueva contraseña</Label>
            <Input
              id="new-pass"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-pass">Confirmar nueva contraseña</Label>
            <Input
              id="confirm-pass"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {feedback && (
            <p
              className={`rounded-lg border px-3 py-2 text-sm ${
                feedback.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {feedback.message}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            className="bg-emerald-700 hover:bg-emerald-800"
            onClick={handleSave}
            disabled={!current || !next || !confirm}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}