import {
  IconAlertTriangle,
  IconExternalLink,
  IconLogout,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { t, useT } from "../i18n";
import { openServerPage } from "../ipc";
import { formatBytes, formatNumber } from "../lib/format";
import { SsoCancelled } from "../server/sso";
import { cancelSso, signInWithSso, ssoProviders } from "../server/session";
import { errorText } from "../lib/infoCache";
import { Button } from "../ui/Button";
import { Alert, Avatar, Card, Progress } from "../ui/Display";
import { PasswordInput, TextInput } from "../ui/Inputs";
import { Logo } from "../ui/Logo";
import { PageHeader } from "../ui/PageHeader";
import { Switch } from "../ui/Toggles";
import { ssoButtonLabel, useAccount, type SsoChoice } from "./account";
import { serverConnect, serverRetryFailed, serverSetBackup, serverSetPaused, type ServerStatus } from "./api";
import { onlyHere } from "./backupCounts";
import { hostOf } from "./host";
import { useLogOut } from "./LogOut";
import "./Pages.css";

function useSsoChoice(url: string, initial: string): { choice: SsoChoice | null; lookUp(typed: string): void } {
  const [choice, setChoice] = useState<SsoChoice | null>(null);
  const asked = useRef(0);
  const lookUp = useCallback((typed: string) => {
    const address = typed.trim();
    if (address === "") return;
    const ask = ++asked.current;
    ssoProviders(address).then(
      found => {
        if (ask === asked.current) setChoice({ url: address, label: found.label, providers: found.providers });
      },
      () => {
        if (ask === asked.current) setChoice(null);
      },
    );
  }, []);
  useEffect(() => {
    lookUp(initial);
  }, [lookUp, initial]);
  const shown = choice !== null && choice.url === url.trim() && choice.providers.length > 0 ? choice : null;
  return { choice: shown, lookUp };
}

function ConnectForm({ status, onDone }: { status: ServerStatus; onDone(): void }) {
  useT();
  const [url, setUrl] = useState(status.url ?? "");
  const [username, setUsername] = useState(status.username ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { choice: sso, lookUp } = useSsoChoice(url, status.url ?? "");
  const startSso = (choice: SsoChoice, provider: { id: string; name: string }) => {
    setError(null);
    setWaitingFor(ssoButtonLabel(choice, provider));
    signInWithSso(choice.url, provider.id).then(
      () => {
        setWaitingFor(null);
        onDone();
      },
      (err: unknown) => {
        setWaitingFor(null);
        if (!(err instanceof SsoCancelled)) setError(errorText(err));
      },
    );
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    serverConnect(url, username, password).then(
      () => {
        setPassword("");
        setBusy(false);
        onDone();
      },
      (err: unknown) => {
        setBusy(false);
        setError(errorText(err));
      },
    );
  };
  const problem = error ?? status.error;
  return (
    <div className="auth-page">
      <div className="auth-brand">
        <Logo size={36} className="auth-logo" />
        <span>{t("productName")}</span>
      </div>
      <form className="auth-card lib-connect" onSubmit={submit} aria-label={t("server.connectLabel")}>
        <div className="auth-head">
          <h2 className="auth-title">{t("server.connectTitle")}</h2>
          <p className="auth-description">{t("server.connectDescription")}</p>
        </div>
        {problem && (
          <Alert tone="red" icon={IconAlertTriangle} title={t("server.connectFailed")}>
            {problem}
          </Alert>
        )}
        <TextInput
          label={t("settings.serveradress")}
          value={url}
          onChange={e => setUrl(e.target.value)}
          onBlur={() => lookUp(url)}
          disabled={waitingFor !== null}
          placeholder="photos.example.com"
          autoComplete="url"
          required
          name="url"
          spellCheck={false}
        />
        <TextInput
          label={t("login.usernameplaceholder")}
          value={username}
          onChange={e => setUsername(e.target.value)}
          autoComplete="username"
          required
          name="username"
          spellCheck={false}
        />
        <PasswordInput
          label={t("login.password")}
          value={password}
          onChange={e => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          name="password"
        />
        <Button type="submit" variant="filled" size="lg" fullWidth loading={busy} disabled={waitingFor !== null}>
          {t("login.signin")}
        </Button>
        {sso && (
          <>
            <div className="auth-divider" role="separator">
              <span>{t("login.sso.divider")}</span>
            </div>
            <div className="stack-xs" data-testid="sso-buttons">
              {waitingFor !== null ? (
                <>
                  <p className="auth-description" role="status">
                    {t("server.finishSso", { provider: waitingFor })}
                  </p>
                  <Button variant="neutral" fullWidth onClick={cancelSso}>
                    {t("cancel")}
                  </Button>
                </>
              ) : (
                sso.providers.map(provider => (
                  <Button key={provider.id} variant="light" fullWidth disabled={busy} onClick={() => startSso(sso, provider)}>
                    {ssoButtonLabel(sso, provider)}
                  </Button>
                ))
              )}
            </div>
          </>
        )}
      </form>
      <p className="auth-tagline">{t("server.passwordNote")}</p>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{formatNumber(value)}</div>
      {detail && <div className="stat-detail">{detail}</div>}
    </div>
  );
}

function Backup({ status }: { status: ServerStatus }) {
  useT();
  const c = status.counts;
  const host = hostOf(status.url);
  const pct = c.total > 0 ? (c.present / c.total) * 100 : 0;
  const here = onlyHere(c);
  return (
    <Card
      title={t("backup.title")}
      description={t("server.backupDescription", { host })}
      testId="backup-card"
    >
      <div className="stack">
        <Switch
          checked={status.backup}
          onChange={on => void serverSetBackup(on)}
          label={t("server.backupSwitch", { host })}
          description={status.paused ? t("server.pausedNote") : undefined}
          testId="backup-switch"
        />
        {c.total > 0 && (
          <>
            <div className="stats">
              <Stat label={t("remote.on", { host })} value={c.present} />
              <Stat label={t("grid.onlyHere")} value={here} detail={here > 0 ? formatBytes(c.pendingBytes) : undefined} />
              <Stat label={t("server.checking")} value={c.unknown} />
              {c.unchecked > 0 && <Stat label={t("server.unchecked")} value={c.unchecked} detail={status.backup ? undefined : t("server.uncheckedDetail")} />}
            </div>
            <div className="backup-meter">
              <Progress value={pct} size={6} label={t("server.filesOn", { host })} gray={status.paused} />
              <div className="backup-meter-text" data-testid="backup-counts">
                {t("server.presentOf", { present: c.present, count: c.total, host })}
                {c.unknown > 0 && <span> · {t("server.checkingCount", { count: c.unknown })}</span>}
                {!status.backup && here > 0 && <span> · {t("server.turnOnBackup")}</span>}
              </div>
            </div>
          </>
        )}
        {c.refused > 0 && (
          <Alert tone="red" icon={IconAlertTriangle}>
            {t("server.refused", { host, count: c.refused })}
          </Alert>
        )}
        {(status.backup || c.wanted > 0 || c.failed > 0) && (
          <div className="row-actions">
            {(status.backup || c.wanted > 0) && (
              <Button
                size="xs"
                leftIcon={status.paused ? IconPlayerPlay : IconPlayerPause}
                onClick={() => void serverSetPaused(!status.paused)}
              >
                {status.paused ? t("server.resumeUploads") : t("server.pauseUploads")}
              </Button>
            )}
            {c.failed > 0 && (
              <Button size="xs" leftIcon={IconRefresh} onClick={() => void serverRetryFailed()}>
                {t("server.retryFailed", { count: c.failed })}
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ status, onChanged }: { status: ServerStatus; onChanged(): void }) {
  useT();
  const host = hostOf(status.url);
  const account = useAccount();
  const logOut = useLogOut(status, onChanged);
  const [problem, setProblem] = useState<string | null>(null);
  const name = account?.name ?? status.username ?? "?";
  return (
    <Card title={t("settings.account")}>
      <div className="stack">
        <div className="account-row">
          <Avatar name={name} src={account?.avatar} size={40} />
          <div className="account-who" data-testid="account-who">
            <div className="account-host">{name}</div>
            <div className="account-sub">{t("account.loggedInAs", { username: account?.username ?? status.username, host })}</div>
          </div>
          <Button leftIcon={IconLogout} onClick={logOut.request} data-testid="account-card-log-out">
            {t("topmenu.logout")}
          </Button>
        </div>
        <div className="row-actions">
          <Button
            size="xs"
            leftIcon={IconExternalLink}
            onClick={() => {
              setProblem(null);
              openServerPage("/profile").catch((err: unknown) => setProblem(t("server.openWebFailed", { error: errorText(err) })));
            }}
          >
            {t("account.manage")}
          </Button>
        </div>
        {problem && (
          <Alert tone="red" icon={IconAlertTriangle}>
            {problem}
          </Alert>
        )}
      </div>
      {logOut.dialog}
    </Card>
  );
}

export function ServerPanel({ status, onChanged }: { status: ServerStatus; onChanged(): void }) {
  useT();
  if (!status.connected) return <ConnectForm status={status} onDone={onChanged} />;
  const host = hostOf(status.url);
  return (
    <div className="page-scroll">
      <PageHeader narrow title={t("productName")} subtitle={t("server.connectedTo", { host })} />
      <div className="page-body narrow stack-lg">
        {status.error && (
          <Alert tone="red" icon={IconAlertTriangle}>
            {status.error}
          </Alert>
        )}
        <AccountCard status={status} onChanged={onChanged} />
        <Backup status={status} />
      </div>
    </div>
  );
}
