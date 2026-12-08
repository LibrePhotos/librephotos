import { arrayMove } from "@dnd-kit/sortable";
import { DateTimeRule } from "@librephotos/api-client";
import { Button, Group, ScrollArea, Table, Text, Title } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconArrowBackUp as ArrowBackUp, IconCodePlus as CodePlus, IconPlus as Plus } from "@tabler/icons-react";
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDateRuleOptionsQuery } from "../../api_client/settings/hooks/useDateRuleOptionsQuery";
import { useFetchPredefinedRulesQuery } from "../../api_client/settings/hooks/useFetchPredefinedRulesQuery";
import { ModalConfigDatetime } from "../modals/ModalConfigDatetime";
import {
  emptyFormValues,
  isCustomRule,
  isEditableKind,
  nextCustomId,
  ruleToFormValues,
  suggestedName,
} from "./dateRuleForm";
import { DateRuleFormModal, type DateRuleDraft } from "./DateRuleFormModal";
import { DateRuleRowActions } from "./DateRuleRowActions";
import { describeRuleType, getRuleExtraInfo } from "./dateTimeSettings";
import classes from "./RuleTable.module.css";
import { readSavedList, savedIds, withRuleOrder } from "./savedRuleList";
import { SectionLink } from "./SettingsSection";
import { SortableTbody, SortableTr } from "./SortableTableRows";
import { UnreadableSavedEntries } from "./UnreadableSavedEntries";

type ConfigDateTimeProps = Readonly<{
  value: string;
  onChange: (rules: string) => void;
  /** Shown above the rule list: the offer to apply saved rules to existing photos. */
  notice?: React.ReactNode;
}>;

// Where custom rule ids start until the server says (GET /api/datetime-rules/options/).
const FIRST_CUSTOM_ID = 1000;

function isDateTimeRule(entry: unknown): entry is DateTimeRule {
  return DateTimeRule.safeParse(entry).success;
}

