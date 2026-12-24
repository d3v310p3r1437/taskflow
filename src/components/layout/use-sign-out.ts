"use client";

import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth/client";

export function useSignOut() {
  const router = useRouter();
  return () => {
    void signOut({ fetchOptions: { onSuccess: () => { router.push("/login"); router.refresh(); } } });
  };
}
