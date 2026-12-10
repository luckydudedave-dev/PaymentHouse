import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { FundUserPanel } from "@/components/admin/FundUserPanel";
import { DepositAddressPanel } from "@/components/app/DepositAddressPanel";
import { useAllUsers } from "@/lib/admin-users";

import { PageTitle, StatCard } from "@/components/app/ui";
import { useAuth } from "@/lib/firebase/auth";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { useUsdRequests } from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/")({
  head: () => pageMeta("Admin console", "PaymentHouse platform overview for staff."),
  component: AdminOverview,
});

function PendingCard({
  to,
  label,
  count,
  detail,
  cta,
}: {
  to: "/admin/conversions" | "/admin/usd";
  label: string;
  count: number;
  detail: string;
  cta: string;
}) {
  return (
    <Link
      to={to}
      className={`group block rounded-xl border p-5 transition-colors hover:border-primary ${
        count > 0 ? "border-amber-500/40 bg-amber-500/5" : "bg-card"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {count > 0 && (
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
          </span>
        )}
      </div>

      <p className="mt-2 text-3xl font-bold">{count}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>

      <p className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">
        {cta}
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </p>
    </Link>
  );
}

function AdminOverview() {
  const { isStaff } = useAuth();
  const demoRequests = useDemoDepositRequests();
  const allUsers = useAllUsers(isStaff);
  const usdRequests = useUsdRequests();

  // Ethereum conversion summary
  const pendingConversions = demoRequests.filter((r) => r.status === "pending");
  const pendingEth = pendingConversions.reduce((sum, r) => sum + Number(r.ethAmount), 0);
  const pendingConversionUsd = pendingConversions.reduce(
    (sum, r) => sum + Number(r.estimatedUsd),
    0,
  );

  // USD requests summary
  const pendingUsd = usdRequests.filter((r) => r.status === "pending");
  const pendingWithdrawals = pendingUsd.filter((r) => r.kind === "withdrawal").length;
  const pendingTransfers = pendingUsd.filter((r) => r.kind === "transfer").length;
  const pendingUsdTotal = pendingUsd.reduce((sum, r) => sum + r.amount, 0);

  return (
    <>
      <PageTitle
        title="Admin overview"
        description="Platform totals and requests waiting for review."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Users"
          value={allUsers.loading ? "..." : allUsers.error ? "Unavailable" : allUsers.users.length}
        />

        <PendingCard
          to="/admin/conversions"
          label="Ethereum conversion requests"
          count={pendingConversions.length}
          detail={
            pendingConversions.length === 0
              ? "Nothing waiting for review"
              : `${pendingEth} ETH · ${formatUsd(pendingConversionUsd)}`
          }
          cta="Review conversions"
        />

        <PendingCard
          to="/admin/usd"
          label="Pending USD requests"
          count={pendingUsd.length}
          detail={
            pendingUsd.length === 0
              ? "Nothing waiting for review"
              : `${pendingWithdrawals} withdrawal${pendingWithdrawals === 1 ? "" : "s"} · ${pendingTransfers} transfer${pendingTransfers === 1 ? "" : "s"} · ${formatUsd(pendingUsdTotal)}`
          }
          cta="Review requests"
        />
      </div>

      <div className="mt-8">
        <FundUserPanel />
      </div>

      <div className="mt-8">
        <DepositAddressPanel />
      </div>
    </>
  );
}