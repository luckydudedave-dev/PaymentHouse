// src/lib/admin-deduct.ts
import {
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { firestore } from "@/lib/firebase/client";

export type DeductMode = "amount" | "all";

export type DeductInput = {
  uid: string;
  userEmail?: string;
  symbol?: string; // defaults to "ETH"
  mode: DeductMode;
  amount?: number; // required when mode === "amount"
  note?: string;
  adminEmail?: string;
  adminUid?: string;

  /** Legacy names from the first version of the panel, still accepted. */
  reason?: string;
  staffUid?: string;
};

export type DeductResult = {
  removed: number;
  balanceAfter: number;
  lockedAfter: number;
};

const round = (n: number) => Number(n.toFixed(12));

/**
 * Removes funds from ONE asset (default ETH).
 * - "amount": deducts from the available balance only.
 * - "all":    zeroes both the available and the locked balance.
 *
 * Location: wallets/{uid}/assets/{symbol}
 * Firestore rejects `undefined`, so every written field has a fallback.
 */
export async function deductUserAsset(input: DeductInput): Promise<DeductResult> {
  const { uid, mode } = input;
  const symbol = input.symbol ?? "ETH";

  const userEmail = input.userEmail ?? "";
  const adminEmail = input.adminEmail ?? "";
  const adminUid = input.adminUid ?? input.staffUid ?? "";
  const note = (input.note ?? input.reason ?? "").trim() || null;

  if (!uid) throw new Error("Select a user.");
  if (!adminUid) throw new Error("Staff sign-in could not be verified. Please sign in again.");
  if (mode === "amount" && !(Number.isFinite(input.amount) && Number(input.amount) > 0)) {
    throw new Error("Amount must be greater than 0.");
  }

  const db = firestore();
  const assetRef = doc(db, "wallets", uid, "assets", symbol);
  const ledgerRef = doc(collection(db, "fundingLedger"));

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(assetRef);
    if (!snap.exists()) throw new Error(`This user has no ${symbol} balance.`);

    const balance = Number(snap.data().balance ?? 0);
    const locked = Number(snap.data().locked ?? 0);

    let removed: number;
    let balanceAfter: number;
    let lockedAfter: number;

    if (mode === "all") {
      removed = round(balance + locked);
      balanceAfter = 0;
      lockedAfter = 0;
    } else {
      removed = round(Number(input.amount));
      if (removed > balance) {
        throw new Error(`Amount is more than the available balance (${balance} ${symbol}).`);
      }
      balanceAfter = round(balance - removed);
      lockedAfter = locked;
    }

    if (removed <= 0) throw new Error(`This user has no ${symbol} to remove.`);

    tx.update(assetRef, {
      balance: balanceAfter,
      locked: lockedAfter,
      updatedAt: serverTimestamp(),
    });

    tx.set(ledgerRef, {
      type: "admin_deduction",
      scope: "asset",
      uid,
      userEmail,
      symbol,
      amount: removed,
      mode,
      balanceBefore: balance,
      balanceAfter,
      lockedBefore: locked,
      lockedAfter,
      note,
      adminUid,
      adminEmail,
      createdAt: serverTimestamp(),
    });

    return { removed, balanceAfter, lockedAfter };
  });
}

/* -------------------------------------------------------------------------- */
/*  Total balance (all assets except USD, same as the dashboard "Total")       */
/* -------------------------------------------------------------------------- */

export type DeductTotalInput = {
  uid: string;
  userEmail?: string;
  mode: DeductMode;
  usdAmount?: number; // required when mode === "amount"
  /** Returns the USD price of one unit of an asset (use unitPrice from @/lib/data/assets). */
  getPrice: (symbol: string) => number;
  note?: string;
  adminEmail?: string;
  adminUid?: string;
};

export type DeductTotalResult = {
  removedUsd: number;
  assets: { symbol: string; removed: number }[];
};

