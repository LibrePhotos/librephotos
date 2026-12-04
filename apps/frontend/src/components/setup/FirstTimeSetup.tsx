import { userKeys, type SetupStep } from "@librephotos/api-client";
import { Button, Group, Stack, Stepper, Switch, Text } from "@mantine/core";
import { schemaResolver, useForm } from "@mantine/form";
import type { UseFormReturnType } from "@mantine/form";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import type { FormEventHandler } from "react";
import { useTranslation } from "react-i18next";
import { useLoginMutation, useSignUpMutation } from "../../api_client/auth";
import { useScanPhotosMutation } from "../../api_client/jobs";
import { useGetSettingsQuery } from "../../api_client/settings";
import { useUpdateSettingsMutation } from "../../api_client/settings/hooks/useUpdateSettingsMutation";
import { useCurrentUserSelfDetailsQuery, useUpdateUserScanDirectoryMutation } from "../../api_client/user/hooks";
import { useServerDraft } from "../../hooks/useServerDraft";
import { makeSignupSchema } from "../../routes/-signup.schema";
import { reportSignupError, reportUserSaveError } from "../../util/apiErrors";
import { plainDataEqual } from "../../util/helpers";
import { AuthCard } from "../auth/AuthCard";
import { SignupFields } from "../auth/SignupFields";
import type { SignupValues } from "../auth/SignupFields";
import { ErrorState } from "../common/ErrorState";
import { useListFailure } from "../common/useListFailure";
import { DirectoryPicker } from "./DirectoryPicker";
import classes from "./FirstTimeSetup.module.css";
import { SetupErrorReportingStep } from "./SetupErrorReportingStep";
import { SetupWorkersStep } from "./SetupWorkersStep";
import { uploadLocation } from "./uploadLocation";
import { STEP_ACCOUNT, STEP_INDEX, useSetupSteps } from "./useSetupSteps";

type FirstTimeSetupProps = {
  resumeAt?: SetupStep;
  onComplete?: () => void;
};

/**
 * The admin account: `new` until the sign-up went through, then `created`. A sign-in that fails
 * after it is tried again on its own: signing up again only said "user exists".
 */
type AccountStage = "new" | "created";

type SetupAccountFormProps = {
  form: UseFormReturnType<SignupValues>;
  onSubmit: FormEventHandler<HTMLFormElement>;
  disabled: boolean;
  stage: AccountStage;
};

/** The first step: the admin account. */
function SetupAccountForm({ form, onSubmit, disabled, stage }: SetupAccountFormProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <form onSubmit={onSubmit}>
      <Stack>
        <SignupFields form={form} />
        {stage === "created" ? (
          <Text size="sm" c="dimmed">
            {t("login.setupsigninagain")}
          </Text>
        ) : null}
        <Button type="submit" fullWidth disabled={disabled}>
          {stage === "created" ? t("login.signin") : t("login.createadmin")}
        </Button>
      </Stack>
    </form>
  );
}

