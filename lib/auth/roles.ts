export type AppRole = "admin" | "supervisor" | "employee";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Administrador",
  supervisor: "Supervisor",
  employee: "Empleado",
};

/** Permisos de UI derivados del rol (la BD los vuelve a validar con RLS). */
export function can(role: AppRole) {
  return {
    manageCompany: role === "admin",
    manageUsers: role === "admin",
    manageEmployees: role === "admin" || role === "supervisor",
    seeCompensation: role === "admin",
    enrollFaces: role === "admin" || role === "supervisor",
  };
}
