import { useLocalSearchParams } from "expo-router";
import { SharingScreen } from "@/features/sharing/SharingScreen";

export default function SharingRoute() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <SharingScreen initialTab={tab === "withMe" ? "withMe" : "byMe"} />;
}
