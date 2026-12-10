import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { UsdRequestsPanel } from "@/components/admin/UsdRequestsPanel";
import { PageTitle, StatCard } from "@/components/app/ui";
import { useAllUsers } from "@/lib/admin-users";
import { useAuth } from "@/lib/firebase/auth";
import { useUsdRequests } from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/usd")({
  head: () => pageMeta("USD requests", "Review USD transfers and withdrawals."),
  component: AdminUsdPage,
});

type Filter = "pending" | "approved" | "rejected" | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All history" },
];

function AdminUsdPage() {
  const { isStaff } = useAuth();
  const allUsers = useAllUsers(isStaff);
  const requests = useUsdRequests();

  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");

  const count = (status: string) => requests.filter((r) => r.status === status).length;
  const pendingTotal = requests
    .filter((r) => r.status === "pending")
    .reduce((sum, r) => sum + r.amount, 0);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();

    return requests.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (!term) return false || true;

      const owner = allUsers.users.find((u) => u.uid === r.uid);
      const haystack = [
        r.id,
        r.kind,
        r.bankName,
        r.method,
        r.accountName,
        r.accountNumber,
        r.recipientEmail,
        r.note,
        owner?.email,
        owner?.displayName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(term);
    });
  }, [requests, filter, search, allUsers.users]);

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
        title="USD transfers & withdrawals"
        description="Review pending requests and see the full USD transaction history."
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Pending" value={count("pending")} />
        <StatCard label="Pending amount" value={formatUsd(pendingTotal)} />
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
          placeholder="Search name, email, bank, account or ID"
          className="h-10 w-full rounded-lg border bg-background px-4 text-sm outline-none focus:ring-2 focus:ring-primary sm:w-80"
        />
      </div>

      <div className="mt-6">
        <UsdRequestsPanel requests={visible} users={allUsers.users} />
      </div>
    </>
  );
}