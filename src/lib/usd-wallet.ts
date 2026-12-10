import { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";

/* ------------------------------------------------------------------ */
/* Paths — adjust if your project uses different ones                  */
/* ------------------------------------------------------------------ */

// wallets/{uid}/assets/{SYMBOL} -> { symbol, balance, locked }
const assetRef = (uid: string, symbol: string) =>
  doc(firestore(), "wallets", uid, "assets", symbol);

const ledgerCol = (uid: string) => collection(firestore(), "users", uid, "ledger");

// Same collection saveDemoDepositRequest writes to (matches your rules)
const DEMO_REQUESTS = "demoDepositRequests";
const conversionRef = (id: string) => doc(firestore(), DEMO_REQUESTS, id);

// USD transfer / withdrawal requests
const USD_REQUESTS = "usd_requests";
const usdRequestRef = (id: string) => doc(firestore(), USD_REQUESTS, id);

const round2 = (n: number) => Math.round(n * 100) / 100;
const round8 = (n: number) => Math.round(n * 1e8) / 1e8;

/* ------------------------------------------------------------------ */
/* ETH -> USD conversion (client submits, admin approves)              */
/* ------------------------------------------------------------------ */

/** On submit: move ETH from balance to locked so it can't be spent twice. */
export async function lockEthForConversion(uid: string, ethAmount: number) {
  if (!(ethAmount > 0)) throw new Error("Invalid ETH amount.");

  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(assetRef(uid, "ETH"));
    const balance = Number(snap.data()?.balance ?? 0);
    const locked = Number(snap.data()?.locked ?? 0);
    if (ethAmount > balance) throw new Error("Insufficient ETH balance.");

    tx.set(
      assetRef(uid, "ETH"),
      {
        symbol: "ETH",
        balance: round8(balance - ethAmount),
        locked: round8(locked + ethAmount),
      },
      { merge: true },
    );
  });
}

/** Moves locked ETH back to balance (used if saving the request fails). */
export async function unlockEth(uid: string, ethAmount: number) {
  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(assetRef(uid, "ETH"));
    const balance = Number(snap.data()?.balance ?? 0);
    const locked = Number(snap.data()?.locked ?? 0);
    const amount = Math.min(ethAmount, locked);

    tx.set(
      assetRef(uid, "ETH"),
      {
        symbol: "ETH",
        balance: round8(balance + amount),
        locked: round8(locked - amount),
      },
      { merge: true },
    );
  });
}

/** Admin approves: remove the exact ETH from the user, credit the exact estimated USD. */
export async function approveConversion(requestId: string, reviewer: string) {
  await runTransaction(firestore(), async (tx) => {
    // All reads first
    const reqSnap = await tx.get(conversionRef(requestId));
    if (!reqSnap.exists()) throw new Error("Request not found.");

    const req = reqSnap.data();
    if (req.status !== "pending") throw new Error("This request was already reviewed.");

    const uid = String(req.uid);
    const ethAmount = Number(req.ethAmount);
    const creditedUsd = round2(Number(req.estimatedUsd));

    const ethSnap = await tx.get(assetRef(uid, "ETH"));
    const usdSnap = await tx.get(assetRef(uid, "USD"));

    const ethBalance = Number(ethSnap.data()?.balance ?? 0);
    const ethLocked = Number(ethSnap.data()?.locked ?? 0);
    if (ethLocked + 1e-9 < ethAmount) {
      throw new Error(
        "The ETH for this request is not on hold. Ask the user to submit a new request.",
      );
    }

    // Then writes
    tx.set(
      assetRef(uid, "ETH"),
      {
        symbol: "ETH",
        balance: ethBalance,
        locked: round8(Math.max(0, ethLocked - ethAmount)),
      },
      { merge: true },
    );
    tx.set(
      assetRef(uid, "USD"),
      {
        symbol: "USD",
        balance: round2(Number(usdSnap.data()?.balance ?? 0) + creditedUsd),
        locked: Number(usdSnap.data()?.locked ?? 0),
      },
      { merge: true },
    );
    tx.update(conversionRef(requestId), {
      status: "approved",
      creditedUsd,
      reviewedBy: reviewer,
      reviewedAt: Date.now(),
    });
    tx.set(doc(ledgerCol(uid)), {
      type: "convert",
      from: "ETH",
      to: "USD",
      ethAmount,
      usdAmount: creditedUsd,
      requestId,
      status: "approved",
      createdAt: serverTimestamp(),
    });
  });
}

