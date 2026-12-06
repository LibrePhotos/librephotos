import { translate } from "@docusaurus/Translate";
import type { Goal } from "@site/src/data/whichProgram";

export type GoalText = { title: string; sub: string };

export function goalText(goal: Goal): GoalText {
  const texts: Record<Goal, GoalText> = {
    find: {
      title: translate({ id: "download.goal.find", message: "Find my photos again" }),
      sub: translate({ id: "download.goal.find.sub", message: "Type dog or beach, and see the photos that show it." }),
    },
    look: {
      title: translate({ id: "download.goal.look", message: "Just look at my pictures" }),
      sub: translate({
        id: "download.goal.look.sub",
        message: "Go through your folders on this computer and give stars.",
      }),
    },
    share: {
      title: translate({ id: "download.goal.share", message: "See them on my phone or with family" }),
      sub: translate({ id: "download.goal.share.sub", message: "Everyone at home opens the photos in their browser." }),
    },
  };
  return texts[goal];
}
