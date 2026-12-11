import { useLocalSearchParams } from "expo-router";
import { FaceTaggingScreen } from "@/features/faces/FaceTaggingScreen";
import { isFaceTab } from "@/features/faces/faceTabs";

export default function CollectionsFacesRoute() {
  const { tab, person } = useLocalSearchParams<{ tab?: string; person?: string }>();
  const personId = person === undefined ? NaN : Number(person);
  return (
    <FaceTaggingScreen
      initialTab={isFaceTab(tab) ? tab : "inferred"}
      initialPerson={Number.isInteger(personId) && personId > 0 ? personId : null}
      fallback="/albums"
    />
  );
}
