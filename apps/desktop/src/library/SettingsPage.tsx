import { IconRefresh, IconTrash } from "@tabler/icons-react";
import { discardStuckEdits, retryRejectedEdits, useEditSyncCounts, useStuckEdits } from "../edits/serverSync";
import { TARGET_LABEL, useAppSettings, type MetadataTarget } from "../edits/settings";
import { errorText } from "../lib/infoCache";
import { LANGUAGE_CHOICES, SLIDESHOW_SECONDS, setPreferences, usePreferences, type ColorScheme, type LanguageChoice } from "../db/preferences";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { Card } from "../ui/Display";
import { PageHeader } from "../ui/PageHeader";
import { Select } from "../ui/Inputs";
import { SegmentedControl, Switch } from "../ui/Toggles";
import { PackCard } from "../smart/PackCard";
import { AboutCard } from "./AboutCard";
import "../chrome/edit/Edit.css";

const TARGET_HELP = {
  sidecar: "settingsPage.targetHelp.sidecar",
  file: "settingsPage.targetHelp.file",
  app: "settingsPage.targetHelp.app",
} as const satisfies Record<MetadataTarget, string>;

const TARGETS: MetadataTarget[] = ["sidecar", "file", "app"];

const SCHEMES = [
  { value: "light", label: "settings.colorscheme.light" },
  { value: "dark", label: "settings.colorscheme.dark" },
  { value: "auto", label: "usersettings.look.schemeauto" },
] as const satisfies readonly { value: ColorScheme; label: string }[];

const LANGUAGE_LABEL = {
  system: "usersettings.look.schemeauto",
  en: "languages.en",
  de: "languages.de",
  fr: "languages.fr",
} as const satisfies Record<LanguageChoice, string>;

const isLanguageChoice = (value: string): value is LanguageChoice => (LANGUAGE_CHOICES as readonly string[]).includes(value);

function LookCard() {
  const t = useT();
  const { colorScheme, slideshowSeconds, language } = usePreferences();
  return (
    <Card title={t("settingsPage.look")}>
      <div className="stack">
        <div className="field">
          <div className="field-label">
            {t("usersettings.look.scheme")}
          </div>
          <div className="field-description">{t("settingsPage.schemeHint")}</div>
          <SegmentedControl
            label={t("usersettings.look.scheme")}
            value={colorScheme}
            onChange={value => setPreferences({ colorScheme: value })}
            data={SCHEMES.map(s => ({ value: s.value, label: t(s.label) }))}
          />
        </div>
        <Select
          label={t("settings.language")}
          value={language}
          onChange={value => {
            if (isLanguageChoice(value)) setPreferences({ language: value });
          }}
          options={LANGUAGE_CHOICES.map(choice => ({ value: choice, label: t(LANGUAGE_LABEL[choice]) }))}
          data-testid="language"
        />
        <Select
          label={t("usersettings.look.slideshow")}
          value={String(slideshowSeconds)}
          onChange={value => setPreferences({ slideshowSeconds: Number(value) })}
          options={SLIDESHOW_SECONDS.map(s => ({ value: String(s), label: t("settings.slideshowseconds", { count: s }) }))}
          data-testid="slideshow-seconds"
        />
      </div>
    </Card>
  );
}

export function SettingsPage({ notify }: { notify(text: string, tone?: "error"): void }) {
  const t = useT();
  const { showMemories } = usePreferences();
  const [settings, save] = useAppSettings();
  const counts = useEditSyncCounts();
  const { refused, gaveUp, parked } = useStuckEdits();
  const waiting = counts.pending + counts.inflight + counts.failed - gaveUp;
  const stuck = refused + gaveUp + parked;
  const set = (patch: Parameters<typeof save>[0]) =>
    save(patch).catch((err: unknown) => notify(t("settingsPage.saveFailed", { error: errorText(err) }), "error"));
  return (
    <div className="page-scroll">
      <PageHeader narrow title={t("settings.header")} testId="settings-title" />
      <div className="page-body narrow stack-lg">
        <LookCard />
        <Card
          title={t("settingsPage.target")}
          description={t("settingsPage.targetDescription")}
        >
          <div className="target-list" role="radiogroup" aria-label={t("settingsPage.target")}>
            {TARGETS.map(target => (
              <label key={target} className={`target-option${settings.metadataTarget === target ? " checked" : ""}`}>
                <input
                  type="radio"
                  name="metadata-target"
                  value={target}
                  checked={settings.metadataTarget === target}
                  onChange={() => void set({ metadataTarget: target })}
                  data-testid={`target-${target}`}
                />
                <span className="target-text">
                  <span className="target-label">{t(TARGET_LABEL[target])}</span>
                  <span className="target-help">{t(TARGET_HELP[target])}</span>
                </span>
              </label>
            ))}
          </div>
        </Card>
        <Card title={t("settings.photos")}>
          <Switch
            checked={showMemories}
            onChange={on => setPreferences({ showMemories: on })}
            label={t("settingsPage.showMemories")}
            description={t("settingsPage.showMemoriesHint")}
            testId="show-memories"
          />
        </Card>
        <Card title={t("settingsPage.maps")} description={t("settingsPage.mapsDescription")}>
          <Switch
            checked={settings.onlineMaps}
            onChange={on => void set({ onlineMaps: on })}
            label={t("settingsPage.onlineMaps")}
            description={t("settingsPage.onlineMapsHint")}
            testId="online-maps"
          />
        </Card>
        <PackCard name="smart" notify={notify} />
        <PackCard name="text" notify={notify} />
        <Card
          title={t("settingsPage.outbox")}
          description={t("settingsPage.outboxDescription")}
          actions={
            stuck > 0 ? (
              <>
                {refused + gaveUp > 0 && (
                  <Button
                    variant="light"
                    size="compact"
                    leftIcon={IconRefresh}
                    onClick={() =>
                      void retryRejectedEdits().then(
                        n => notify(t("settingsPage.retrying", { count: n })),
                        (err: unknown) => notify(errorText(err), "error"),
                      )
                    }
                  >
                    {t("lightbox.original.retry")}
                  </Button>
                )}
                <Button
                  variant="light"
                  size="compact"
                  leftIcon={IconTrash}
                  data-testid="discard-stuck-edits"
                  onClick={() =>
                    void discardStuckEdits().then(
                      n => notify(t("settingsPage.discarded", { count: n })),
                      (err: unknown) => notify(errorText(err), "error"),
                    )
                  }
                >
                  {t("lightbox.unsaved.discard")}
                </Button>
              </>
            ) : undefined
          }
        >
          <p className="section-text" data-testid="edit-outbox">
            {waiting === 0 && stuck === 0
              ? t("settingsPage.allSent")
              : [
                  waiting > 0 && t("settingsPage.waiting", { count: waiting }),
                  refused > 0 && t("settingsPage.refused", { count: refused }),
                  gaveUp > 0 && t("settingsPage.gaveUp", { count: gaveUp }),
                  parked > 0 && t("settingsPage.parked", { count: parked }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </Card>
        <AboutCard />
      </div>
    </div>
  );
}
