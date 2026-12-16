import { useLocalSearchParams } from "expo-router";
import { SharedLibraryScreen } from "@/features/libraryShare/SharedLibraryScreen";

export default function SharedLibraryRoute() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  return <SharedLibraryScreen ownerId={Number(userId)} />;
}
