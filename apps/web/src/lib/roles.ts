import type { Me } from "../App";

export function workspacePath(role: Me["role"]) {
  if (role === "admin" || role === "super_admin") return "/admin";
  return `/${role}`;
}

export function roleName(role: string) {
  if (role === "super_admin") return "Super admin";
  if (role === "admin") return "Admin";
  if (role === "trainer") return "Trainer";
  if (role === "member") return "Member";
  return role.replaceAll("_", " ");
}
