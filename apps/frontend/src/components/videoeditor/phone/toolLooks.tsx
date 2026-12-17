import {
  IconAdjustmentsHorizontal,
  IconArrowsLeftRight,
  IconAspectRatio,
  IconClock,
  IconCopy,
  IconCrop,
  IconGauge,
  IconLetterT,
  IconMusic,
  IconPencil,
  IconPlus,
  IconReplace,
  IconScissors,
  IconTrash,
  IconVolume,
  IconWaveSine,
} from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { ReactNode } from "react";
import type { PhoneTool } from "./tools";

export const TOOL_LOOKS: Record<PhoneTool["id"], Readonly<{ icon: ReactNode; label: ParseKeys }>> = {
  add: { icon: <IconPlus size={24} />, label: "movieEditor.tool.add" },
  text: { icon: <IconLetterT size={24} />, label: "movieEditor.tool.text" },
  music: { icon: <IconMusic size={24} />, label: "movieEditor.tool.music" },
  ratio: { icon: <IconAspectRatio size={24} />, label: "movieEditor.tool.ratio" },
  split: { icon: <IconScissors size={24} />, label: "movieEditor.tool.split" },
  speed: { icon: <IconGauge size={24} />, label: "movieEditor.tool.speed" },
  volume: { icon: <IconVolume size={24} />, label: "movieEditor.tool.volume" },
  frame: { icon: <IconCrop size={24} />, label: "movieEditor.tool.frame" },
  dissolve: { icon: <IconArrowsLeftRight size={24} />, label: "movieEditor.tool.dissolve" },
  duration: { icon: <IconClock size={24} />, label: "movieEditor.tool.duration" },
  duplicate: { icon: <IconCopy size={24} />, label: "movieEditor.tool.duplicate" },
  delete: { icon: <IconTrash size={24} />, label: "movieEditor.tool.delete" },
  titleEdit: { icon: <IconPencil size={24} />, label: "movieEditor.tool.edit" },
  titleStyle: { icon: <IconAdjustmentsHorizontal size={24} />, label: "movieEditor.tool.style" },
  titleDuration: { icon: <IconClock size={24} />, label: "movieEditor.tool.duration" },
  musicVolume: { icon: <IconVolume size={24} />, label: "movieEditor.tool.volume" },
  fadeOut: { icon: <IconWaveSine size={24} />, label: "movieEditor.tool.fadeOut" },
  replace: { icon: <IconReplace size={24} />, label: "movieEditor.tool.replace" },
  remove: { icon: <IconTrash size={24} />, label: "movieEditor.tool.remove" },
};
