import { useMemo, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { approveUsdRequest, rejectUsdRequest, type UsdRequest } from "@/lib/usd-wallet";
import type { AccountProfile } from "@/lib/admin-users";
import { formatUsd } from "@/lib/prices";

const STATUS_BADGE: Record<string, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-700",
  approved: "border-green-500/30 bg-green-500/10 text-green-700",
  rejected: "border-red-500/30 bg-red-500/10 text-red-700",
};

export function UsdRequestsPanel({
  requests,
  users,
}: {
  requests: UsdRequest[];
  users: AccountProfile[];
}) {
  const { user, isStaff } = useAuth();
  const [processing, setProcessing] = useState<string | null>(null);

  const sorted = useMemo(
    () =>
      [...requests].sort((a, b) => {
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (b.status === "pending" && a.status !== "pending") return 1;
        return b.createdAt - a.createdAt;
      }),
    [requests],
  );

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  async function review(id: string, status: "approved" | "rejected") {
    if (!isStaff) return toast.error("You do not have permission to review requests.");
    if (!user?.email) return toast.error("Your administrator email is unavailable.");

    setProcessing(id);
    try {
      if (status === "approved") {
        await approveUsdRequest(id, user.email);
        toast.success("Approved. Send the funds to the bank account shown on the request.");
      } else {
        await rejectUsdRequest(id, user.email);
        toast.success("Rejected. The amount was returned to the user's USD balance.");
      }
    } catch (error) {
      console.error("USD request review failed:", error);
      toast.error(error instanceof Error ? error.message : "Could not update this request.");
    } finally {
      setProcessing(null);
    }
  }

  return (
    <Panel
      title="USD transfer & withdrawal requests"
      action={<span className="text-sm text-muted-foreground">{pendingCount} pending</span>}
    >
      {!isStaff ? (
        <p className="text-sm text-muted-foreground">Staff access is required.</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">No transfer or withdrawal requests yet.</p>
      ) : (
        <div className="space-y-4">
          {sorted.map((r) => {
            const owner = users.find((u) => u.uid === r.uid);
            const isPending = r.status === "pending";
            const isProcessing = processing === r.id;

            const details: [string, string | undefined][] = [
              ["Bank name", r.bankName ?? r.method],
              ["Account name", r.accountName],
              ["Account number", r.accountNumber],
              ["Recipient email", r.recipientEmail],
              ["Note", r.note],
            ];

            return (
              <div key={r.id} className="space-y-4 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold capitalize">USD {r.kind}</p>
                    <p className="text-sm text-muted-foreground">
                      {owner ? `${owner.displayName || owner.email} · ${owner.email}` : r.uid}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString()} · ID {r.id}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xl font-bold">{formatUsd(r.amount)}</p>
                    <span
                      className={`mt-1 inline-block rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                        STATUS_BADGE[r.status] ?? ""
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                </div>

                <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
                  {details
                    .filter(([, value]) => value)
                    .map(([label, value]) => (
                      <div key={label}>
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="break-all font-medium">{value}</p>
                      </div>
                    ))}
                </div>

                {isPending && (
                  <div className="flex flex-wrap gap-2 border-t pt-4">
                    <Button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => review(r.id, "approved")}
                    >
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      {isProcessing ? "Processing..." : "Approve"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isProcessing}
                      onClick={() => review(r.id, "rejected")}
                    >
                      <XCircle className="mr-2 h-4 w-4" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}