export function FirstTimeSetup({ resumeAt, onComplete }: FirstTimeSetupProps): React.JSX.Element {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { mutate: signup, isPending: isSignupPending } = useSignUpMutation({ reportsErrors: true });
  const { mutate: login, isPending: isLoginPending } = useLoginMutation({ navigateOnSuccess: false });
  const { mutate: updateScanDirectory, isPending: isUpdatePending } = useUpdateUserScanDirectoryMutation({
    reportsErrors: true,
  });
  const { mutateAsync: updateSettings } = useUpdateSettingsMutation();
  const { data: siteSettings } = useGetSettingsQuery();
  // The two switches start from the stored settings; a fetch of them (window focus) leaves a flip alone.
  const toggles = useServerDraft(
    siteSettings && { allow_upload: siteSettings.allow_upload, allow_registration: siteSettings.allow_registration },
    {
      save: async values => {
        if (!values) return true;
        try {
          await updateSettings(values);
          return true;
        } catch {
          return false;
        }
      },
      isEqual: plainDataEqual,
      // A refused save is toasted by the QueryClient; the step stays with the switches as set.
      keepOnFailure: true,
    }
  );
  const scanPhotos = useScanPhotosMutation();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUserSelfDetailsQuery();
  const { data: currentUser } = userQuery;
  const userFailure = useListFailure(userQuery);
  const openApp = () => {
    onComplete?.();
    void navigate({ to: "/" });
  };
  const { activeStep, setActiveStep, goTo, finish, isSaving } = useSetupSteps({ resumeAt, onDone: openApp });
  const [account, setAccount] = useState<AccountStage>("new");
  const [chosenDirectory, setChosenDirectory] = useState<string | null>(null);
  const scanDirectory = chosenDirectory ?? currentUser?.scan_directory ?? "";
  const [isPathValid, setIsPathValid] = useState(true);
  // Null without a scan directory: the backend refuses uploads then.
  const webUploadLocation = uploadLocation(scanDirectory);
  const allowUpload = toggles.value?.allow_upload ?? null;
  const allowRegistration = toggles.value?.allow_registration ?? null;
  const isSavingDirectory = isUpdatePending || scanPhotos.isPending;
  const isSavingSettings = toggles.status === "saving";

  const form = useForm({
    initialValues: {
      username: "",
      password: "",
      first_name: "",
      last_name: "",
      passwordConfirm: "",
      email: "",
    },
    validate: schemaResolver(makeSignupSchema(t), { sync: true }),
  });

  function onSignUp(values: typeof form.values): void {
    const { email, first_name: firstName, last_name: lastName, password } = values;
    const username = values.username.toLowerCase();
    const signIn = () => login({ username, password }, { onSuccess: () => setActiveStep(STEP_INDEX.settings) });
    if (account === "created") {
      signIn();
      return;
    }
    signup(
      { email, first_name: firstName, last_name: lastName, username, password },
      {
        onSuccess: () => {
          setAccount("created");
          void queryClient.invalidateQueries({ queryKey: userKeys.list() });
          signIn();
        },
        // A rejected sign-up (username taken, password refused) used to do
        // nothing at all: the button re-enabled and the form said nothing.
        onError: reportSignupError,
      }
    );
  }

  const canSaveDirectory = useMemo(() => {
    if (!scanDirectory) {
      return true;
    }
    return isPathValid;
  }, [scanDirectory, isPathValid]);

  // Unchanged switches send nothing; a refused save stays on the step so it can be retried
  // instead of skipping it without a word (#2224).
  const handleSiteSettingsNext = () =>
    void toggles.commit().then(saved => {
      if (saved) goTo("errors");
    });

  const flip = (field: "allow_upload" | "allow_registration", checked: boolean) =>
    toggles.update(values => values && { ...values, [field]: checked });

  const handleLibraryNext = () => {
    if (!scanDirectory) {
      finish();
      return;
    }
    if (!canSaveDirectory || !currentUser) {
      return;
    }
    updateScanDirectory(
      { id: currentUser.id, scan_directory: scanDirectory },
      { onSuccess: () => goTo("workers"), onError: reportUserSaveError }
    );
  };

  // Each step's label under its dot and the line under the heading.
  const steps = [
    { label: t("login.setupstepaccount"), description: t("login.setupadmin") },
    { label: t("login.setupstepsettings"), description: t("login.setupsitesettings") },
    { label: t("errorreports.setup_step"), description: t("errorreports.setup_description") },
    { label: t("login.setupsteplibrary"), description: t("login.setupdatadirectory") },
    { label: t("login.setupstepworkers"), description: t("login.setupworkers") },
  ];

  const handleWorkersDone = () => {
    if (scanDirectory) {
      scanPhotos.mutate(undefined, { onSettled: finish });
      return;
    }
    finish();
  };

  return (
    <AuthCard
      title={t("login.setuptitle")}
      description={steps[activeStep]?.description}
      top={
        <Stepper
          active={activeStep}
          onStepClick={setActiveStep}
          allowNextStepsSelect={false}
          size="xs"
          classNames={{
            step: classes.step,
            stepBody: classes.stepBody,
            stepLabel: classes.stepLabel,
            separator: classes.separator,
          }}
        >
          {steps.map(({ label }, index) => (
            <Stepper.Step key={label} label={label} allowStepSelect={index === STEP_ACCOUNT ? false : undefined} />
          ))}
        </Stepper>
      }
    >
      {activeStep === STEP_ACCOUNT && (
        <SetupAccountForm
          form={form}
          onSubmit={form.onSubmit(onSignUp)}
          disabled={isSignupPending || isLoginPending}
          stage={account}
        />
      )}
      {activeStep === STEP_INDEX.settings && (
        <Stack gap="md">
          <Switch
            label={t("sitesettings.headerupload")}
            checked={!!allowUpload}
            onChange={event => flip("allow_upload", event.currentTarget.checked)}
          />
          <Switch
            label={t("sitesettings.header")}
            checked={!!allowRegistration}
            onChange={event => flip("allow_registration", event.currentTarget.checked)}
          />
          <Group grow>
            <Button
              onClick={handleSiteSettingsNext}
              disabled={isSavingSettings || isSaving || allowUpload === null || allowRegistration === null}
            >
              {t("continue")}
            </Button>
          </Group>
        </Stack>
      )}
      {activeStep === STEP_INDEX.errors && <SetupErrorReportingStep onDone={() => goTo("library")} />}
      {activeStep === STEP_INDEX.workers && userFailure && <ErrorState failure={userFailure} compact />}
      {activeStep === STEP_INDEX.workers && !userFailure && (
        <SetupWorkersStep onDone={handleWorkersDone} busy={!currentUser || scanPhotos.isPending || isSaving} />
      )}
      {activeStep === STEP_INDEX.library && (
        <Stack gap="md">
          <DirectoryPicker
            value={scanDirectory}
            onChange={setChosenDirectory}
            onValidityChange={setIsPathValid}
            placeholder="/data"
            label={t("modalscandirectoryedit.currentdirectory")}
            // Explanatory text, not a heading; matches the user dialog's picker.
            description={
              <Text size="sm" c="dimmed" mt="xs">
                {t("modalscandirectoryedit.explanation3")}
              </Text>
            }
            missingPathError={t("modalscandirectoryedit.pathdoesnotexist")}
            // Only where uploads are on and the path exists: the hint is about a
            // folder the server will really write to. Under the input it describes,
            // as in the user dialog, not below the folder tree.
            hint={
              allowUpload && isPathValid && webUploadLocation ? (
                <Text size="sm" c="dimmed" mt={4} style={{ overflowWrap: "anywhere" }}>
                  {t("modalscandirectoryedit.uploadlocation", { path: webUploadLocation })}
                </Text>
              ) : undefined
            }
          />
          {scanDirectory ? null : (
            <Text size="sm" c="dimmed">
              {t("login.setupfolderlater")}
            </Text>
          )}
          <Button
            fullWidth
            variant={scanDirectory ? "filled" : "light"}
            onClick={handleLibraryNext}
            disabled={isSaving || isSavingDirectory || !canSaveDirectory || !currentUser}
          >
            {scanDirectory ? t("save") : t("login.setupwithoutfolder")}
          </Button>
        </Stack>
      )}
    </AuthCard>
  );
}
