import { createFileRoute } from "@tanstack/react-router";

import { PageTitle } from "@/components/app/ui";
import { DeductUserPanel } from "@/components/admin/DeductUserPanel";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/deduct")({
  head: () => pageMeta("Deduct balance", "Remove Ethereum or total balance from a user."),
  component: AdminDeduct,
});

function AdminDeduct() {
  return (
    <>
      <PageTitle
        title="Deduct balance"
        description="Remove an amount, or a user's entire Ethereum or total balance."
      />
      <div className="max-w-xl">
        <DeductUserPanel />
      </div>
    </>
  );
}