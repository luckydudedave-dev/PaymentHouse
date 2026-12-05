import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";

import { firestore } from "@/lib/firebase/client";

const addressDoc = () => doc(firestore(), "settings", "ethDeposit");

export const isValidEthAddress = (v: string) => /^0x[a-fA-F0-9]{40}$/.test(v.trim());

export function useDepositAddress() {
  const [address, setAddress] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribe = () => {};

    try {
      unsubscribe = onSnapshot(
        addressDoc(),
        (snap) => {
          setAddress(snap.exists() ? (snap.data().address as string) : null);
          setLoading(false);
        },
        (error) => {
          console.error("Could not load deposit address:", error);
          setLoading(false);
        },
      );
    } catch (error) {
      // Firebase not configured yet
      console.error(error);
      setLoading(false);
    }

    return () => unsubscribe();
  }, []);

  return { address, loading };
}

export async function saveDepositAddress(address: string, adminUid: string) {
  await setDoc(addressDoc(), {
    address: address.trim(),
    updatedAt: Date.now(),
    updatedBy: adminUid,
  });
}