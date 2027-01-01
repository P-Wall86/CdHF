import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Profile, ProfileRole } from "@/types/database";
import { profileRoleLabels } from "@/utils/roles";

interface Props {
  profile: Profile | null;
  role: ProfileRole | null;
  isAdmin?: boolean;
  className?: string;
  children?: ReactNode;
}

export default function SessionSummaryCard({
  profile,
  role,
  isAdmin = false,
  className = "",
  children,
}: Props) {
  return (
    <div
      className={`flex flex-col items-center gap-4 rounded-2xl border border-line bg-white p-6 text-center tabular-nums shadow-md sm:flex-row sm:items-center sm:justify-between sm:text-left ${className}`}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
          <span className="font-serif text-xl font-bold leading-snug text-emerald-900">
            {profile?.full_name || "Sesión iniciada"}
          </span>
          <Badge
            className="border-emerald-200 bg-emerald-50 text-emerald-800"
            variant="outline"
          >
            {role
              ? profileRoleLabels[role]
              : isAdmin
                ? profileRoleLabels.admin
                : "Sin rol asignado"}
          </Badge>
        </div>
        {profile?.unit && (
          <p className="text-sm text-slate-600">{profile.unit}</p>
        )}
      </div>
      {children}
    </div>
  );
}
