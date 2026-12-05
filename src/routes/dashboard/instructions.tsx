import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, FileImage, Info } from "lucide-react";
import { toast } from "sonner";

import { lockEthForConversion, unlockEth } from "@/lib/usd-wallet";
import { DepositAddressPanel } from "@/components/app/DepositAddressPanel";
import { PageTitle, Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { saveDemoDepositRequest, useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

const MAX_FILE_SIZE = 600 * 1024;

export const Route = createFileRoute("/dashboard/instructions")({
  validateSearch: (search: Record<string, unknown>) => ({
    amount: typeof search.amount === "string" ? search.amount : "1",
    estimate: typeof search.estimate === "string" ? search.estimate : "0",
  }),
  head: () =>
    pageMeta("Conversion Instructions", "PaymentHouse conversion demonstration instructions."),
  component: InstructionsPage,
});

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read the selected file."));
      }
    };

    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function InstructionsPage() {
  const { amount, estimate } = Route.useSearch();
  const { user } = useAuth();
  const requests = useDemoDepositRequests(user?.uid);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const amountNumber = Number(amount);
  const estimateNumber = Number(estimate);

  const validAmount = Number.isFinite(amountNumber) && amountNumber > 0;
  const validEstimate = Number.isFinite(estimateNumber) && estimateNumber >= 0;

  async function submitDemoRequest() {
    if (!user?.uid || !user.email) {
      toast.error("Please sign in with your account before submitting.");
      return;
    }

    if (!validAmount || !validEstimate) {
      toast.error("The conversion details are invalid.");
      return;
    }

    if (!selectedFile) {
      toast.error("Please select a sample file first.");
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "application/pdf"];

    if (!allowedTypes.includes(selectedFile.type)) {
      toast.error("Please select a PNG, JPG, or PDF file.");
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      toast.error("The sample file must be 600 KB or smaller.");
      return;
    }

  setSubmitting(true);
let locked = false;

try {
  const receiptDataUrl = await fileToDataUrl(selectedFile);
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  // Hold the ETH first (throws if the balance is too low)
  await lockEthForConversion(user.uid, amountNumber);
  locked = true;

  await saveDemoDepositRequest({
    id: requestId,
    uid: user.uid,
    userEmail: user.email,
    userName: user.displayName || user.email,
    ethAmount: amountNumber,
    estimatedUsd: estimateNumber,
    receiptName: selectedFile.name,
    receiptType: selectedFile.type,
    receiptDataUrl,
    status: "pending",
    createdAt: Date.now(),
  });

  setSubmitted(true);
  toast.success("Your request was submitted for review.");
} catch (error) {
  // If the request failed to save, give the ETH back
  if (locked) await unlockEth(user.uid, amountNumber).catch(() => {});
  console.error("Request submission failed:", error);
  toast.error(error instanceof Error ? error.message : "Could not submit your request.");
} finally {
  setSubmitting(false);
}
  }

  return (
    <>
      <PageTitle
        title="Conversion Instructions"
        description="Review your Ethereum to USD conversion demonstration."
        actions={
          <Button variant="outline" asChild>
            <Link to="/dashboard/billing" search={{ amount, estimate, price: "0" }}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Link>
          </Button>
        }
      />

      <div className="mx-auto max-w-3xl space-y-6">
        <Panel title="Your conversion summary">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Conversion from</p>
                <p className="text-lg font-semibold">Ethereum (ETH)</p>
              </div>

              <div className="text-right">
                <p className="text-sm text-muted-foreground">Conversion to</p>
                <p className="text-lg font-semibold">US Dollar (USD)</p>
              </div>
            </div>

            <div className="border-t pt-4">
              <div className="flex justify-between gap-4">
                <span className="text-sm text-muted-foreground">ETH amount</span>
                <span className="font-semibold">
                  {validAmount ? `${amountNumber} ETH` : "Invalid amount"}
                </span>
              </div>

              <div className="mt-3 flex justify-between gap-4">
                <span className="text-sm text-muted-foreground">Estimated USD value</span>
                <span className="font-bold">
                  {validEstimate ? formatUsd(estimateNumber) : "Unavailable"}
                </span>
              </div>
            </div>
          </div>
        </Panel>

        {/* Copy button + admin-editable wallet address */}
        <DepositAddressPanel />

        <Panel title="Submit a sample attachment">
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <p className="text-muted-foreground">
                Please upload a screenshot or image of your completed transaction as proof of
                payment. Our team will review your submission and verify the payment before
                approving your request.
              </p>
            </div>

            <label
              htmlFor="demo-receipt"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors hover:bg-accent"
            >
              <FileImage className="mb-3 h-10 w-10 text-muted-foreground" />
              <span className="font-semibold">Choose a sample file</span>
              <span className="mt-1 text-xs text-muted-foreground">
                PNG, JPG or PDF — maximum 600 KB
              </span>

              <input
                id="demo-receipt"
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                className="sr-only"
                disabled={submitting || submitted}
                onChange={(event) => {
                  setSelectedFile(event.target.files?.[0] ?? null);
                  setSubmitted(false);
                }}
              />
            </label>

            {selectedFile && (
              <div className="flex items-center gap-3 rounded-lg border p-3">
                <FileImage className="h-5 w-5 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-green-600" />
              </div>
            )}

            <Button
              type="button"
              className="h-12 w-full"
              disabled={!selectedFile || submitting || submitted || !validAmount || !validEstimate}
              onClick={submitDemoRequest}
            >
              {submitting
                ? "Submitting..."
                : submitted
                  ? "Demo request submitted"
                  : "Submit payment request"}
            </Button>

            {submitted && (
              <div className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 text-sm">
                <p className="font-semibold text-green-700">Transaction submission successful</p>
                <p className="mt-1 text-muted-foreground">
                 Your request has been saved for administrator review. The ETH amount is on hold until it is approved.
                </p>
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Your transaction request history">
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">You have no demo requests yet.</p>
          ) : (
            <div className="space-y-3">
              {requests.map((request) => (
                <div
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">{request.ethAmount} ETH</p>
                    <p className="text-sm text-muted-foreground">
                      Estimated {formatUsd(request.estimatedUsd)}
                    </p>
                  </div>

                  <span className="rounded-full border px-3 py-1 text-xs font-medium capitalize">
                    {request.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}