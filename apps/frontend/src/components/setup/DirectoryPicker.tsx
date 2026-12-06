import type { CreatedFolder, DirTree } from "@librephotos/api-client";
import { Box, Button, Grid, Group, Text, TextInput, Tree } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconFolderPlus } from "@tabler/icons-react";
import React, { useEffect, useRef, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { folderProblemText } from "../../util/folderProblem";
import { DisabledReason } from "../common/DisabledReason";
import { Panel } from "../common/surfaces/Panel";
import { FolderRow } from "./FolderRow";
import { NewFolderRow } from "./NewFolderRow";
import { useFolderTree } from "./useFolderTree";

type DirectoryPickerProps = Readonly<{
  value: string;
  onChange: (path: string) => void;
  onValidityChange?: (isValid: boolean) => void;
  savedValue?: string;
  placeholder?: string;
  label?: React.ReactNode;
  /** Shown right under the input, above the folder tree. */
  hint?: React.ReactNode;
  description?: React.ReactNode;
  /** Form field name; give each picker on a page its own. */
  name?: string;
  treeHeight?: number;
}>;

export function newFolderParent(value: string, isUsable: boolean, tops: readonly DirTree[]): string | null {
  if (value) {
    return isUsable ? value : null;
  }
  return tops.length === 1 ? (tops[0]?.absolute_path ?? null) : null;
}

function NewFolderButton({ parent, onClick }: Readonly<{ parent: string | null; onClick: () => void }>) {
  const { t } = useTranslation();
  return (
    <DisabledReason reason={parent === null && t("directorypicker.choosefolderfirst")}>
      <Button variant="subtle" size="compact-sm" leftSection={<IconFolderPlus size={14} />} onClick={onClick}>
        {t("directorypicker.newfolder")}
      </Button>
    </DisabledReason>
  );
}

function chooseFocusedRow(event: KeyboardEvent<HTMLElement>) {
  const item = event.target;
  if (event.key !== "Enter" || !(item instanceof HTMLElement) || item.getAttribute("role") !== "treeitem") return;
  event.preventDefault();
  item.querySelector<HTMLElement>(":scope > [data-value]")?.click();
}

export function DirectoryPicker(props: DirectoryPickerProps) {
  const {
    value,
    onChange,
    onValidityChange,
    savedValue,
    placeholder,
    label,
    hint,
    description,
    name = "scan_directory",
    treeHeight = 240,
  } = props;
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const folders = useFolderTree(value);
  const { chosen } = folders;
  const [creating, { open: startCreating, close: stopCreating }] = useDisclosure(false);

  const problem = folderProblemText(t, folders.problemCode, folders.tops);
  const isValid = problem === null || value === savedValue;
  useEffect(() => {
    onValidityChange?.(isValid);
  }, [isValid, onValidityChange]);

  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>("li[data-selected] > [data-value]");
    if (!list || !row) return;
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const isHidden = top < 0 || top + row.offsetHeight > list.clientHeight;
    if (isHidden) list.scrollTop += top - list.clientHeight / 3;
  }, [chosen]);

  const choose = (path: string) => {
    folders.chosenByClick(path);
    onChange(path);
  };
  const folderCreated = (folder: CreatedFolder) => {
    choose(folder.absolute_path);
    stopCreating();
  };

  const parentForNew = newFolderParent(value, problem === null, folders.tops);

  return (
    <>
      <Grid grow>
        <Grid.Col span={9}>
          <TextInput
            label={label}
            placeholder={placeholder}
            name={name}
            value={value}
            onChange={event => onChange(event.currentTarget.value)}
            error={problem}
          />
        </Grid.Col>
      </Grid>
      {hint}
      {/* A long description wraps; the button keeps its width. */}
      <Group justify="space-between" align="flex-end" wrap="nowrap" gap="xs">
        <Box flex={1} miw={0}>
          {description}
        </Box>
        <Box flex="none">
          <NewFolderButton parent={parentForNew} onClick={startCreating} />
        </Box>
      </Group>
      {/* Grows with the expanded folders up to treeHeight instead of reserving
          it: the tree starts as a single row. The border shows it is a list. */}
      <Panel ref={listRef} p={4} mt={4} mah={treeHeight} style={{ overflow: "auto" }}>
        {creating && parentForNew !== null && (
          <NewFolderRow parent={parentForNew} onCreated={folderCreated} onCancel={stopCreating} />
        )}
        {folders.isError && folders.tops.length === 0 && (
          <Group gap="xs" p="xs">
            <Text size="sm">{t("directorypicker.listfailed")}</Text>
            <Button size="compact-sm" variant="default" onClick={() => void folders.refetch()}>
              {t("directorypicker.retry")}
            </Button>
          </Group>
        )}
        <Tree
          tree={folders.tree}
          data={folders.nodes}
          expandOnClick={false}
          allowRangeSelection={false}
          onKeyDown={chooseFocusedRow}
          renderNode={row => (
            <FolderRow
              {...row}
              loading={folders.isLoading(row.node.value)}
              problem={folderProblemText(t, folders.problemIn(row.node.value), folders.tops)}
              onChoose={choose}
            />
          )}
        />
      </Panel>
      {folders.startsAtPlaces && (
        <Text size="sm" c="dimmed" mt={4}>
          {t("directorypicker.driveshint")}
        </Text>
      )}
    </>
  );
}
