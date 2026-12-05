import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";

import { firebaseAuth } from "@/lib/firebase/client";

export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let unsubscribe = () => {};

    try {
      unsubscribe = onAuthStateChanged(firebaseAuth(), async (firebaseUser) => {
        if (!firebaseUser) {
          setIsAdmin(false);
          return;
        }
        const token = await firebaseUser.getIdTokenResult(true);
        setIsAdmin(token.claims.role === "admin");
      });
    } catch {
      setIsAdmin(false);
    }

    return () => unsubscribe();
  }, []);

  return isAdmin;
}