/** Admin rejects: return the locked ETH and close the request. */
export async function rejectConversion(requestId: string, reviewer: string) {
  await runTransaction(firestore(), async (tx) => {
    const reqSnap = await tx.get(conversionRef(requestId));
    if (!reqSnap.exists()) throw new Error("Request not found.");

    const req = reqSnap.data();
    if (req.status !== "pending") throw new Error("This request was already reviewed.");

    const uid = String(req.uid);
    const ethAmount = Number(req.ethAmount);

    const ethSnap = await tx.get(assetRef(uid, "ETH"));
    const balance = Number(ethSnap.data()?.balance ?? 0);
    const locked = Number(ethSnap.data()?.locked ?? 0);
    const back = Math.min(ethAmount, locked);

    tx.set(
      assetRef(uid, "ETH"),
      {
        symbol: "ETH",
        balance: round8(balance + back),
        locked: round8(locked - back),
      },
      { merge: true },
    );
    tx.update(conversionRef(requestId), {
      status: "rejected",
      reviewedBy: reviewer,
      reviewedAt: Date.now(),
    });
  });
}



/** Admin deletes a reviewed conversion request. Pending requests can't be deleted. */
export async function deleteConversionRequest(requestId: string) {
  const snap = await getDoc(conversionRef(requestId));
  if (!snap.exists()) throw new Error("Request not found.");
  if (snap.data().status === "pending") {
    throw new Error("Approve or reject this request before deleting it.");
  }
  await deleteDoc(conversionRef(requestId));
}

/* ------------------------------------------------------------------ */
/* USD transfer / withdrawal (client requests, admin reviews)          */
/* ------------------------------------------------------------------ */

/** Moves USD from balance into locked and creates a pending request. Returns the request id. */
async function lockUsdAndRequest(
  uid: string,
  rawAmount: number,
  kind: "transfer" | "withdrawal",
  details: Record<string, string>,
): Promise<string> {
  const amount = round2(rawAmount);
  if (!Number.isFinite(amount) || amount < 0.01) throw new Error("Enter a valid amount.");

  const requestDoc = doc(collection(firestore(), USD_REQUESTS));
  const ledgerDoc = doc(ledgerCol(uid));

  await runTransaction(firestore(), async (tx) => {
    const snap = await tx.get(assetRef(uid, "USD"));
    const balance = round2(Number(snap.data()?.balance ?? 0));
    const locked = round2(Number(snap.data()?.locked ?? 0));

    if (amount > balance) {
      throw new Error(`Insufficient USD balance. Available: $${balance.toFixed(2)}.`);
    }

    // Hold the money: balance goes down, locked goes up.
    tx.set(
      assetRef(uid, "USD"),
      { symbol: "USD", balance: round2(balance - amount), locked: round2(locked + amount) },
      { merge: true },
    );
    tx.set(requestDoc, {
      uid,
      kind,
      amount,
      status: "pending",
      ledgerId: ledgerDoc.id,
      ...details,
      createdAt: serverTimestamp(),
    });
    tx.set(ledgerDoc, {
      type: kind,
      asset: "USD",
      amount,
      status: "pending",
      requestId: requestDoc.id,
      createdAt: serverTimestamp(),
    });
  });

  return requestDoc.id;
}

export type BankDetails = {
  bankName: string;
  accountName: string;
  accountNumber: string;
};

export const requestUsdTransfer = (
  uid: string,
  amount: number,
  bank: BankDetails,
  note = "",
) => lockUsdAndRequest(uid, amount, "transfer", { ...bank, method: bank.bankName, note });

export const requestUsdWithdrawal = (uid: string, amount: number, bank: BankDetails) =>
  lockUsdAndRequest(uid, amount, "withdrawal", { ...bank, method: bank.bankName });

/** Finds a user's uid by email (assumes users/{uid} has an `email` field). */
async function findUidByEmail(email: string): Promise<string> {
  const snap = await getDocs(
    query(
      collection(firestore(), "users"),
      where("email", "==", email.trim().toLowerCase()),
      limit(1),
    ),
  );
  if (snap.empty) throw new Error("No user found with the recipient's email.");
  return snap.docs[0].id;
}

/**
 * Admin approves a USD request.
 * - withdrawal: the locked USD is removed (admin pays the user outside the app)
 * - transfer: the locked USD is removed (and credited to the recipient
 *   if the request has a recipientEmail)
 */
