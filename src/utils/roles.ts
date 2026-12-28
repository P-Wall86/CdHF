import type { ProfileRole } from "@/types/database";

export const profileRoleLabels: Record<ProfileRole, string> = {
  admin: "Administración",
  consultant: "Consultor",
  thf_leader: "Líder T&HF",
};

export const assignableProfileRoles: ProfileRole[] = [
  "admin",
  "consultant",
  "thf_leader",
];

export function isValidProfileRole(value: unknown): value is ProfileRole {
  return (
    typeof value === "string" &&
    assignableProfileRoles.includes(value as ProfileRole)
  );
}
