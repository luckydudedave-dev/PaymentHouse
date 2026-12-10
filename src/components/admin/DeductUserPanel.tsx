// src/components/admin/DeductUserPanel.tsx
import { useState } from "react";
import { CheckCircle2, MinusCircle, Search } from "lucide-react";
import { toast } from "sonner";

import { Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { usePriceMap } from "@/lib/data/hooks";
import { useAuth } from "@/lib/firebase/auth";
import { unitPrice } from "@/lib/data/assets";
import { findUserByEmail, useLiveAssets, type FundableUser } from "@/lib/admin-funding";
import {
  deductTotalBalance,
  deductUserAsset,
  type DeductMode,
} from "@/lib/admin-deduct";
import { formatUsd } from "@/lib/prices";

const SYMBOL = "ETH";

type Target = "eth" | "total";

export function DeductUserPanel() {
  const { user, isStaff } = useAuth();
  const { prices } = usePriceMap();

  const [email, setEmail] = useState("");
  const [found, setFound] = useState<FundableUser | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  const [target, setTarget] = useState<Target>("eth");
  const [mode, setMode] = useState<DeductMode>("amount");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // Live balances of the selected user
  const { data: assets } = useLiveAssets(found?.uid);
  const list = (assets ?? []).filter((a) => a.symbol !== "USD");
  const eth = list.find((a) => a.symbol === SYMBOL);

  const ethBalance = eth?.balance ?? 0;
  const ethLocked = eth?.locked ?? 0;

  const totalAvailableUsd = list.reduce((s, a) => s + a.balance * unitPrice(a.symbol, prices), 0);
  const totalLockedUsd = list.reduce((s, a) => s + a.locked * unitPrice(a.symbol, prices), 0);
  const totalUsd = totalAvailableUsd + totalLockedUsd;

  const isEth = target === "eth";
  const maxAmount = isEth ? ethBalance : totalAvailableUsd;
  const unitLabel = isEth ? SYMBOL : "USD";

  const parsed = Number(amount);
  const validAmount = Number.isFinite(parsed) && parsed > 0 && parsed <= maxAmount;
  const overBalance = Number.isFinite(parsed) && parsed > maxAmount;

  const hasAnything = isEth ? ethBalance + ethLocked > 0 : totalUsd > 0 || list.some((a) => a.balance + a.locked > 0);
  const ready = mode === "all" ? hasAnything : validAmount;
  const canDeduct = !!found && ready && !busy;

  const removingText =
    target === "eth"
      ? `${mode === "all" ? ethBalance + ethLocked : parsed} ${SYMBOL}`
      : mode === "all"
        ? `the entire total balance (${formatUsd(totalUsd)})`
        : formatUsd(parsed);

  const estimate =
    isEth && mode === "amount" && validAmount ? parsed * unitPrice(SYMBOL, prices) : 0;

  async function lookup() {
    if (!email.trim()) {
      setLookupError("Enter the user's email address.");
      return;
    }
    setLooking(true);
    setLookupError(null);
    setFound(null);
    setConfirming(false);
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

    setBusy(true);
    try {
      const common = {
        uid: found.uid,
        userEmail: found.email,
        mode,
        note,
        adminEmail: user.email ?? "",
        adminUid: user.uid,
      };

      if (isEth) {
        const res = await deductUserAsset({
          ...common,
          symbol: SYMBOL,
          amount: mode === "amount" ? parsed : undefined,
        });
        toast.success(`Removed ${res.removed} ${SYMBOL} from ${found.label}.`);
      } else {
        const res = await deductTotalBalance({
          ...common,
          usdAmount: mode === "amount" ? parsed : undefined,
          getPrice: (symbol) => unitPrice(symbol, prices),
        });
        toast.success(
          `Removed ${formatUsd(res.removedUsd)} across ${res.assets.length} asset${
            res.assets.length === 1 ? "" : "s"
          } from ${found.label}.`,
        );
      }
      setAmount("");
      setNote("");
    } catch (e) {
      console.error("Deduction failed:", e);
      toast.error(e instanceof Error ? e.message : "Deduction failed. Check Firestore rules.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!isStaff) return null;

  const field = "h-10 w-full rounded-md border bg-background px-3 text-sm";

  return (
    <Panel title="Deduct user balance">
      <div className="space-y-4">
        {/* Step 1: find the user by email */}
        <div className="space-y-2">
          <span className="text-sm font-medium">User email</span>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              className={field}
              placeholder="Enter the email of the account to deduct from"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFound(null);
                setLookupError(null);
                setConfirming(false);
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

        {/* Step 2: what to deduct from */}
        <div className="space-y-2">
          <span className="text-sm font-medium">Deduct from</span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={target === "eth" ? "default" : "outline"}
              onClick={() => {
                setTarget("eth");
                setAmount("");
                setConfirming(false);
              }}
              disabled={busy}
            >
              Ethereum balance
            </Button>
            <Button
              type="button"
              variant={target === "total" ? "default" : "outline"}
              onClick={() => {
                setTarget("total");
                setAmount("");
                setConfirming(false);
              }}
              disabled={busy}
            >
              Total balance
            </Button>
          </div>
        </div>

        {/* Current balance */}
        {found && (
          <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-4 text-sm">
            <div>
              <p className="text-muted-foreground">
                {isEth ? `Available ${SYMBOL}` : "Available total"}
              </p>
              <p className="text-lg font-semibold">
                {isEth ? ethBalance : formatUsd(totalAvailableUsd)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">{isEth ? `Locked ${SYMBOL}` : "Locked total"}</p>
              <p className="text-lg font-semibold">
                {isEth ? ethLocked : formatUsd(totalLockedUsd)}
              </p>
            </div>
          </div>
        )}

        {/* Step 3: how much */}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === "amount" ? "default" : "outline"}
            onClick={() => {
              setMode("amount");
              setConfirming(false);
            }}
            disabled={busy}
          >
            Deduct an amount
          </Button>
          <Button
            type="button"
            variant={mode === "all" ? "default" : "outline"}
            onClick={() => {
              setMode("all");
              setConfirming(false);
            }}
            disabled={busy}
          >
            Remove entire balance
          </Button>
        </div>

        {mode === "amount" ? (
          <label className="block space-y-2">
            <span className="text-sm font-medium">Amount ({unitLabel})</span>
            <div className="flex gap-2">
              <input
                type="number"
                min="0"
                step="any"
                className={field}
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setConfirming(false);
                }}
                disabled={busy}
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                disabled={!found || busy}
                onClick={() => {
                  setAmount(isEth ? String(ethBalance) : String(Number(totalAvailableUsd.toFixed(2))));
                  setConfirming(false);
                }}
              >
                Max
              </Button>
            </div>
            {overBalance && (
              <span className="text-xs text-destructive">
                That is more than the available balance.
              </span>
            )}
            {estimate > 0 && !overBalance && (
              <span className="text-xs text-muted-foreground">≈ {formatUsd(estimate)}</span>
            )}
            {!isEth && (
              <span className="block text-xs text-muted-foreground">
                Taken proportionally from every asset’s available balance.
              </span>
            )}
          </label>
        ) : (
          found && (
            <p className="text-sm text-muted-foreground">
              {isEth
                ? `This sets both available and locked ${SYMBOL} to zero (${ethBalance + ethLocked} ${SYMBOL} in total).`
                : `This sets the available and locked balance of every asset to zero (${formatUsd(totalUsd)} in total).`}
            </p>
          )
        )}

        <label className="block space-y-2">
          <span className="text-sm font-medium">Note (stored in the audit ledger)</span>
          <input
            className={field}
            placeholder="Reason for this deduction"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={busy}
          />
        </label>

        {/* Step 4: confirm */}
        {!confirming ? (
          <div className="space-y-2">
            <Button type="button" onClick={() => setConfirming(true)} disabled={!canDeduct}>
              <MinusCircle className="mr-2 h-4 w-4" />
              {isEth ? `Deduct ${SYMBOL}` : "Deduct from total balance"}
            </Button>
            {!canDeduct && !busy && (
              <p className="text-xs text-muted-foreground">
                {!found
                  ? "Find the user by email first."
                  : mode === "all"
                    ? "This user has no balance to remove."
                    : "Enter an amount above 0 and within the available balance."}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="min-w-0 flex-1 text-sm">
              Remove <strong>{removingText}</strong> from {found?.label}? This can’t be undone.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={submit} disabled={busy}>
              {busy ? "Removing…" : "Confirm deduction"}
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}