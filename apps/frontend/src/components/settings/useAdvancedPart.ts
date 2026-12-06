import { useDisclosure } from "@mantine/hooks";
import { useState } from "react";
import { useArrival } from "./useArrival";

export function useAdvancedPart(sections: readonly string[]) {
  const arrival = useArrival();
  const [followed, setFollowed] = useState<typeof arrival>();
  const [opened, { open, toggle }] = useDisclosure(false);
  if (arrival !== followed) {
    setFollowed(arrival);
    if (sections.includes(arrival.hash)) open();
  }
  return { opened, toggle };
}