export async function approveUsdRequest(requestId: string, reviewer: string) {
  // Queries can't run inside a transaction, so resolve the recipient first
  const preSnap = await getDoc(usdRequestRef(requestId));
  if (!preSnap.exists()) throw new Error("Request not found.");
  const pre = preSnap.data();

  const recipientUid =
    pre.kind === "transfer" && pre.recipientEmail
      ? await findUidByEmail(String(pre.recipientEmail))
      : null;

  await runTransaction(firestore(), async (tx) => {
    // All reads first
    const reqSnap = await tx.get(usdRequestRef(requestId));
    if (!reqSnap.exists()) throw new Error("Request not found.");

    const req = reqSnap.data();
    if (req.status !== "pending") throw new Error("This request was already reviewed.");

    const uid = String(req.uid);
    const amount = round2(Number(req.amount));

    if (recipientUid && recipientUid === uid) {
      throw new Error("The recipient is the same account as the sender.");
    }

    const senderSnap = await tx.get(assetRef(uid, "USD"));
    const recipientSnap = recipientUid ? await tx.get(assetRef(recipientUid, "USD")) : null;

    const balance = round2(Number(senderSnap.data()?.balance ?? 0));
    const locked = round2(Number(senderSnap.data()?.locked ?? 0));
    if (locked < amount) throw new Error("Locked USD is lower than the request.");

    // Then writes: the held amount leaves the sender for good.
    tx.set(
      assetRef(uid, "USD"),
      { symbol: "USD", balance, locked: round2(locked - amount) },
      { merge: true },
    );

    if (recipientUid && recipientSnap) {
      tx.set(
        assetRef(recipientUid, "USD"),
        {
          symbol: "USD",
          balance: round2(Number(recipientSnap.data()?.balance ?? 0) + amount),
          locked: round2(Number(recipientSnap.data()?.locked ?? 0)),
        },
        { merge: true },
      );
      tx.set(doc(ledgerCol(recipientUid)), {
        type: "transfer_received",
        asset: "USD",
        amount,
        status: "approved",
        requestId,
        createdAt: serverTimestamp(),
      });
    }

    tx.update(usdRequestRef(requestId), {
      status: "approved",
      reviewedBy: reviewer,
      reviewedAt: Date.now(),
    });
    if (req.ledgerId) {
      tx.update(doc(ledgerCol(uid), String(req.ledgerId)), { status: "approved" });
    }
  });
}

/** Admin rejects a USD request: the locked USD returns to the user's balance. */
export async function rejectUsdRequest(requestId: string, reviewer: string) {
  await runTransaction(firestore(), async (tx) => {
    const reqSnap = await tx.get(usdRequestRef(requestId));
    if (!reqSnap.exists()) throw new Error("Request not found.");

    const req = reqSnap.data();
    if (req.status !== "pending") throw new Error("This request was already reviewed.");

    const uid = String(req.uid);
    const amount = round2(Number(req.amount));

    const snap = await tx.get(assetRef(uid, "USD"));
    const balance = round2(Number(snap.data()?.balance ?? 0));
    const locked = round2(Number(snap.data()?.locked ?? 0));
    const back = Math.min(amount, locked);

    tx.set(
      assetRef(uid, "USD"),
      { symbol: "USD", balance: round2(balance + back), locked: round2(locked - back) },
      { merge: true },
    );
    tx.update(usdRequestRef(requestId), {
      status: "rejected",
      reviewedBy: reviewer,
      reviewedAt: Date.now(),
    });
    if (req.ledgerId) {
      tx.update(doc(ledgerCol(uid), String(req.ledgerId)), { status: "rejected" });
    }
  });
}

/* ------------------------------------------------------------------ */
/* Live history hooks (Transactions pages)                             */
/* ------------------------------------------------------------------ */

export type UsdRequest = {
  id: string;
  uid: string;
  kind: "transfer" | "withdrawal";
  amount: number;
  status: string;
  createdAt: number;
  recipientEmail?: string;
  method?: string;
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  note?: string;
};

export type ReceivedTransfer = {
  id: string;
  amount: number;
  createdAt: number;
};

const toMillis = (value: unknown): number => {
  if (typeof value === "number") return value;
  const ts = value as { toMillis?: () => number } | null;
  return ts?.toMillis ? ts.toMillis() : Date.now();
};

/** USD transfer/withdrawal requests. Pass a uid for one user, or nothing for all (staff only). */
export function useUsdRequests(uid?: string) {
  const [items, setItems] = useState<UsdRequest[]>([]);

  useEffect(() => {
    const base = collection(firestore(), USD_REQUESTS);
    const q = uid ? query(base, where("uid", "==", uid)) : query(base);

    return onSnapshot(
      q,
      (snap) =>
        setItems(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              uid: String(x.uid ?? ""),
              kind: x.kind,
              amount: Number(x.amount ?? 0),
              status: String(x.status ?? "pending"),
              createdAt: toMillis(x.createdAt),
              recipientEmail: x.recipientEmail,
              method: x.method,
              bankName: x.bankName,
              accountName: x.accountName,
              accountNumber: x.accountNumber,
              note: x.note,
            } as UsdRequest;
          }),
        ),
      (err) => {
        console.error("useUsdRequests failed:", err);
        setItems([]);
      },
    );
  }, [uid]);

  return items;
}

/** USD transfers other users sent to this user (written when the admin approves). */
export function useReceivedTransfers(uid?: string) {
  const [items, setItems] = useState<ReceivedTransfer[]>([]);

  useEffect(() => {
    if (!uid) {
      setItems([]);
      return;
    }

    const q = query(ledgerCol(uid), where("type", "==", "transfer_received"));

    return onSnapshot(
      q,
      (snap) =>
        setItems(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              amount: Number(x.amount ?? 0),
              createdAt: toMillis(x.createdAt),
            };
          }),
        ),
      (err) => {
        console.error("useReceivedTransfers failed:", err);
        setItems([]);
      },
    );
  }, [uid]);

  return items;
}