import { useEffect, useState } from "react";

export type DemoDepositStatus = "pending" | "approved" | "rejected";

export type DemoDepositRequest = {
  id: string;
  uid: string;
  userEmail: string;
  userName: string;
  ethAmount: number;
  estimatedUsd: number;
  receiptName: string;
  receiptType: string;
  receiptDataUrl: string;
  status: DemoDepositStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  creditedUsd?: number;
};

const COLLECTION = "demoDepositRequests";

export async function saveDemoDepositRequest(request: DemoDepositRequest): Promise<void> {
  const [{ doc, setDoc }, { firestore }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/client"),
  ]);

  await setDoc(doc(firestore(), COLLECTION, request.id), request);
}

export async function reviewDemoDepositRequest(
  id: string,
  status: "approved" | "rejected",
  reviewerEmail: string,
  creditedUsd?: number,
): Promise<void> {
  const [{ doc, updateDoc }, { firestore }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/client"),
  ]);

  const changes = {
    status,
    reviewedAt: Date.now(),
    reviewedBy: reviewerEmail,
    ...(status === "approved" ? { creditedUsd } : {}),
  };

  await updateDoc(doc(firestore(), COLLECTION, id), changes);
}

/**
 * Pass a UID to read that user's requests.
 * Omit the UID for the staff review queue.
 * Firestore Security Rules enforce the actual permissions.
 */
export function useDemoDepositRequests(uid?: string) {
  const [requests, setRequests] = useState<DemoDepositRequest[]>([]);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    async function listen() {
      try {
        const [fs, client] = await Promise.all([
          import("firebase/firestore"),
          import("@/lib/firebase/client"),
        ]);

        if (cancelled) return;

        const constraints = [...(uid ? [fs.where("uid", "==", uid)] : []), fs.limit(100)];

        const requestsQuery = fs.query(
          fs.collection(client.firestore(), COLLECTION),
          ...constraints,
        );

        unsubscribe = fs.onSnapshot(
          requestsQuery,
          (snapshot) => {
            const results = snapshot.docs.map((document) => document.data() as DemoDepositRequest);

            results.sort((a, b) => b.createdAt - a.createdAt);
            setRequests(results);
          },
          (error) => {
            console.error("Demo request listener failed:", error);
          },
        );
      } catch (error) {
        console.error("Could not load demo requests:", error);
      }
    }

    void listen();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [uid]);

  return requests;
}
