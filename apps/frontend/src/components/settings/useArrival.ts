import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

type Arrival = Readonly<{ hash: string }>;

export function useArrival(): Arrival {
  const router = useRouter();
  const [arrival, setArrival] = useState<Arrival>(() => ({ hash: router.latestLocation.hash }));
  useEffect(() => router.subscribe("onRendered", ({ toLocation }) => setArrival({ hash: toLocation.hash })), [router]);
  return arrival;
}
