"use client";

import { useRouter } from "next/navigation";
import { setIconCount } from "@/lib/pwa/push";
import { signOut } from "@/lib/auth/client";

export function useSignOut() {
  const router = useRouter();
  return () => {
    setIconCount(0); // the push registration goes with the session
    void signOut({ fetchOptions: { onSuccess: () => { router.push("/login"); router.refresh(); } } });
  };
}
