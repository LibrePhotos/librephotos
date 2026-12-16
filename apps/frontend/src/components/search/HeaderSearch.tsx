import { CloseButton, Combobox, Group, Kbd, UnstyledButton, useCombobox, useMantineTheme } from "@mantine/core";
import { getHotkeyHandler, useMediaQuery } from "@mantine/hooks";
import { spotlight } from "@mantine/spotlight";
import { IconSearch } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccessToken } from "../../api_client/auth";
import { useRecentSearches } from "../../hooks/useRecentSearches";
import { searchOptionPath, SearchOptionType, searchTermPath, type SearchOption } from "../../service/useSearch";
import classes from "./HeaderSearch.module.css";
import { narrowsSearch } from "./searchFilter";
import { SearchSuggestionRow } from "./SearchSuggestionRow";
import { useSearchDraft } from "./useSearchDraft";
import { useKeptSearch } from "./useSearchNarrowing";
import { useSearchSuggestions, type SuggestionGroup } from "./useSearchSuggestions";

const isMac = () => /(Mac|iPhone|iPod|iPad)/i.test(navigator.userAgent);

const keepFocus = (event: React.MouseEvent) => event.preventDefault();

type PreselectProps = Readonly<{ opened: boolean; content: string; first: boolean; select: (first: boolean) => void }>;

function Preselect({ opened, content, first, select }: PreselectProps) {
  useEffect(() => {
    if (opened) select(first);
  }, [opened, content, first, select]);
  return null;
}

type SuggestionListProps = Readonly<{ groups: readonly SuggestionGroup[]; text: string; onClearRecent: () => void }>;

function SuggestionList({ groups, text, onClearRecent }: SuggestionListProps) {
  const { t } = useTranslation();
  return groups.map(({ id, labelKey, clearable, items }) => {
    const rows = items.map(item => <SearchSuggestionRow key={item.id} suggestion={item} text={text} />);
    if (labelKey === undefined) return <React.Fragment key={id}>{rows}</React.Fragment>;
    const label = (
      <Group justify="space-between" w="100%">
        {t(labelKey)}
        {clearable && (
          <UnstyledButton className={classes.clearRecent} tabIndex={-1} onClick={onClearRecent}>
            {t("clear")}
          </UnstyledButton>
        )}
      </Group>
    );
    return (
      <Combobox.Group key={id} label={label}>
        {rows}
      </Combobox.Group>
    );
  });
}

type Props = Readonly<{ rightActions?: React.ReactNode }>;

