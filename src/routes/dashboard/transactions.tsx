import { createFileRoute } from "@tanstack/react-router";

import { ActivityPanel } from "@/components/app/ActivityPanel";
import { PageTitle } from "@/components/app/ui";
import { useAuth } from "@/lib/firebase/auth";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { useReceivedTransfers, useUsdRequests } from "@/lib/usd-wallet";

export const Route = createFileRoute("/dashboard/transactions")({
  head: () => ({
    meta: [{ title: "Transaction History | PaymentHouse" }],
  }),
  component: TransactionHistory,
});

function TransactionHistory() {
  const { user } = useAuth();
  const conversions = useDemoDepositRequests(user?.uid);
  const usdRequests = useUsdRequests(user?.uid);
  const received = useReceivedTransfers(user?.uid);

  return (
    <>
      <PageTitle
        title="Transaction History"
        description="Review your account transaction records."
      />

      <div className="mx-auto max-w-3xl">
        <ActivityPanel
          title="Your transactions"
          conversions={conversions}
          usdRequests={usdRequests}
          received={received}
        />
      </div>
    </>
  );
}