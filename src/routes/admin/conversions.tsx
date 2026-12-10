import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { PageTitle, Panel, StatCard } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import {
  approveConversion,
  rejectConversion,
  deleteConversionRequest,
} from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/conversions")({
  head: () => pageMeta("Ethereum conversion requests", "Review ETH to USD conversion requests."),
  component: ConversionsPage,
});

type ConversionRequest = ReturnType<typeof useDemoDepositRequests>[number];
type Filter = "pending" | "approved" | "rejected" | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All history" },
];

const STATUS_BADGE: Record<string, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-700",
  approved: "border-green-500/30 bg-green-500/10 text-green-700",
  rejected: "border-red-500/30 bg-red-500/10 text-red-700",
};

/** Browsers block opening data: URLs directly, so convert to a Blob first. */
function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [meta, base64] = dataUrl.split(",");
    const mime = /data:(.*?);base64/.exec(meta)?.[1] ?? "application/octet-stream";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function ReceiptViewer({
  name,
  type,
  dataUrl,
  onClose,
}: {
  name: string;
  type: string;
  dataUrl: string;
  onClose: () => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const isImage = type.startsWith("image/");

  useEffect(() => {
    const blob = dataUrlToBlob(dataUrl);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [dataUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="mb-3 flex items-center justify-between gap-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="min-w-0 truncate text-sm font-medium">{name}</p>
        <div className="flex shrink-0 items-center gap-2">
          {blobUrl && (
            <>
              <a
                href={blobUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm hover:bg-white/20"
              >
                <ExternalLink className="h-4 w-4" />
                Open in new tab
              </a>
              <a
                href={blobUrl}
                download={name}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
                Download
              </a>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {isImage ? (
          <img
            src={dataUrl}
            alt={name}
            className="max-h-full max-w-full rounded-lg bg-white object-contain"
          />
        ) : blobUrl ? (
          <iframe
            src={blobUrl}
            title={name}
            className="h-full w-full max-w-4xl rounded-lg bg-white"
          />
        ) : (
          <p className="text-sm text-white">Could not display this file.</p>
        )}
      </div>
    </div>
  );
}

function ConversionsPage() {
  const { user, isStaff } = useAuth();
  const requests = useDemoDepositRequests();

  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");
  const [processing, setProcessing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<ConversionRequest | null>(null);

  const count = (status: string) => requests.filter((r) => r.status === status).length;
  const pendingEth = requests
    .filter((r) => r.status === "pending")
    .reduce((sum, r) => sum + Number(r.ethAmount), 0);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return [...requests]
      .sort((a, b) => {
        if (a.status === "pending" && b.status !== "pending") return -1;
        if (b.status === "pending" && a.status !== "pending") return 1;
        return Number(b.createdAt) - Number(a.createdAt);
      })
      .filter((r) => {
        if (filter !== "all" && r.status !== filter) return false;
        if (!term) return true;
        return [r.id, r.userName, r.userEmail, r.receiptName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term);
      });
  }, [requests, filter, search]);

  async function review(id: string, status: "approved" | "rejected") {
    if (!isStaff) return toast.error("You do not have permission to review requests.");
    if (!user?.email) return toast.error("Your administrator email is unavailable.");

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

  async function remove(id: string) {
    if (!isStaff) return toast.error("You do not have permission to delete requests.");
    if (!window.confirm("Delete this request permanently? This cannot be undone.")) return;

    setProcessing(id);
    try {
      await deleteConversionRequest(id);
      toast.success("Request deleted.");
    } catch (error) {
      console.error("Delete failed:", error);
      toast.error(error instanceof Error ? error.message : "Could not delete this request.");
    } finally {
      setProcessing(null);
    }
  }

  return (
    <>
      <Link
        to="/admin"
        className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <PageTitle
        title="Ethereum conversion requests"
        description="Review proof of payment, then approve or reject each request."
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Pending" value={count("pending")} />
        <StatCard label="Pending ETH" value={`${pendingEth} ETH`} />
        <StatCard label="Approved" value={count("approved")} />
        <StatCard label="Rejected" value={count("rejected")} />
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`h-10 rounded-lg border px-4 text-sm font-medium transition-colors ${
                filter === id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
              {id === "pending" && count("pending") > 0 ? ` (${count("pending")})` : ""}
            </button>
          ))}
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email or request ID"
          className="h-10 w-full rounded-lg border bg-background px-4 text-sm outline-none focus:ring-2 focus:ring-primary sm:w-80"
        />
      </div>

      <div className="mt-6">
        <Panel
          title="Conversion requests"
          action={<span className="text-sm text-muted-foreground">{visible.length} shown</span>}
        >
          {!isStaff ? (
            <p className="text-sm text-muted-foreground">Staff access is required.</p>
          ) : visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">No requests in this view.</p>
          ) : (
            <div className="space-y-4">
              {visible.map((request) => {
                const isPending = request.status === "pending";
                const isProcessing = processing === request.id;

                return (
                  <div key={request.id} className="space-y-4 rounded-xl border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{request.userName || request.userEmail}</p>
                        <p className="text-sm text-muted-foreground">{request.userEmail}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {new Date(Number(request.createdAt)).toLocaleString()} · ID {request.id}
                        </p>
                      </div>

                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${
                          STATUS_BADGE[request.status] ?? ""
                        }`}
                      >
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
                      <p className="break-all text-sm text-muted-foreground">
                        {request.receiptName}
                      </p>
                      <Button type="button" variant="outline" onClick={() => setViewing(request)}>
                        <Eye className="mr-2 h-4 w-4" />
                        {request.receiptType.startsWith("image/") ? "View image" : "View PDF"}
                      </Button>
                    </div>

                    {isPending ? (
                      <div className="flex flex-wrap gap-2 border-t pt-4">
                        <Button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => review(request.id, "approved")}
                        >
                          <CheckCircle2 className="mr-2 h-4 w-4" />
                          {isProcessing ? "Processing..." : "Approve"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isProcessing}
                          onClick={() => review(request.id, "rejected")}
                        >
                          <XCircle className="mr-2 h-4 w-4" />
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm text-muted-foreground">
                        <div>
                          <p>Reviewed by: {request.reviewedBy || "Administrator"}</p>
                          {request.status === "approved" && (
                            <p className="mt-1 font-medium">
                              Credited: {formatUsd(request.creditedUsd ?? 0)}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isProcessing}
                          onClick={() => remove(request.id)}
                          className="text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          {isProcessing ? "Deleting..." : "Delete"}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {viewing && (
        <ReceiptViewer
          name={viewing.receiptName}
          type={viewing.receiptType}
          dataUrl={viewing.receiptDataUrl}
          onClose={() => setViewing(null)}
        />
      )}
    </>
  );
}