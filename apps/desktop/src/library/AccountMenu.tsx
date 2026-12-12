import { IconCloud, IconExternalLink, IconLogout, IconUser } from "@tabler/icons-react";
import { useT } from "../i18n";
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
  const t = useT();
  const account = useAccount();
  const name = account?.name ?? username;
  return (
    <Menu
      label={t("account.menu", { host, username })}
      icon={IconUser}
      triggerClassName={`lib-avatar${current ? " current" : ""}`}
      face={<Avatar name={name} src={account?.avatar} size={30} />}
      onOpen={() => void refreshAccount()}
      header={
        <>
          <Avatar name={name} src={account?.avatar} size={36} />
          <div className="account-who" data-testid="account-menu-who">
            <div className="account-host">{name}</div>
            <div className="account-sub">{t("account.loggedInAs", { username: account?.username ?? username, host })}</div>
          </div>
        </>
      }
      groups={[
        [
          { icon: IconCloud, label: t("backup.title"), onSelect: onBackup },
          { icon: IconExternalLink, label: t("account.manage"), onSelect: onManage, testId: "account-manage" },
        ],
        [{ icon: IconLogout, label: t("topmenu.logout"), onSelect: onLogOut, testId: "account-log-out" }],
      ]}
    />
  );
}
