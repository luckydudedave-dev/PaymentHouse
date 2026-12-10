import { Outlet, createFileRoute } from "@tanstack/react-router";
import { LayoutDashboard, MinusCircle, ReceiptText, Users } from "lucide-react";

import { AppShell, ScreenLoader, useGuard, type NavItem } from "@/components/app/AppShell";

const NAV: NavItem[] = [
  {
    to: "/admin",
    label: "Overview",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    to: "/admin/transactions",
    label: "Transaction History",
    icon: ReceiptText,
  },
  {
    to: "/admin/users",
    label: "Users",
    icon: Users,
  },
  {
    to: "/admin/deduct",
    label: "Deduct Balance",
    icon: MinusCircle,
  },
];

/** Staff-only console. Client-only; Firestore rules enforce access. */
export const Route = createFileRoute("/admin")({
  ssr: false,
  component: AdminLayout,
});

function AdminLayout() {
  const allowed = useGuard("staff");

  if (!allowed) {
    return <ScreenLoader label="Checking admin access..." />;
  }

  return (
    <AppShell items={NAV} area="staff">
      <Outlet />
    </AppShell>
  );
}