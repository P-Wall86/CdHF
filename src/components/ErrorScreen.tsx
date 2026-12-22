import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  title: string;
  message: string;
  detail?: string;
  onRetry?: () => void;
}

export default function ErrorScreen({
  title,
  message,
  detail,
  onRetry,
}: Props) {
  const handleRetry = onRetry ?? (() => window.location.reload());

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-emerald-50 via-slate-50 to-slate-100 px-6 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-md">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50">
          <AlertCircle className="h-7 w-7 text-rose-700" />
        </div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-rose-700">
          Agenda CdHF · Estaca Posadas
        </p>
        <h1 className="mt-2 font-serif text-2xl font-bold text-emerald-900">
          {title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{message}</p>
        {detail && (
          <pre className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs text-slate-500">
            {detail}
          </pre>
        )}
        <Button
          type="button"
          className="mt-6 gap-2 bg-emerald-700 hover:bg-emerald-800"
          onClick={handleRetry}
        >
          <RefreshCw className="h-4 w-4" />
          Reintentar
        </Button>
      </div>
    </div>
  );
}
