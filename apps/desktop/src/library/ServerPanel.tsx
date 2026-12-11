import {
  IconAlertTriangle,
  IconExternalLink,
  IconLogout,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { openServerPage } from "../ipc";
import { formatBytes } from "../lib/format";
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
import { useLogOut } from "./LogOut";
import "./Pages.css";

export function hostOf(url: string | null): string {
  if (!url) return "your server";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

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
        <span>LibrePhotos</span>
      </div>
      <form className="auth-card lib-connect" onSubmit={submit} aria-label="Connect to LibrePhotos">
        <div className="auth-head">
          <h2 className="auth-title">Connect to your server</h2>
          <p className="auth-description">Back up this library and search it by people, things and captions.</p>
        </div>
        {problem && (
          <Alert tone="red" icon={IconAlertTriangle} title="Couldn't connect">
            {problem}
          </Alert>
        )}
        <TextInput
          label="Server address"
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
          label="Username"
          value={username}
          onChange={e => setUsername(e.target.value)}
          autoComplete="username"
          required
          name="username"
          spellCheck={false}
        />
        <PasswordInput
          label="Password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          name="password"
        />
        <Button type="submit" variant="filled" size="lg" fullWidth loading={busy} disabled={waitingFor !== null}>
          Sign in
        </Button>
        {sso && (
          <>
            <div className="auth-divider" role="separator">
              <span>or</span>
            </div>
            <div className="stack-xs" data-testid="sso-buttons">
              {waitingFor !== null ? (
                <>
                  <p className="auth-description" role="status">
                    Finish signing in with {waitingFor} in your browser.
                  </p>
                  <Button variant="neutral" fullWidth onClick={cancelSso}>
                    Cancel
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
      <p className="auth-tagline">Your password is sent to your server only.</p>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value.toLocaleString()}</div>
      {detail && <div className="stat-detail">{detail}</div>}
    </div>
  );
}

function Backup({ status }: { status: ServerStatus }) {
  const c = status.counts;
  const host = hostOf(status.url);
  const pct = c.total > 0 ? (c.present / c.total) * 100 : 0;
  const onlyHere = c.absent + c.uploading + c.failed;
  return (
    <Card
      title="Backup"
      description={`Uploads the pictures and videos of your library folders that ${host} doesn't have yet. Nothing on this computer is changed.`}
      testId="backup-card"
    >
      <div className="stack">
        <Switch
          checked={status.backup}
          onChange={on => void serverSetBackup(on)}
          label={`Back up this library to ${host}`}
          description={status.paused ? "Paused: checks go on, uploads wait." : undefined}
          testId="backup-switch"
        />
        {c.total > 0 && (
          <>
            <div className="stats">
              <Stat label={`On ${host}`} value={c.present} />
              <Stat label="Only on this computer" value={onlyHere} detail={onlyHere > 0 ? formatBytes(c.pendingBytes) : undefined} />
              <Stat label="Checking" value={c.unknown} />
            </div>
            <div className="backup-meter">
              <Progress value={pct} size={6} label={`Files on ${host}`} gray={status.paused} />
              <div className="backup-meter-text" data-testid="backup-counts">
                {c.present.toLocaleString()} of {c.total.toLocaleString()} on {host}
                {c.unknown > 0 && <span> · checking {c.unknown.toLocaleString()}</span>}
                {!status.backup && onlyHere > 0 && <span> · turn on backup to upload the rest</span>}
              </div>
            </div>
          </>
        )}
        {c.refused > 0 && (
          <Alert tone="red" icon={IconAlertTriangle}>
            {host} refused {c.refused.toLocaleString()} {c.refused === 1 ? "file" : "files"} as too large (HTTP 413). Raise
            the limit of its reverse proxy (client_max_body_size in nginx), for example to 2m, then retry the failed files.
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
                {status.paused ? "Resume uploads" : "Pause uploads"}
              </Button>
            )}
            {c.failed > 0 && (
              <Button size="xs" leftIcon={IconRefresh} onClick={() => void serverRetryFailed()}>
                Retry {c.failed.toLocaleString()} failed
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function AccountCard({ status, onChanged }: { status: ServerStatus; onChanged(): void }) {
  const host = hostOf(status.url);
  const account = useAccount();
  const logOut = useLogOut(status, onChanged);
  const [problem, setProblem] = useState<string | null>(null);
  const name = account?.name ?? status.username ?? "?";
  return (
    <Card title="Account">
      <div className="stack">
        <div className="account-row">
          <Avatar name={name} src={account?.avatar} size={40} />
          <div className="account-who" data-testid="account-who">
            <div className="account-host">{name}</div>
            <div className="account-sub">
              Logged in as {account?.username ?? status.username} on {host}
            </div>
          </div>
          <Button leftIcon={IconLogout} onClick={logOut.request} data-testid="account-card-log-out">
            Log out
          </Button>
        </div>
        <div className="row-actions">
          <Button
            size="xs"
            leftIcon={IconExternalLink}
            onClick={() => {
              setProblem(null);
              openServerPage("/profile").catch((err: unknown) => setProblem(`Couldn't open the web app: ${errorText(err)}`));
            }}
          >
            Manage account in the web app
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
  if (!status.connected) return <ConnectForm status={status} onDone={onChanged} />;
  const host = hostOf(status.url);
  return (
    <div className="page-scroll">
      <PageHeader narrow title="LibrePhotos" subtitle={`Connected to ${host}`} />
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
