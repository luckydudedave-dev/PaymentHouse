import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Info } from "lucide-react";

import { PageTitle, Panel } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/dashboard/billing")({
  validateSearch: (search: Record<string, unknown>) => ({
    amount: typeof search.amount === "string" ? search.amount : "1",
    estimate: typeof search.estimate === "string" ? search.estimate : "0",
    price: typeof search.price === "string" ? search.price : "0",
  }),
  head: () => pageMeta("Network Fee", "PaymentHouse network fee payment."),
  component: BillingPage,
});

function BillingPage() {
  const { amount, estimate } = Route.useSearch();

  return (
    <>
      <PageTitle
        title="Network Fee"
        description="A network fee is required to complete your transaction."
      />

     <div className="mx-auto max-w-2xl space-y-6">
        <Panel title="Gas fee notice">
          <div className="space-y-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <Info className="h-5 w-5" />
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              <p>
                To carry out your transaction, you must pay a network fee (known as a "gas fee").
                First of all, what is a network fee?
              </p>

              <p>
                It is a small amount of cryptocurrency that you pay to complete a transaction or
                perform an operation on a blockchain network. In simple terms, it is like a
                transaction or processing fee that you pay to have the network process your
                operation.
              </p>

              <p>
                Therefore, to complete your transaction, you must pay this fee to the blockchain
                network. Please follow the instructions below to make the payment.
              </p>
            </div>
          </div>
        </Panel>

        <Button asChild className="h-12 w-full">
          <Link to="/dashboard/instructions" search={{ amount, estimate }}>
            Pay Now
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>
    </>
  );
}