import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Banknote, CheckCircle2, Clock, Loader2, Send, Wallet, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { PageTitle, Panel, Loadable } from "@/components/app/ui";
import { BalanceCard, MASK, useBalanceHidden } from "@/components/app/BalanceCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { useLiveAssets } from "@/lib/admin-funding";
import {
  requestUsdTransfer,
  requestUsdWithdrawal,
  useUsdRequests,
} from "@/lib/usd-wallet";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/dashboard/USD")({
  head: () => pageMeta("USD Wallet", "Your PaymentHouse USD balance."),
  component: UsdPage,
});

type Tab = "transfer" | "withdraw";
type FieldKey = "bankName" | "accountName" | "accountNumber" | "amount" | "note";

const round2 = (n: number) => Math.round(n * 100) / 100;

const TAB_CONFIG: Record<
  Tab,
  {
    label: string;
    icon: LucideIcon;
    accountNameLabel: string;
    submitLabel: string;
    noun: string;
    showNote: boolean;
  }
> = {
  transfer: {
    label: "Transfer",
    icon: Send,
    accountNameLabel: "Recipient account name",
    submitLabel: "Send transfer",
    noun: "transfer",
    showNote: true,
  },
  withdraw: {
    label: "Withdraw",
    icon: Banknote,
    accountNameLabel: "Account holder name",
    submitLabel: "Request withdrawal",
    noun: "withdrawal",
    showNote: false,
  },
};

const FIELDS: {
  key: Exclude<FieldKey, "note">;
  label: string;
  placeholder: string;
  type: string;
}[] = [
  { key: "bankName", label: "Bank name", placeholder: "e.g. Chase Bank", type: "text" },
  { key: "accountName", label: "Account name", placeholder: "Full name on the account", type: "text" },
  { key: "accountNumber", label: "Account number", placeholder: "Account number or IBAN", type: "text" },
  { key: "amount", label: "Amount (USD)", placeholder: "0.00", type: "number" },
];

const EMPTY_FORM: Record<FieldKey, string> = {
  bankName: "",
  accountName: "",
  accountNumber: "",
  amount: "",
  note: "",
};

const STATUS_VIEW: Record<
  string,
  { icon: LucideIcon; title: string; text: string; box: string; iconClass: string }
> = {
  pending: {
    icon: Clock,
    title: "Pending approval",
    text: "Your request has been received. Please wait for an administrator to approve it. The amount is on hold until then.",
    box: "border-amber-500/30 bg-amber-500/5",
    iconClass: "bg-amber-500/10 text-amber-600",
  },
  approved: {
    icon: CheckCircle2,
    title: "Approved",
    text: "Your request was approved. The amount has been deducted from your USD balance and is being sent to the bank account you provided.",
    box: "border-green-500/30 bg-green-500/5",
    iconClass: "bg-green-500/10 text-green-600",
  },
  rejected: {
    icon: XCircle,
    title: "Rejected",
    text: "Your request was rejected. The amount has been returned to your USD balance.",
    box: "border-red-500/30 bg-red-500/5",
    iconClass: "bg-red-500/10 text-red-600",
  },
};

const STATUS_BADGE: Record<string, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-700",
  approved: "border-green-500/30 bg-green-500/10 text-green-700",
  rejected: "border-red-500/30 bg-red-500/10 text-red-700",
};

const inputClass =
  "h-12 w-full rounded-xl border bg-background px-4 outline-none focus:ring-2 focus:ring-primary disabled:opacity-60";

