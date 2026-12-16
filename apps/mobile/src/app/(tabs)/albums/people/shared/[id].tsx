import { useLocalSearchParams } from "expo-router";
import { SharedPersonScreen } from "@/features/albums/SharedPersonScreen";

export default function SharedPersonRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SharedPersonScreen id={Number.parseInt(id ?? "", 10) || 0} />;
}
