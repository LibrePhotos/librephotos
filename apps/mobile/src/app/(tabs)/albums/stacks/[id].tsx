import { useLocalSearchParams } from "expo-router";
import { StackScreen } from "@/features/organize/StackScreen";

export default function StackRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StackScreen stackId={id ?? ""} />;
}