function UsdPage() {
  const { user } = useAuth();
  const { data, loading, error } = useLiveAssets(user?.uid);
  const requests = useUsdRequests(user?.uid);
  const [usdHidden] = useBalanceHidden("usd");

  const [tab, setTab] = useState<Tab>("transfer");
  const [values, setValues] = useState<Record<FieldKey, string>>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{
    id: string;
    noun: string;
    amount: number;
  } | null>(null);

  const config = TAB_CONFIG[tab];

  const usd = (data ?? []).find((a) => a.symbol === "USD");
  const usdBalance = round2(Number(usd?.balance ?? 0));
  const usdLocked = round2(Number((usd as { locked?: number } | undefined)?.locked ?? 0));
  const availableText = usdHidden ? MASK : formatUsd(usdBalance);

  const typedAmount = round2(Number(values.amount));
  const overBalance = values.amount !== "" && typedAmount > usdBalance;

  const recentRequests = [...requests].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
  const liveStatus = submitted
    ? (requests.find((r) => r.id === submitted.id)?.status ?? "pending")
    : "pending";

  function setField(key: FieldKey, value: string) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  function changeTab(next: Tab) {
    setTab(next);
    setValues(EMPTY_FORM);
  }

  function validate(): string | null {
    const amount = round2(Number(values.amount));
    if (values.bankName.trim().length < 2) return "Enter the bank name.";
    if (values.accountName.trim().length < 2) return "Enter the account name.";
    if (!/^[A-Za-z0-9\s-]{5,34}$/.test(values.accountNumber.trim()))
      return "Enter a valid account number.";
    if (!Number.isFinite(amount) || amount < 0.01) return "Enter a valid amount.";
    if (amount > usdBalance) {
      return `Insufficient USD balance. Available: ${formatUsd(usdBalance)}.`;
    }
    return null;
  }

  async function submit() {
    if (!user?.uid) return toast.error("Please sign in first.");

    const problem = validate();
    if (problem) return toast.error(problem);

    const amount = round2(Number(values.amount));
    const bank = {
      bankName: values.bankName.trim(),
      accountName: values.accountName.trim(),
      accountNumber: values.accountNumber.replace(/\s/g, ""),
    };

    setSubmitting(true);
    try {
      const id =
        tab === "transfer"
          ? await requestUsdTransfer(user.uid, amount, bank, values.note.trim())
          : await requestUsdWithdrawal(user.uid, amount, bank);

      setSubmitted({ id, noun: config.noun, amount });
      setValues(EMPTY_FORM);
      toast.success("Request submitted. Waiting for approval.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  const view = STATUS_VIEW[liveStatus] ?? STATUS_VIEW.pending;
  const StatusIcon = view.icon;

  return (
    <>
      <PageTitle title="USD Wallet" description="Manage your US Dollar balance." />

      <Loadable loading={loading} error={error}>
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="space-y-2">
            <BalanceCard
              id="usd"
              label="USD balance"
              value={formatUsd(usdBalance)}
              hint="Available to use"
              icon={Wallet}
              tone="green"
            />
            {usdLocked > 0 && (
              <p className="px-1 text-sm text-amber-700">
                {usdHidden ? MASK : formatUsd(usdLocked)} is on hold for pending requests.
              </p>
            )}
          </div>

          <Panel title="Move money">
            {submitted ? (
              <div className={`space-y-4 rounded-xl border p-5 ${view.box}`}>
                <div className="flex items-start gap-4">
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${view.iconClass}`}
                  >
                    <StatusIcon className="h-6 w-6" />
                  </span>
                  <div>
                    <p className="text-lg font-semibold capitalize">
                      Your {submitted.noun} is {liveStatus}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{view.text}</p>
                  </div>
                </div>

                <div className="flex justify-between gap-4 border-t pt-4 text-sm">
                  <span className="text-muted-foreground">Amount</span>
                  <span className="font-semibold">{formatUsd(submitted.amount)}</span>
                </div>
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">Status</span>
                  <span className="font-semibold">{view.title}</span>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => setSubmitted(null)}
                >
                  Make another request
                </Button>
              </div>
            ) : (
              <>
                <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
                  {(Object.keys(TAB_CONFIG) as Tab[]).map((id) => {
                    const { label, icon: Icon } = TAB_CONFIG[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => changeTab(id)}
                        disabled={submitting}
                        className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors ${
                          tab === id ? "bg-background shadow-sm" : "text-muted-foreground"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {label}
                      </button>
                    );
                  })}
                </div>

                <fieldset disabled={submitting} className="space-y-4">
                  {FIELDS.map((field) => (
                    <div key={field.key}>
                      <label
                        htmlFor={`usd-${field.key}`}
                        className="mb-1.5 block text-sm font-medium"
                      >
                        {field.key === "accountName" ? config.accountNameLabel : field.label}
                      </label>
                      <input
                        id={`usd-${field.key}`}
                        className={`${inputClass} ${
                          field.key === "amount" && overBalance
                            ? "border-red-500 focus:ring-red-500"
                            : ""
                        }`}
                        type={field.type}
                        min={field.type === "number" ? "0" : undefined}
                        step={field.type === "number" ? "any" : undefined}
                        placeholder={field.placeholder}
                        value={values[field.key]}
                        onChange={(e) => setField(field.key, e.target.value)}
                      />
                      {field.key === "amount" && overBalance && (
                        <p className="mt-1.5 text-sm text-red-600">
                          Insufficient USD balance. You can use up to {availableText}.
                        </p>
                      )}
                    </div>
                  ))}

                  {config.showNote && (
                    <div>
                      <label htmlFor="usd-note" className="mb-1.5 block text-sm font-medium">
                        Note (optional)
                      </label>
                      <input
                        id="usd-note"
                        className={inputClass}
                        placeholder="Reason or reference"
                        value={values.note}
                        onChange={(e) => setField("note", e.target.value)}
                      />
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">Available: {availableText}</p>

                  <Button
                    type="button"
                    className="h-12 w-full"
                    onClick={submit}
                    disabled={submitting || overBalance}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      config.submitLabel
                    )}
                  </Button>
                </fieldset>
              </>
            )}
          </Panel>

          {recentRequests.length > 0 && (
            <Panel title="Recent requests" bodyClassName="p-0">
              <div className="divide-y">
                {recentRequests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="font-semibold capitalize">{r.kind}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {r.bankName ?? r.method ?? "Bank account"}
                        {r.accountName ? ` · ${r.accountName}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(r.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{formatUsd(r.amount)}</p>
                      <span
                        className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                          STATUS_BADGE[r.status] ?? ""
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </Loadable>
    </>
  );
}