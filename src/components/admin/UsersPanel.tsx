import { useMemo, useState } from "react";
import { ChevronDown, Copy, Search } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/app/ui";
import { useLiveAssets } from "@/lib/admin-funding";
import { formatAmount } from "@/lib/data/assets";
import { formatUsd } from "@/lib/prices";
import type { AccountProfile } from "@/lib/admin-users";

type ConversionLite = { uid?: string; status: string };

function UserWallet({ uid }: { uid: string }) {
  const { data, loading, error } = useLiveAssets(uid);

  if (loading) return <p className="text-sm text-muted-foreground">Loading wallet...</p>;
  if (error) return <p className="text-sm text-destructive">Could not load this wallet.</p>;

  const assets = (data ?? []).filter(
    (a) => a.symbol === "ETH" || a.symbol === "USD" || a.balance + a.locked > 0,
  );

  if (assets.length === 0) {
    return <p className="text-sm text-muted-foreground">No wallet balances yet.</p>;
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {assets.map((a) => (
        <div key={a.symbol} className="rounded-lg border bg-background p-3">
          <p className="text-xs text-muted-foreground">{a.symbol}</p>
          <p className="font-semibold">
            {a.symbol === "USD" ? formatUsd(a.balance) : formatAmount(a.balance, a.symbol)}
          </p>
          {a.locked > 0 && (
            <p className="text-xs text-amber-600">
              {a.symbol === "USD" ? formatUsd(a.locked) : formatAmount(a.locked, a.symbol)} locked
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function UserRow({
  user,
  conversions,
}: {
  user: AccountProfile;
  conversions: ConversionLite[];
}) {
  const [open, setOpen] = useState(false);

  const name = user.displayName || user.email || "Unnamed user";
  const pending = conversions.filter((c) => c.status === "pending").length;

  const copyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      toast.success("User ID copied.");
    } catch {
      toast.error("Could not copy.");
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-accent"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold uppercase text-primary">
          {name.charAt(0)}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{name}</span>
          <span className="block truncate text-sm text-muted-foreground">{user.email}</span>
        </span>

        {pending > 0 && (
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700">
            {pending} pending
          </span>
        )}

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="space-y-4 border-t bg-muted/30 px-5 py-4">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">Full name</p>
              <p className="font-medium">{user.displayName || "Not set"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Email</p>
              <p className="break-all font-medium">{user.email || "Not set"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Last active</p>
              <p className="font-medium">
                {user.updatedAt ? new Date(user.updatedAt).toLocaleString() : "Unknown"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Conversion requests</p>
              <p className="font-medium">{conversions.length}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">User ID</p>
              <div className="flex items-center gap-2">
                <p className="break-all font-mono text-xs">{user.uid}</p>
                <button
                  type="button"
                  onClick={copyUid}
                  aria-label="Copy user ID"
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Wallet</p>
            <UserWallet uid={user.uid} />
          </div>
        </div>
      )}
    </div>
  );
}

export function UsersPanel({
  users,
  loading,
  error,
  conversions,
}: {
  users: AccountProfile[];
  loading: boolean;
  error: string | null;
  conversions: ConversionLite[];
}) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(term) ||
        u.displayName.toLowerCase().includes(term) ||
        u.uid.toLowerCase().includes(term),
    );
  }, [users, search]);

  return (
    <Panel
      title="All users"
      action={<span className="text-sm text-muted-foreground">{users.length} accounts</span>}
      bodyClassName="p-0"
    >
      <div className="border-b p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email or user ID"
            className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      {loading ? (
        <p className="p-5 text-sm text-muted-foreground">Loading users...</p>
      ) : error ? (
        <p className="p-5 text-sm text-destructive">
          Could not load users. Check that your account has the admin role.
        </p>
      ) : filtered.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">
          {users.length === 0 ? "No user accounts yet." : "No users match your search."}
        </p>
      ) : (
        <div className="divide-y">
          {filtered.map((u) => (
            <UserRow
              key={u.uid}
              user={u}
              conversions={conversions.filter((c) => c.uid === u.uid)}
            />
          ))}
        </div>
      )}
    </Panel>
  );
}