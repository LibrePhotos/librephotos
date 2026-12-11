import { IconCloud, IconExternalLink, IconLogout, IconUser } from "@tabler/icons-react";
import { Avatar } from "../ui/Display";
import { Menu } from "../ui/Menu";
import { refreshAccount, useAccount } from "./account";
import "./Pages.css";

export function AccountMenu({
  host,
  username,
  current,
  onBackup,
  onManage,
  onLogOut,
}: {
  host: string;
  username: string;
  current: boolean;
  onBackup(): void;
  onManage(): void;
  onLogOut(): void;
}) {
  const account = useAccount();
  const name = account?.name ?? username;
  return (
    <Menu
      label={`Account menu, signed in to ${host} as ${username}`}
      icon={IconUser}
      triggerClassName={`lib-avatar${current ? " current" : ""}`}
      face={<Avatar name={name} src={account?.avatar} size={30} />}
      onOpen={() => void refreshAccount()}
      header={
        <>
          <Avatar name={name} src={account?.avatar} size={36} />
          <div className="account-who" data-testid="account-menu-who">
            <div className="account-host">{name}</div>
            <div className="account-sub">
              Logged in as {account?.username ?? username} on {host}
            </div>
          </div>
        </>
      }
      groups={[
        [
          { icon: IconCloud, label: "Backup", onSelect: onBackup },
          { icon: IconExternalLink, label: "Manage account in the web app", onSelect: onManage, testId: "account-manage" },
        ],
        [{ icon: IconLogout, label: "Log out", onSelect: onLogOut, testId: "account-log-out" }],
      ]}
    />
  );
}
