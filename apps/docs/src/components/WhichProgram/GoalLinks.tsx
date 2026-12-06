import React, { type ReactNode } from "react";
import Link from "@docusaurus/Link";
import { answersToSearch, CHOOSER_PATH, GOALS, type Goal } from "@site/src/data/whichProgram";
import { goalText } from "./goals";
import { PhoneIcon, PictureIcon, SearchIcon } from "./icons";
import styles from "./styles.module.css";

const GOAL_ICON: Record<Goal, () => ReactNode> = { find: SearchIcon, look: PictureIcon, share: PhoneIcon };

export default function GoalLinks({ labelledBy }: { labelledBy: string }): ReactNode {
  return (
    <ul className={styles.goalLinks} aria-labelledby={labelledBy}>
      {GOALS.map((goal) => {
        const GoalIcon = GOAL_ICON[goal];
        return (
          <li key={goal}>
            <Link
              className={styles.goalLink}
              to={`${CHOOSER_PATH}${answersToSearch({ goal, computer: null, chip: null })}`}
            >
              <span className={styles.deviceIcon}>
                <GoalIcon />
              </span>
              {goalText(goal).title}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
