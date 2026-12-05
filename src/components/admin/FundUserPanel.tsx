// src/components/admin/FundUserPanel.tsx
import { useState } from "react";
import { CheckCircle2, Search, Wallet } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { usePriceMap } from "@/lib/data/hooks";
import { useAuth } from "@/lib/firebase/auth";
import { ASSET_SYMBOLS, assetName, unitPrice } from "@/lib/data/assets";
import { findUserByEmail, fundUserAsset, type FundableUser } from "@/lib/admin-funding";
import { formatUsd } from "@/lib/prices";

export function FundUserPanel() {
  const { user, isStaff } = useAuth();
  const { prices } = usePriceMap();

  const [email, setEmail] = useState("");
  const [found, setFound] = useState<FundableUser | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  const [symbol, setSymbol] = useState<string>(ASSET_SYMBOLS[0]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const parsed = Number(amount);
  const validAmount = Number.isFinite(parsed) && parsed > 0;
  const estimate = validAmount ? parsed * unitPrice(symbol, prices) : 0;

  async function lookup() {
    if (!email.trim()) {
      setLookupError("Enter the user's email address.");
      return;
    }
    setLooking(true);
    setLookupError(null);
    setFound(null);
    try {
      const result = await findUserByEmail(email);
      if (result) {
        setFound(result);
      } else {
        setLookupError(
          "No user found with that email. Check the spelling, or confirm the users collection has an 'email' field.",
        );
      }
    } catch (e) {
      console.error("User lookup failed:", e);
      setLookupError(e instanceof Error ? e.message : "Lookup failed.");
    } finally {
      setLooking(false);
    }
  }

  async function submit() {
    if (!isStaff || !user) return toast.error("Staff access is required.");
    if (!found) return toast.error("Find a user by email first.");
    if (!validAmount) return toast.error("Enter an amount above 0.");

    setBusy(true);
    try {
      await fundUserAsset({
        uid: found.uid,
        userEmail: found.email,
        symbol,
        amount: parsed,
        note,
        adminEmail: user.email ?? "",
        adminUid: user.uid,
      });
      toast.success(`Funded ${found.label} with ${parsed} ${symbol}.`);
      setAmount("");
      setNote("");
    } catch (e) {
      console.error("Funding failed:", e);
      toast.error(e instanceof Error ? e.message : "Funding failed. Check Firestore rules.");
    } finally {
      setBusy(false);
    }
  }

  if (!isStaff) return null;

  const field = "h-10 w-full rounded-md border bg-background px-3 text-sm";
  const canFund = !!found && validAmount && !busy;

  return (
    <Panel title="Fund user balance">
      <div className="space-y-4">
        {/* Step 1: find the user by email */}
        <div className="space-y-2">
          <span className="text-sm font-medium">User email</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              className={field}
              placeholder="Enter the email of the account to fund"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFound(null);
                setLookupError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  lookup();
                }
              }}
              disabled={busy}
            />
            <Button
              type="button"
              variant="outline"
              onClick={lookup}
              disabled={looking || busy || !email.trim()}
              className="shrink-0"
            >
              <Search className="mr-2 h-4 w-4" />
              {looking ? "Searching…" : "Find user"}
            </Button>
          </div>

          {lookupError && <p className="text-xs text-destructive">{lookupError}</p>}

          {found && (
            <div className="flex items-center gap-2 rounded-md border border-green-500/30 bg-green-500/5 p-3 text-sm">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
              <div className="min-w-0">
                <p className="truncate font-medium">{found.label}</p>
                <p className="truncate text-xs text-muted-foreground">{found.email}</p>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: asset and amount */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-2">
            <span className="text-sm font-medium">Asset</span>
            <select
              className={field}
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              disabled={busy}
            >
              {ASSET_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {assetName(s)} ({s})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-medium">Amount ({symbol})</span>
            <input
              type="number"
              min="0"
              step="any"
              className={field}
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={busy}
            />
            {estimate > 0 && (
              <span className="text-xs text-muted-foreground">≈ {formatUsd(estimate)}</span>
            )}
          </label>
        </div>

        <label className="block space-y-2">
          <span className="text-sm font-medium">Note (stored in the audit ledger)</span>
          <input
            className={field}
            placeholder="Reason for this credit"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={busy}
          />
        </label>

        <div className="space-y-2">
          <Button type="button" onClick={submit} disabled={!canFund}>
            <Wallet className="mr-2 h-4 w-4" />
            {busy ? "Funding…" : "Fund balance"}
          </Button>
          {!canFund && !busy && (
            <p className="text-xs text-muted-foreground">
              {!found
                ? "Find the user by email first."
                : "Enter an amount greater than 0 to continue."}
            </p>
          )}
        </div>
      </div>
    </Panel>
  );
}