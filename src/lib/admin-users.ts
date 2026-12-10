import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";

export type AccountProfile = {
  uid: string;
  email: string;
  displayName: string;
  updatedAt: number;
};

const toMillis = (value: unknown): number => {
  if (typeof value === "number") return value;
  const ts = value as { toMillis?: () => number } | null;
  return ts?.toMillis ? ts.toMillis() : 0;
};

/** Every user profile document (staff only, matches your Firestore rules). */
export function useAllUsers(enabled: boolean) {
  const [users, setUsers] = useState<AccountProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    return onSnapshot(
      collection(firestore(), "users"),
      (snap) => {
        setUsers(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                uid: d.id,
                email: String(x.email ?? ""),
                displayName: String(x.displayName ?? ""),
                updatedAt: toMillis(x.updatedAt),
              };
            })
            .sort((a, b) => b.updatedAt - a.updatedAt),
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error("useAllUsers failed:", err);
        setError(err.message);
        setLoading(false);
      },
    );
  }, [enabled]);

  return { users, loading, error };
}