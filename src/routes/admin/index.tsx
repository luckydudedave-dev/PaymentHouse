import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ExternalLink, XCircle } from "lucide-react";
import { toast } from "sonner";
import { FundUserPanel } from "@/components/admin/FundUserPanel";
import { DepositAddressPanel } from "@/components/app/DepositAddressPanel";

import { PageTitle, StatCard, Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { useRequests, useUsers } from "@/lib/data/hooks";
import { useAuth } from "@/lib/firebase/auth";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { approveConversion, rejectConversion } from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/")({
  head: () => pageMeta("Admin console", "PaymentHouse platform overview for staff."),
  component: AdminOverview,
});

function AdminOverview() {
  const users = useUsers();
  const deps = useRequests("deposit");
  const wds = useRequests("withdrawal");

  const { user, isStaff } = useAuth();
  const demoRequests = useDemoDepositRequests();

  const [processing, setProcessing] = useState<string | null>(null);

  const pending = (items?: { status: string }[]) =>
    (items ?? []).filter((item) => item.status === "pending").length;

  async function reviewRequest(id: string, status: "approved" | "rejected") {
    if (!isStaff) {
      toast.error("You do not have permission to review requests.");
      return;
    }

    if (!user?.email) {
      toast.error("Your administrator account email is unavailable.");
      return;
    }

    setProcessing(id);

    try {
      if (status === "approved") {
        await approveConversion(id, user.email);
        toast.success("Approved. ETH removed and USD credited to the user.");
      } else {
        await rejectConversion(id, user.email);
        toast.success("Rejected. ETH returned to the user.");
      }
    } catch (error) {
      console.error("Request review failed:", error);
      toast.error(error instanceof Error ? error.message : "Could not update this request.");
    } finally {
      setProcessing(null);
    }
  }

  return (
    <>
      <PageTitle
        title="Admin overview"
        description="Platform totals and requests waiting for review."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Users"
          value={users.loading ? "..." : users.error ? "Unavailable" : (users.data?.length ?? 0)}
        />
        <StatCard
          label="Pending deposits"
          value={deps.loading ? "..." : deps.error ? "Unavailable" : pending(deps.data)}
        />
        <StatCard
          label="Pending withdrawals"
          value={wds.loading ? "..." : wds.error ? "Unavailable" : pending(wds.data)}
        />
      </div>

      <div className="mt-8">
        <FundUserPanel />
      </div>

      <div className="mt-8">
        <DepositAddressPanel />
      </div>

      <div className="mt-8">
        <Panel title="Conversion requests">
          {!isStaff ? (
            <p className="text-sm text-muted-foreground">
              Staff access is required to review requests.
            </p>
          ) : demoRequests.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No conversion requests have been submitted yet.
            </p>
          ) : (
            <div className="space-y-4">
              {demoRequests.map((request) => {
                const isPending = request.status === "pending";
                const isProcessing = processing === request.id;

                return (
                  <div key={request.id} className="space-y-4 rounded-xl border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{request.userName || request.userEmail}</p>
                        <p className="text-sm text-muted-foreground">{request.userEmail}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Request ID: {request.id}
                        </p>
                      </div>

                      <span className="rounded-full border px-3 py-1 text-xs font-medium capitalize">
                        {request.status}
                      </span>
                    </div>

                    <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-muted-foreground">ETH to be removed</p>
                        <p className="font-semibold">{request.ethAmount} ETH</p>
                      </div>

                      <div>
                        <p className="text-xs text-muted-foreground">USD to be credited</p>
                        <p className="font-semibold">{formatUsd(request.estimatedUsd)}</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-sm font-medium">Submitted attachment</p>
                      <p className="text-sm text-muted-foreground">{request.receiptName}</p>

                      <a
                        href={request.receiptDataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-sm text-primary underline"
                      >
                        {request.receiptType.startsWith("image/") ? "View image" : "View PDF"}
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>

                    {isPending ? (
                      <div className="flex flex-wrap gap-2 border-t pt-4">
                        <Button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => reviewRequest(request.id, "approved")}
                        >
                          <CheckCircle2 className="mr-2 h-4 w-4" />
                          {isProcessing ? "Processing..." : "Approve"}
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          disabled={isProcessing}
                          onClick={() => reviewRequest(request.id, "rejected")}
                        >
                          <XCircle className="mr-2 h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <div className="border-t pt-3 text-sm text-muted-foreground">
                        <p>Reviewed by: {request.reviewedBy || "Administrator"}</p>
                        {request.status === "approved" && (
                          <p className="mt-1 font-medium">
                            Credited: {formatUsd(request.creditedUsd ?? 0)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}