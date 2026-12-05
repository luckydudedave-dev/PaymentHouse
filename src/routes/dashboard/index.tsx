import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  Coins,
  CreditCard,
  LockKeyhole,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { PageTitle, Panel, Loadable, StatCard } from "@/components/app/ui";
import {
  BalanceCard,
  BalanceToggle,
  MASK,
  useBalanceHidden,
  type BalanceTone,
} from "@/components/app/BalanceCard";
import { CoinAvatar } from "@/components/common/CoinAvatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/firebase/auth";
import { usePriceMap } from "@/lib/data/hooks";
import { useLiveAssets, useSyncUserProfile } from "@/lib/admin-funding";
import { ASSET_SYMBOLS, assetName, formatAmount, unitPrice } from "@/lib/data/assets";
import { COINS } from "@/lib/coins";
import { formatUsd } from "@/lib/prices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/dashboard/")({
  head: () => pageMeta("Dashboard", "Your PaymentHouse balances at a glance."),
  component: Overview,
});

type BalanceCardConfig = {
  id: string;
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  tone: BalanceTone;
};

function Overview() {
  const { user } = useAuth();
  useSyncUserProfile(user);
  const { data, loading, error } = useLiveAssets(user?.uid);
  const { prices, loading: pricesLoading } = usePriceMap();
  const [assetsHidden] = useBalanceHidden("assets");

  const assets = data ?? [];
  const assetMap = new Map(assets.map((asset) => [asset.symbol, asset]));

  // USD is shown on the USD page only, so the Overview ignores it
  const overviewAssets = assets.filter((asset) => asset.symbol !== "USD");

  const ethAsset = assetMap.get("ETH");
  const ethValue =
    ((ethAsset?.balance ?? 0) + (ethAsset?.locked ?? 0)) * unitPrice("ETH", prices);

  const totalBalance = overviewAssets.reduce(
    (sum, asset) => sum + (asset.balance + asset.locked) * unitPrice(asset.symbol, prices),
    0,
  );

  const lockedBalance = overviewAssets.reduce(
    (sum, asset) => sum + asset.locked * unitPrice(asset.symbol, prices),
    0,
  );

  const assetsHeld = overviewAssets.filter((asset) => asset.balance + asset.locked > 0).length;

  // Display all supported assets, including assets with zero balances.
  const supportedAssets = ASSET_SYMBOLS.map(
    (symbol) =>
      assetMap.get(symbol) ?? {
        symbol,
        balance: 0,
        locked: 0,
      },
  );

  // Preserve any additional assets returned by Firebase.
  const extraAssets = assets.filter(
    (asset) => !ASSET_SYMBOLS.includes(asset.symbol as (typeof ASSET_SYMBOLS)[number]),
  );

  const allAssets = [...supportedAssets, ...extraAssets].filter(
    (asset) => asset.symbol !== "USD",
  );

  const balanceCards: BalanceCardConfig[] = [
    {
      id: "total",
      label: "Total balance",
      value: formatUsd(totalBalance),
      hint: "Available and locked assets",
      icon: Wallet,
      tone: "primary",
    },
    {
      id: "ethereum",
      label: "Ethereum balance",
      value: formatUsd(ethValue),
      hint: "Ethereum",
      icon: Coins,
      tone: "purple",
    },
    {
      id: "locked",
      label: "Locked balance",
      value: formatUsd(lockedBalance),
      hint: "Assets currently locked",
      icon: LockKeyhole,
      tone: "amber",
    },
  ];

  return (
    <>
      <PageTitle
        title="Overview"
        description="Welcome to your PaymentHouse dashboard."
        actions={
          <Button asChild>
            <a href="/dashboard/Ethereum">
              <ArrowLeftRight className="mr-2 h-4 w-4" />
              Convert
            </a>
          </Button>
        }
      />

      <Loadable loading={loading} error={error}>
        <div className="space-y-6">
          {/* Main balance cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {balanceCards.map((card) => (
              <BalanceCard key={card.id} {...card} />
            ))}

            <StatCard
              label="Assets held"
              value={assetsHeld}
              hint="Assets with a balance"
              icon={<CreditCard className="h-5 w-5" />}
            />
          </div>

          {/* Quick actions */}
          <Panel title="Quick actions">
            <div className="grid gap-3 sm:grid-cols-2">
              <a
                href="/dashboard/Ethereum"
                className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:bg-accent"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ArrowLeftRight className="h-5 w-5" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Convert assets</span>
                  <span className="text-sm text-muted-foreground">Explore the conversion</span>
                </span>
              </a>

              <a
                href="/dashboard/USD"
                className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:bg-accent"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CreditCard className="h-5 w-5" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">USD View</span>
                  <span className="text-sm text-muted-foreground">View the USD dashboard</span>
                </span>
              </a>
            </div>
          </Panel>

          {/* Asset list */}
          <Panel
            title="Your assets"
            action={
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {COINS.length} supported cryptocurrencies
                </span>
                <BalanceToggle id="assets" label="asset amounts" />
              </div>
            }
            bodyClassName="p-0"
          >
            {allAssets.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">No supported assets available.</p>
            ) : (
              <div className="divide-y">
                {allAssets.map((asset) => {
                  const price = unitPrice(asset.symbol, prices);
                  const holdingValue = (asset.balance + asset.locked) * price;

                  return (
                    <div key={asset.symbol} className="flex items-center gap-3 px-5 py-4">
                      <CoinAvatar symbol={asset.symbol} />

                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{assetName(asset.symbol)}</p>

                        <p className="text-sm text-muted-foreground">
                          {assetsHidden ? MASK : formatAmount(asset.balance, asset.symbol)}
                          {asset.locked > 0 && (
                            <span className="ml-2">
                              +{" "}
                              {assetsHidden ? MASK : formatAmount(asset.locked, asset.symbol)}{" "}
                              locked
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-semibold">
                          {assetsHidden ? MASK : formatUsd(holdingValue)}
                        </p>

                        {asset.locked > 0 && (
                          <p className="text-xs text-muted-foreground">Includes locked assets</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {pricesLoading && (
            <p className="text-xs text-muted-foreground">Updating market prices…</p>
          )}
        </div>
      </Loadable>
    </>
  );
}