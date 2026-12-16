import { useLocalSearchParams } from "expo-router";
import { PlacesMapScreen } from "@/features/places/PlacesMapScreen";

function coordinate(value: string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function PlacesMapRoute() {
  const { lat, lon } = useLocalSearchParams<{ lat?: string; lon?: string }>();
  const latitude = coordinate(lat);
  const longitude = coordinate(lon);
  return <PlacesMapScreen focus={latitude !== null && longitude !== null ? { lat: latitude, lon: longitude } : undefined} />;
}
