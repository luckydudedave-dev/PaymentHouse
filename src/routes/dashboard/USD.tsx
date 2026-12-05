import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Banknote, Send, Wallet } from "lucide-react";
import { toast } from "sonner";

import { PageTitle, Panel, Loadable } from "@/components/app/ui";
import { BalanceCard, MASK, useBalanceHidden } from "@/components/app/BalanceCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { useLiveAssets } from "@/lib/admin-funding";
import { requestUsdTransfer, requestUsdWithdrawal } from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/dashboard/USD")({
  head: () => pageMeta("USD Wallet", "Your PaymentHouse USD balance."),
  component: UsdPage,
});

type Tab = "transfer" | "withdraw";

const TABS: { id: Tab; label: string; icon: typeof Send }[] = [
  { id: "transfer", label: "Transfer", icon: Send },
  { id: "withdraw", label: "Withdraw", icon: Banknote },
];

const WITHDRAW_METHODS = ["Bank transfer", "PayPal", "Wire transfer"];

const inputClass =
  "h-12 w-full rounded-xl border bg-background px-4 outline-none focus:ring-2 focus:ring-primary";

function UsdPage() {
  const { user } = useAuth();
  const { data, loading, error } = useLiveAssets(user?.uid);
  const [usdHidden] = useBalanceHidden("usd");

  const [tab, setTab] = useState<Tab>("transfer");
  const [submitting, setSubmitting] = useState(false);

  // transfer form
  const [tAmount, setTAmount] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [tNote, setTNote] = useState("");

  // withdraw form
  const [wAmount, setWAmount] = useState("");
  const [wMethod, setWMethod] = useState(WITHDRAW_METHODS[0]);
  const [wName, setWName] = useState("");
  const [wDetails, setWDetails] = useState("");

  const usd = (data ?? []).find((a) => a.symbol === "USD");
  const usdBalance = usd?.balance ?? 0;
  const availableText = usdHidden ? MASK : formatUsd(usdBalance);

  async function run(action: () => Promise<void>, success: string, reset: () => void) {
    if (!user?.uid) return toast.error("Please sign in first.");
    setSubmitting(true);
    try {
      await action();
      toast.success(success);
      reset();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  const submitTransfer = () => {
    const amount = Number(tAmount);
    if (!/^\S+@\S+\.\S+$/.test(tEmail)) return toast.error("Enter a valid recipient email.");
    if (!(amount > 0)) return toast.error("Enter a valid amount.");
    if (amount > usdBalance) return toast.error("Insufficient USD balance.");
    run(
      () => requestUsdTransfer(user!.uid, amount, tEmail.trim(), tNote.trim()),
      "Transfer submitted for review.",
      () => {
        setTAmount("");
        setTEmail("");
        setTNote("");
      },
    );
  };

  const submitWithdraw = () => {
    const amount = Number(wAmount);
    if (!(amount > 0)) return toast.error("Enter a valid amount.");
    if (amount > usdBalance) return toast.error("Insufficient USD balance.");
    if (!wName.trim() || !wDetails.trim()) return toast.error("Fill in your account details.");
    run(
      () => requestUsdWithdrawal(user!.uid, amount, wMethod, wName.trim(), wDetails.trim()),
      "Withdrawal request submitted.",
      () => {
        setWAmount("");
        setWName("");
        setWDetails("");
      },
    );
  };

  return (
    <>
      <PageTitle title="USD Wallet" description="Manage your US Dollar balance." />

      <Loadable loading={loading} error={error}>
        <div className="mx-auto max-w-3xl space-y-6">
          <BalanceCard
            id="usd"
            label="USD balance"
            value={formatUsd(usdBalance)}
            hint="Available to use"
            icon={Wallet}
            tone="green"
          />

          <Panel title="Move money">
            <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
                    tab === id ? "bg-background shadow-sm" : "text-muted-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            {tab === "transfer" && (
              <div className="space-y-4">
                <input
                  className={inputClass}
                  type="email"
                  placeholder="Recipient email"
                  value={tEmail}
                  onChange={(e) => setTEmail(e.target.value)}
                />
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Amount (USD)"
                  value={tAmount}
                  onChange={(e) => setTAmount(e.target.value)}
                />
                <input
                  className={inputClass}
                  placeholder="Note (optional)"
                  value={tNote}
                  onChange={(e) => setTNote(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Available: {availableText}</p>
                <Button className="h-12 w-full" disabled={submitting} onClick={submitTransfer}>
                  {submitting ? "Submitting..." : "Send transfer"}
                </Button>
              </div>
            )}

            {tab === "withdraw" && (
              <div className="space-y-4">
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Amount (USD)"
                  value={wAmount}
                  onChange={(e) => setWAmount(e.target.value)}
                />
                <select
                  className={inputClass}
                  value={wMethod}
                  onChange={(e) => setWMethod(e.target.value)}
                >
                  {WITHDRAW_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  className={inputClass}
                  placeholder="Account holder name"
                  value={wName}
                  onChange={(e) => setWName(e.target.value)}
                />
                <input
                  className={inputClass}
                  placeholder="Account / IBAN / email"
                  value={wDetails}
                  onChange={(e) => setWDetails(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">Available: {availableText}</p>
                <Button className="h-12 w-full" disabled={submitting} onClick={submitWithdraw}>
                  {submitting ? "Submitting..." : "Request withdrawal"}
                </Button>
              </div>
            )}
          </Panel>
        </div>
      </Loadable>
    </>
  );
}