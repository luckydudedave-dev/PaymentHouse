// src/lib/admin-funding.ts
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { useEffect, useState } from "react";

import { firestore } from "@/lib/firebase/client";

export type FundingInput = {
  uid: string;
  userEmail: string;
  symbol: string;
  amount: number; // amount in the asset's own units (e.g. 0.5 ETH)
  note?: string;
  adminEmail: string;
  adminUid: string;
};

/**
 * Credits an asset balance for a user.
 * Runs in a transaction so the balance update and the audit-ledger entry
 * either both succeed or both fail.
 *
 * ASSUMPTION: balances live at wallets/{uid}/assets/{symbol}
 * with the shape { symbol, balance, locked }.
 */
export async function fundUserAsset(input: FundingInput) {
  const { uid, userEmail, symbol, amount, note, adminEmail, adminUid } = input;

  if (!uid) throw new Error("Select a user.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be greater than 0.");

  const db = firestore();
  const assetRef = doc(db, "wallets", uid, "assets", symbol);
  const ledgerRef = doc(collection(db, "fundingLedger"));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(assetRef);
    const current = snap.exists() ? Number(snap.data().balance ?? 0) : 0;
    const next = current + amount;

    if (snap.exists()) {
      tx.update(assetRef, { balance: next, updatedAt: serverTimestamp() });
    } else {
      tx.set(assetRef, { symbol, balance: amount, locked: 0, updatedAt: serverTimestamp() });
    }

    tx.set(ledgerRef, {
      type: "admin_funding",
      uid,
      userEmail,
      symbol,
      amount,
      balanceBefore: current,
      balanceAfter: next,
      note: note?.trim() || null,
      adminUid,
      adminEmail,
      createdAt: serverTimestamp(),
    });
  });
}

/** Realtime assets for one user, so the dashboard updates the moment an admin funds them. */
export function useLiveAssets(uid?: string) {
  const [data, setData] = useState<{ symbol: string; balance: number; locked: number }[] | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    let unsub: (() => void) | undefined;
    try {
      const db = firestore();
      unsub = onSnapshot(
          collection(db, "wallets", uid, "assets"),
        (snap) => {
          setData(
            snap.docs.map((d) => {
              const v = d.data();
              return {
                symbol: (v.symbol as string) ?? d.id,
                balance: Number(v.balance ?? 0),
                locked: Number(v.locked ?? 0),
              };
            }),
          );
          setLoading(false);
        },
        (err) => {
          console.error("Live assets error:", err);
          setError(err.message);
          setLoading(false);
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load assets.");
      setLoading(false);
    }

    return () => unsub?.();
  }, [uid]);

  return { data, loading, error };
}

export type FundableUser = { uid: string; email: string; label: string };

/** Lists users for the admin funding dropdown (staff only, enforced by Firestore rules). */
export function useFundableUsers() {
  const [users, setUsers] = useState<FundableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    try {
      const db = firestore();
      unsub = onSnapshot(
        collection(db, "users"),
        (snap) => {
          const list = snap.docs.map((d) => {
            const v = d.data();
            const fullName = `${v.firstName ?? ""} ${v.lastName ?? ""}`.trim();
            const email = (v.email as string) ?? "";
            return {
              uid: (v.uid as string) ?? d.id,
              email,
              label:
                (v.displayName as string) ||
                (v.name as string) ||
                (v.fullName as string) ||
                fullName ||
                email ||
                d.id,
            };
          });
          list.sort((a, b) => a.label.localeCompare(b.label));
          setUsers(list);
          setLoading(false);
        },
        (err) => {
          console.error("Users list error:", err);
          setError(err.message);
          setLoading(false);
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users.");
      setLoading(false);
    }
    return () => unsub?.();
  }, []);

  return { users, loading, error };
}


/** Finds a user by the email on their account (staff only, enforced by Firestore rules). */
export async function findUserByEmail(rawEmail: string): Promise<FundableUser | null> {
  const typed = rawEmail.trim();
  if (!typed) return null;


    // If it doesn't look like an email, treat it as a user UID.
  if (!typed.includes("@")) {
    return { uid: typed, email: "", label: `UID ${typed}` };
  }

  const db = firestore();
  const usersRef = collection(db, "users");

  // Firestore matches are case-sensitive, so try what was typed, then lowercase.
  const candidates = Array.from(new Set([typed, typed.toLowerCase()]));

  for (const candidate of candidates) {
    const snap = await getDocs(query(usersRef, where("email", "==", candidate), limit(1)));
    if (!snap.empty) {
      const d = snap.docs[0];
      const v = d.data();
      const fullName = `${v.firstName ?? ""} ${v.lastName ?? ""}`.trim();
      const email = (v.email as string) ?? candidate;
      return {
        uid: (v.uid as string) ?? d.id,
        email,
        label:
          (v.displayName as string) ||
          (v.name as string) ||
          (v.fullName as string) ||
          fullName ||
          email,
      };
    }
  }
  return null;
}


/** Saves the signed-in user's basic profile so admins can find them by email. */
export function useSyncUserProfile(
  user?: { uid: string; email?: string | null; displayName?: string | null } | null,
) {
  useEffect(() => {
    if (!user?.uid || !user.email) return;
    try {
      const db = firestore();
      setDoc(
        doc(db, "users", user.uid),
        {
          uid: user.uid,
          email: user.email.toLowerCase(),
          displayName: user.displayName || user.email,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ).catch((e) => console.warn("Profile sync failed:", e));
    } catch (e) {
      console.warn("Profile sync skipped:", e);
    }
  }, [user?.uid, user?.email, user?.displayName]);
}