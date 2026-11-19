"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-renders the server component on an interval, e.g. while waiting for a webhook. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