export function HeaderSearch({ rightActions }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const theme = useMantineTheme();
  const phone = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`, undefined, { getInitialValueInEffect: false });
  const input = useRef<HTMLInputElement>(null);
  const windowLeft = useRef(false);
  const draft = useSearchDraft();
  const kept = useKeptSearch();
  const { data: auth } = useAccessToken();
  const recent = useRecentSearches(auth?.access?.user_id.toString());
  const { groups, retry } = useSearchSuggestions(draft.text, recent.searches);
  const combobox = useCombobox();
  const list = useRef<HTMLDivElement>(null);
  const [highlighted, setHighlighted] = useState<string>();
  const announce = useCallback(
    () => setHighlighted(list.current?.querySelector("[data-combobox-selected]")?.id || undefined),
    []
  );
  const { selectFirstOption, resetSelectedOption } = combobox;
  const preselect = useCallback(
    (first: boolean) => {
      if (first) selectFirstOption();
      else resetSelectedOption();
      announce();
    },
    [selectFirstOption, resetSelectedOption, announce]
  );
  const opened = combobox.dropdownOpened && groups.length > 0;
  const suggestions = groups.flatMap(group => group.items);

  const search = (words: string) => {
    const term = words.trim();
    if (term === "") return;
    recent.record(term);
    draft.type(words);
    combobox.closeDropdown();
    if (phone) input.current?.blur();
    void navigate({ to: searchTermPath(term), search: kept, replace: term === draft.term, state: draft.ownTurn() });
  };
  const searchTyped = () => search(input.current?.value ?? draft.text);
  const openOption = (option: SearchOption) => {
    if (option.type === SearchOptionType.EXAMPLE) {
      search(option.value);
      return;
    }
    draft.type("");
    combobox.closeDropdown();
    input.current?.blur();
    void navigate({ to: searchOptionPath(option), state: draft.ownTurn() });
  };
  const pick = (id: string) => {
    const suggestion = suggestions.find(item => item.id === id);
    switch (suggestion?.kind) {
      case "search":
        return searchTyped();
      case "recent":
        return search(suggestion.term);
      case "retry":
        return retry();
      case "option":
        return openOption(suggestion.option);
      case undefined:
        return undefined;
    }
  };
  const clear = () => {
    draft.type("");
    if (draft.term === "") return;
    const target = narrowsSearch(kept) ? { to: "/search", search: kept } : { to: "/" };
    void navigate({ ...target, state: draft.ownTurn() });
  };
  const openPalette = () => {
    input.current?.blur();
    spotlight.open();
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    getHotkeyHandler([
      ["mod+K", openPalette],
      ["mod+P", openPalette],
    ])(event);
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (opened && combobox.getSelectedOptionIndex() !== -1) return;
    event.preventDefault();
    searchTyped();
  };
  const onFocus = () => {
    if (!windowLeft.current) combobox.openDropdown();
    windowLeft.current = false;
  };
  const onBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    windowLeft.current = document.activeElement === event.currentTarget;
    combobox.closeDropdown();
  };

  return (
    <Combobox
      store={combobox}
      onOptionSubmit={pick}
      resetSelectionOnOptionHover
      floatingHeight="viewport"
      width={phone ? "calc(100vw - 16px)" : "target"}
      position={phone ? "bottom" : "bottom-start"}
      middlewares={{ shift: { padding: 8 }, flip: false }}
      radius="lg"
      shadow="md"
    >
      <Combobox.DropdownTarget>
        <div className={classes.field} onKeyDown={announce}>
          <IconSearch size={18} stroke={1.75} className={classes.icon} />
          <Combobox.EventsTarget withExpandedAttribute aria-activedescendant={opened ? highlighted : undefined}>
            <input
              ref={input}
              className={classes.input}
              type="text"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              aria-label={t("spotlight.triggerPlaceholder")}
              placeholder={t(phone ? "search.search" : "spotlight.triggerPlaceholder")}
              value={draft.text}
              onChange={event => {
                draft.type(event.currentTarget.value);
                combobox.openDropdown();
              }}
              onFocus={onFocus}
              onBlur={onBlur}
              onClick={() => combobox.openDropdown()}
              onKeyDown={onKeyDown}
            />
          </Combobox.EventsTarget>
          {draft.text === "" && draft.term === "" ? (
            <Group gap={4} wrap="nowrap" visibleFrom="sm" aria-hidden className={classes.shortcut}>
              <Kbd size="xs">{isMac() ? "⌘" : "Ctrl"}</Kbd>
              <Kbd size="xs">K</Kbd>
            </Group>
          ) : (
            <CloseButton size="sm" radius="xl" aria-label={t("clear")} onMouseDown={keepFocus} onClick={clear} />
          )}
          {rightActions}
        </div>
      </Combobox.DropdownTarget>
      <Combobox.Dropdown hidden={!opened} p={6}>
        <Combobox.Options
          ref={list}
          className={classes.options}
          aria-label={t("search.suggestions")}
          onMouseOver={announce}
        >
          {opened && <SuggestionList groups={groups} text={draft.text} onClearRecent={recent.clear} />}
        </Combobox.Options>
        <Preselect
          opened={opened}
          content={[draft.text, ...suggestions.map(item => item.id)].join("\n")}
          first={draft.text.trim() !== ""}
          select={preselect}
        />
      </Combobox.Dropdown>
    </Combobox>
  );
}