/**
 * Removes funds from the user's TOTAL balance (every asset except USD).
 * - "amount": takes `usdAmount` out of the AVAILABLE balances, proportionally,
 *             so every asset shrinks by the same percentage.
 * - "all":    zeroes available and locked balance of every asset.
 *
 * All asset updates and ledger entries happen in one transaction.
 */
export async function deductTotalBalance(input: DeductTotalInput): Promise<DeductTotalResult> {
  const { uid, mode, getPrice } = input;

  const userEmail = input.userEmail ?? "";
  const adminEmail = input.adminEmail ?? "";
  const adminUid = input.adminUid ?? "";
  const note = (input.note ?? "").trim() || null;

  if (!uid) throw new Error("Select a user.");
  if (!adminUid) throw new Error("Staff sign-in could not be verified. Please sign in again.");
  if (mode === "amount" && !(Number.isFinite(input.usdAmount) && Number(input.usdAmount) > 0)) {
    throw new Error("Amount must be greater than 0.");
  }

  const db = firestore();

  // Find which assets the user has (USD is excluded, like the dashboard total)
  const list = await getDocs(collection(db, "wallets", uid, "assets"));
  const symbols = list.docs.map((d) => d.id).filter((s) => s !== "USD");
  if (symbols.length === 0) throw new Error("This user has no assets to deduct from.");

  const batchRef = doc(collection(db, "fundingLedger"));
  const batchId = batchRef.id;

  return runTransaction(db, async (tx) => {
    // All reads first
    const rows: {
      symbol: string;
      balance: number;
      locked: number;
      price: number;
    }[] = [];

    for (const symbol of symbols) {
      const snap = await tx.get(doc(db, "wallets", uid, "assets", symbol));
      if (!snap.exists()) continue;
      rows.push({
        symbol,
        balance: Number(snap.data().balance ?? 0),
        locked: Number(snap.data().locked ?? 0),
        price: getPrice(symbol),
      });
    }

    const availableUsd = rows.reduce((s, r) => s + r.balance * r.price, 0);
    const lockedUsd = rows.reduce((s, r) => s + r.locked * r.price, 0);

    let fraction = 0;
    if (mode === "amount") {
      const wanted = Number(input.usdAmount);
      if (availableUsd <= 0) {
        throw new Error("No available balance to deduct from, or market prices are unavailable.");
      }
      if (wanted > availableUsd + 1e-9) {
        throw new Error(`Amount is more than the available total balance ($${availableUsd.toFixed(2)}).`);
      }
      fraction = Math.min(1, wanted / availableUsd);
    } else if (availableUsd + lockedUsd <= 0 && rows.every((r) => r.balance + r.locked === 0)) {
      throw new Error("This user has no balance to remove.");
    }

    const results: { symbol: string; removed: number }[] = [];
    let removedUsd = 0;

    // Then all writes
    for (const r of rows) {
      let removed: number;
      let balanceAfter: number;
      let lockedAfter: number;

      if (mode === "all") {
        removed = round(r.balance + r.locked);
        balanceAfter = 0;
        lockedAfter = 0;
      } else {
        removed = round(r.balance * fraction);
        balanceAfter = Math.max(0, round(r.balance - removed));
        lockedAfter = r.locked;
      }

      if (removed <= 0) continue;

      tx.update(doc(db, "wallets", uid, "assets", r.symbol), {
        balance: balanceAfter,
        locked: lockedAfter,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(collection(db, "fundingLedger")), {
        type: "admin_deduction",
        scope: "total",
        batchId,
        uid,
        userEmail,
        symbol: r.symbol,
        amount: removed,
        usdValue: round(removed * r.price),
        mode,
        balanceBefore: r.balance,
        balanceAfter,
        lockedBefore: r.locked,
        lockedAfter,
        note,
        adminUid,
        adminEmail,
        createdAt: serverTimestamp(),
      });

      removedUsd += removed * r.price;
      results.push({ symbol: r.symbol, removed });
    }

    if (results.length === 0) throw new Error("There was nothing to remove.");

    return { removedUsd: round(removedUsd), assets: results };
  });
}