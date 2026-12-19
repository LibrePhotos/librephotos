import { useLocalSearchParams } from "expo-router";
import { YourPlaceScreen } from "@/features/places/YourPlaceScreen";

export default function YourPlaceRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <YourPlaceScreen id={Number(id) || 0} />;
}
