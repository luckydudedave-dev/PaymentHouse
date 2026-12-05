import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, Banknote, Send } from "lucide-react";

import { Panel } from "@/components/app/ui";
import type { ReceivedTransfer, UsdRequest } from "@/lib/usd-wallet";
import { formatAmount } from "@/lib/data/assets";
import { formatUsd } from "@/lib/prices";

type Conversion = {
  id: string;
  uid?: string;
  userEmail?: string;
  ethAmount: number;
  estimatedUsd: number;
  creditedUsd?: number;
  status: string;
  createdAt: number;
};

type Kind = "conversion" | "transfer" | "withdrawal" | "received";
type Filter = "all" | "conversion" | "transfer" | "withdrawal";

type Row = {
  id: string;
  kind: Kind;
  title: string;
  subtitle: string;
  owner?: string;
  primary: string;
  secondary: string;
  credit: boolean;
  status: string;
  createdAt: number;
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "conversion", label: "Conversions" },
  { id: "transfer", label: "Transfers" },
  { id: "withdrawal", label: "Withdrawals" },
];

const KIND_ICONS = {
  conversion: ArrowLeftRight,
  transfer: Send,
  withdrawal: Banknote,
  received: ArrowDownLeft,
} as const;

const STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-700",
  approved: "border-green-500/30 bg-green-500/10 text-green-700",
  rejected: "border-red-500/30 bg-red-500/10 text-red-700",
};

export function ActivityPanel({
  title,
  conversions,
  usdRequests,
  received = [],
  showUser = false,
}: {
  title: string;
  conversions: Conversion[];
  usdRequests: UsdRequest[];
  received?: ReceivedTransfer[];
  showUser?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo<Row[]>(() => {
    const conversionRows: Row[] = conversions.map((c) => ({
      id: `c-${c.id}`,
      kind: "conversion",
      title: "ETH → USD conversion",
      subtitle: `Request ${c.id.slice(-8)}`,
      owner: c.userEmail || c.uid,
      primary: `-${formatAmount(c.ethAmount, "ETH")}`,
      secondary: `+${formatUsd(
        c.status === "approved" ? (c.creditedUsd ?? c.estimatedUsd) : c.estimatedUsd,
      )}`,
      credit: false,
      status: c.status,
      createdAt: c.createdAt,
    }));

    const usdRows: Row[] = usdRequests.map((r) => ({
      id: `u-${r.id}`,
      kind: r.kind,
      title: r.kind === "transfer" ? "USD transfer sent" : "USD withdrawal",
      subtitle:
        r.kind === "transfer"
          ? `To ${r.recipientEmail ?? "recipient"}`
          : (r.method ?? "Withdrawal"),
      owner: r.uid,
      primary: `-${formatUsd(r.amount)}`,
      secondary: "USD",
      credit: false,
      status: r.status,
      createdAt: r.createdAt,
    }));

    const receivedRows: Row[] = received.map((t) => ({
      id: `r-${t.id}`,
      kind: "received",
      title: "USD transfer received",
      subtitle: "From another user",
      primary: `+${formatUsd(t.amount)}`,
      secondary: "USD",
      credit: true,
      status: "approved",
      createdAt: t.createdAt,
    }));

    return [...conversionRows, ...usdRows, ...receivedRows].sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }, [conversions, usdRequests, received]);

  const visible = rows.filter((row) => {
    if (filter === "all") return true;
    if (filter === "transfer") return row.kind === "transfer" || row.kind === "received";
    return row.kind === filter;
  });

  return (
    <Panel title={title} bodyClassName="p-0">
      <div className="flex flex-wrap gap-2 border-b p-4">
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
              filter === id
                ? "border-primary bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No transactions to show yet.</p>
      ) : (
        <div className="divide-y">
          {visible.map((row) => {
            const Icon = KIND_ICONS[row.kind];
            const rejected = row.status === "rejected";

            return (
              <div key={row.id} className="flex items-center gap-3 px-5 py-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{row.title}</p>
                  <p className="truncate text-sm text-muted-foreground">{row.subtitle}</p>
                  {showUser && row.owner && (
                    <p className="break-all text-xs text-muted-foreground">User: {row.owner}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {new Date(row.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="text-right">
                  <p
                    className={`font-semibold ${
                      rejected
                        ? "text-muted-foreground line-through"
                        : row.credit
                          ? "text-green-600"
                          : ""
                    }`}
                  >
                    {row.primary}
                  </p>
                  <p
                    className={`text-sm text-muted-foreground ${rejected ? "line-through" : ""}`}
                  >
                    {row.secondary}
                  </p>
                  <span
                    className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                      STATUS_STYLES[row.status] ?? ""
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}