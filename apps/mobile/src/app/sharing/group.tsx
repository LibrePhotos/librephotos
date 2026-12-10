import { useLocalSearchParams } from "expo-router";
import { SharedGroupScreen } from "@/features/sharedWithMe/SharedGroupScreen";

function groupKind(value: string | undefined): "people" | "places" | "things" {
  return value === "people" || value === "places" ? value : "things";
}

export default function SharedGroupRoute() {
  const { kind, id, title } = useLocalSearchParams<{ kind: string; id: string; title: string }>();
  return <SharedGroupScreen kind={groupKind(kind)} id={id ?? ""} title={title ?? ""} />;
}
