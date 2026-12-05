import { Outlet, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  CreditCard,
  DollarSign,
  LayoutDashboard,
  ReceiptText,
  Settings,
} from "lucide-react";

import {
  AppShell,
  ScreenLoader,
  useGuard,
  type NavItem,
} from "@/components/app/AppShell";

const NAV: NavItem[] = [
  {
    to: "/dashboard",
    label: "Overview",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    to: "/dashboard/transactions",
    label: "Transaction History",
    icon: ReceiptText,
  },
  {
    to: "/dashboard/Ethereum",
    label: "Ethereum",
    icon: ArrowLeftRight,
  },
  {
    to: "/dashboard/USD",
    label: "USD",
    icon: DollarSign,
  },
 
  {
    to: "/dashboard/settings",
    label: "Settings",
    icon: Settings,
  },
];

/** Signed-in user area. Client-only: auth state lives in the browser. */
export const Route = createFileRoute("/dashboard")({
  ssr: false,
  component: DashboardLayout,
});

function DashboardLayout() {
  const allowed = useGuard("user");

  if (!allowed) {
    return <ScreenLoader />;
  }

  return (
    <AppShell items={NAV} area="user">
      <Outlet />
    </AppShell>
  );
}