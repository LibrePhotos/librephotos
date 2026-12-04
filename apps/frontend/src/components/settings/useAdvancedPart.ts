import { useDisclosure } from "@mantine/hooks";
import { useLocation } from "@tanstack/react-router";
import { useState } from "react";

export function useAdvancedPart(sections: readonly string[]) {
  const hash = useLocation({ select: location => location.hash });
  const [followed, setFollowed] = useState("");
  const [opened, { open, toggle }] = useDisclosure(false);
  if (hash !== followed) {
    setFollowed(hash);
    if (sections.includes(hash)) open();
  }
  return { opened, toggle };
}
