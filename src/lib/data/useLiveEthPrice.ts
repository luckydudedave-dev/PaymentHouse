import { useEffect, useRef, useState } from "react";

type Status = "loading" | "live" | "stale" | "error";

async function fromCoinbase(signal: AbortSignal): Promise<number> {
  const res = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot", {
    signal,
  });
  if (!res.ok) throw new Error("Coinbase failed");
  const json = await res.json();
  const price = Number(json?.data?.amount);
  if (!Number.isFinite(price) || price <= 0) throw new Error("Bad price");
  return price;
}

async function fromCoinGecko(signal: AbortSignal): Promise<number> {
  const res = await fetch(
    "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd",
    { signal },
  );
  if (!res.ok) throw new Error("CoinGecko failed");
  const json = await res.json();
  const price = Number(json?.ethereum?.usd);
  if (!Number.isFinite(price) || price <= 0) throw new Error("Bad price");
  return price;
}

export function useLiveEthPrice(intervalMs = 15_000) {
  const [price, setPrice] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [status, setStatus] = useState<Status>("loading");
const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function tick() {
      try {
        let next: number;
        try {
          next = await fromCoinbase(controller.signal);
        } catch {
          next = await fromCoinGecko(controller.signal);
        }
        if (cancelled) return;
        setPrice(next);
        setUpdatedAt(new Date());
        setStatus("live");
      } catch {
          if (!cancelled) setStatus((s) => (s === "live" || s === "stale" ? "stale" : "error"));

      } finally {
        if (!cancelled) timer.current = setTimeout(tick, intervalMs);
      }
    }

    tick();
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer.current);
    };
  }, [intervalMs]);

  return { price, updatedAt, status };
}
