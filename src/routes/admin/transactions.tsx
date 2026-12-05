import { createFileRoute } from "@tanstack/react-router";

import { ActivityPanel } from "@/components/app/ActivityPanel";
import { PageTitle, Panel } from "@/components/app/ui";
import { useAuth } from "@/lib/firebase/auth";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { useUsdRequests } from "@/lib/usd-wallet";

export const Route = createFileRoute("/admin/transactions")({
  head: () => ({
    meta: [{ title: "Transaction History | Admin" }],
  }),
  component: AdminTransactionHistory,
});

function AdminTransactionHistory() {
  const { isStaff } = useAuth();
  const conversions = useDemoDepositRequests();
  const usdRequests = useUsdRequests();

  return (
    <>
      <PageTitle
        title="Transaction History"
        description="Review transaction records across the platform."
      />

      <div className="mx-auto max-w-4xl">
        {!isStaff ? (
          <Panel title="Platform transactions">
            <p className="text-sm text-destructive">
              Staff access is required to view platform transactions.
            </p>
          </Panel>
        ) : (
          <ActivityPanel
            title="Platform transactions"
            conversions={conversions}
            usdRequests={usdRequests}
            showUser
          />
        )}
      </div>
    </>
  );
}