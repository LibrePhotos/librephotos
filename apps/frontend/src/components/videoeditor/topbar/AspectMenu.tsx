import { MOVIE_ASPECTS, type MovieAspect } from "@librephotos/api-client";
import { Button, Menu } from "@mantine/core";
import { IconAspectRatio, IconCheck, IconChevronDown } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { setAspect } from "../document/operations";
import { useEditor } from "../editor/EditorContext";

export function AspectMenu({ compact = false }: Readonly<{ compact?: boolean }>) {
  const { t } = useTranslation();
  const editor = useEditor();
  const current = editor.document.aspect;
  const choose = (aspect: MovieAspect) => editor.commands.change(document => setAspect(document, aspect));
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button
          variant="subtle"
          color="gray"
          size={compact ? "compact-md" : "sm"}
          leftSection={compact ? undefined : <IconAspectRatio size={18} />}
          rightSection={<IconChevronDown size={16} />}
          aria-label={t("movieEditor.aspectLabel", { aspect: current })}
        >
          {current}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {MOVIE_ASPECTS.map(aspect => (
          <Menu.Item
            key={aspect}
            onClick={() => choose(aspect)}
            rightSection={aspect === current ? <IconCheck size={14} /> : null}
          >
            {aspect}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
