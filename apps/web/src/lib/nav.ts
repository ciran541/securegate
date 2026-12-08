import type { Role } from "@securegate/shared";
import { Building2, CalendarCheck, LayoutDashboard, UserPlus, Users, UsersRound, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
}

/**
 * Sidebar entries per role. Hiding a link is only convenience: the API refuses anything a
 * role may not do (and pages show "no access" if someone types the URL).
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "GUARD"] },
  { href: "/visits", label: "Visits", icon: CalendarCheck, roles: ["ADMIN", "GUARD"] },
  { href: "/visitors", label: "Visitors", icon: UsersRound, roles: ["ADMIN", "GUARD"] },
  { href: "/properties", label: "Properties", icon: Building2, roles: ["ADMIN", "GUARD"] },
  { href: "/users", label: "Users", icon: Users, roles: ["ADMIN"] },
  { href: "/my-visits", label: "My visits", icon: CalendarCheck, roles: ["RESIDENT"] },
  { href: "/my-visits/new", label: "Invite a guest", icon: UserPlus, roles: ["RESIDENT"] },
];

/** Where each role lands after logging in. */
export const homeFor = (role: Role) => (role === "RESIDENT" ? "/my-visits" : "/dashboard");

/** Only allow same-site relative paths in ?next= (never "//evil.example" or "https://…"). */
export function safeNextPath(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : null;
}