export function ConfigDateTime({ value, onChange, notice }: ConfigDateTimeProps) {
  const { t } = useTranslation();
  const { data: allRules } = useFetchPredefinedRulesQuery();
  // Every saved entry: the list shows and edits the rules, and saves the other entries as they are.
  const [entries, setEntries] = useState<unknown[]>([]);
  const userRules = useMemo(() => entries.filter(isDateTimeRule), [entries]);
  const [availableRules, setAvailableRules] = useState<DateTimeRule[]>([]);
  const [resetButtonDisabled, setResetButtonDisabled] = useState(true);
  const [opened, { open, close }] = useDisclosure(false);
  // The custom rule form (#2272): what it opens with.
  const { data: ruleOptions } = useDateRuleOptionsQuery();
  const firstCustomId = ruleOptions?.first_custom_id ?? FIRST_CUSTOM_ID;
  const [draft, setDraft] = useState<DateRuleDraft | null>(null);
  const [formOpened, ruleForm] = useDisclosure(false);

  useEffect(() => {
    if (value) {
      setEntries(readSavedList(value));
    }
  }, [value]);

  useEffect(() => {
    if (!allRules) {
      return;
    }

    // Also with no rules left: otherwise the list kept excluding the rule deleted last, and
    // after a reload with no rules the Add Rule dialog was empty. "Timestamp set by user" is not
    // offered: a date set by hand wins over every rule now (#2254), so the rule matches nothing.
    const takenIds = savedIds(entries);
    setAvailableRules(allRules.filter(rule => !takenIds.includes(rule.id) && rule.rule_type !== "user_defined"));

    // A saved entry that is not a rule also makes the list differ from the defaults.
    const defaultRules = allRules.filter(rule => rule.is_default);
    setResetButtonDisabled(
      entries.length === userRules.length &&
        JSON.stringify(userRules.map(r => r.id)) === JSON.stringify(defaultRules.map(r => r.id))
    );
  }, [allRules, entries, userRules]);

  function save(updatedEntries: unknown[]) {
    setEntries(updatedEntries);
    onChange(JSON.stringify(updatedEntries));
  }

  function addRules(newRules: DateTimeRule[]) {
    save([...entries, ...newRules]);
  }

  function openForm(next: DateRuleDraft) {
    setDraft(next);
    ruleForm.open();
  }

  function newRule() {
    const values = emptyFormValues();
    openForm({
      values: { ...values, name: suggestedName(values, t) },
      id: nextCustomId(savedIds(entries), firstCustomId),
      editing: false,
    });
  }

  function duplicateRule(rule: DateTimeRule) {
    const values = { ...ruleToFormValues(rule), name: t("daterules.copy_name", { name: rule.name }) };
    openForm({ values, id: nextCustomId(savedIds(entries), firstCustomId), editing: false });
  }

  // An edited rule keeps its place in the list; a new one goes to the end, like an added one.
  function saveCustomRule(rule: DateTimeRule) {
    const index = entries.findIndex(entry => isDateTimeRule(entry) && entry.id === rule.id);
    save(index < 0 ? [...entries, rule] : entries.map((entry, i) => (i === index ? rule : entry)));
  }

  function deleteRule(rule: DateTimeRule) {
    save(entries.filter(entry => !(isDateTimeRule(entry) && entry.id === rule.id)));
  }

  // A saved entry the list cannot read as a rule has no id to go by: it goes by its place.
  function deleteEntry(index: number) {
    save(entries.filter((_, i) => i !== index));
  }

  // Rules apply in order, so save the order the list shows after a drop: the dragged rule at
  // its new place and the ones in between shifted by one. An entry the list does not show keeps
  // its place.
  function moveRule(from: number, to: number) {
    save(withRuleOrder(entries, isDateTimeRule, arrayMove(userRules, from, to)));
  }

  // The defaults replace the whole saved list, as they always did.
  function resetToDefaultRules() {
    if (!allRules) {
      return;
    }

    save(allRules.filter(rule => rule.is_default));
  }

  const items = userRules.map(rule => (
    <SortableTr key={rule.id} id={rule.id.toString()}>
      <Table.Td className={classes.ruleCell}>
        <strong>{rule.name}</strong>
        <Text size="sm" c="dimmed">
          {t("rules.rule_type", { rule: describeRuleType(rule.rule_type, t) })}
        </Text>
        <Text component="div" size="xs" c="dimmed">
          {getRuleExtraInfo(rule, t)}
        </Text>
      </Table.Td>
      <Table.Td width={80}>
        <DateRuleRowActions
          rule={rule}
          custom={isCustomRule(rule, firstCustomId)}
          editable={isEditableKind(rule)}
          onEdit={() => openForm({ values: ruleToFormValues(rule), id: rule.id, editing: true })}
          onDuplicate={() => duplicateRule(rule)}
          onDelete={() => deleteRule(rule)}
        />
      </Table.Td>
    </SortableTr>
  ));

  return (
    <>
      <Title order={5} mb="xs">
        {t("usersettings.photos.dates")}
        <SectionLink />
      </Title>

      <Text size="sm" c="dimmed" mb="xs">
        {t("settings.configdatetime_order_hint")}
      </Text>

      <Text size="sm" c="dimmed" mb="xs">
        {t("settings.configdatetime_manual_hint")}
      </Text>

      <Text size="sm" c="dimmed" mb="md">
        {t("daterules.test_hint")}
      </Text>

      <Group mb="md">
        <Button leftSection={<CodePlus />} onClick={open}>
          {t("settings.add_rule")}
        </Button>

        <Button variant="default" leftSection={<Plus />} onClick={newRule}>
          {t("daterules.new_rule")}
        </Button>

        <Button
          variant="default"
          disabled={resetButtonDisabled}
          leftSection={<ArrowBackUp />}
          onClick={() => resetToDefaultRules()}
        >
          {t("settings.reset_to_defaults")}
        </Button>
      </Group>

      {notice}

      <ScrollArea>
        <Table highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("settings.burst.rule")}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <SortableTbody ids={userRules.map(rule => rule.id.toString())} onMove={moveRule}>
            {items}
          </SortableTbody>
        </Table>
      </ScrollArea>

      <UnreadableSavedEntries entries={entries} isRule={isDateTimeRule} onDelete={deleteEntry} />

      <ModalConfigDatetime
        availableRules={availableRules}
        opened={opened}
        onClose={close}
        onAddRules={rules => addRules(rules)}
      />

      <DateRuleFormModal opened={formOpened} onClose={ruleForm.close} draft={draft} onSave={saveCustomRule} />
    </>
  );
}
