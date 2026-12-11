import { IconCloud, IconCloudUpload, IconStarFilled } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import type { FileEntry } from "../ipc";
import { formatDate } from "../lib/format";
import { errorText } from "../lib/infoCache";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Display";
import { DetailRow } from "../ui/Panel";
import type { ServerDetails } from "../edits/serverDetails";
import { serverUploadFile } from "./api";
import { useServerStatus } from "./hooks";
import { hostOf } from "./ServerPanel";
import { serverPhotoOf } from "./serverApi";
import "./Library.css";

export function RemoteSection({
  file,
  details,
  setDetails,
}: {
  file: FileEntry;
  details: ServerDetails;
  setDetails(d: ServerDetails): void;
}) {
  const t = useT();
  const [status] = useServerStatus();
  const state = details;
  if (!status.connected || state.status === "off") return null;
  const host = hostOf(status.url);
  const upload = () => {
    serverUploadFile(file.path).then(
      remote =>
        setDetails({
          status: "ready",
          remote: { ...remote, state: remote.state === "present" ? "present" : "uploading" },
          photo: null,
          albums: null,
        }),
      (err: unknown) => setDetails({ status: "error", error: errorText(err) }),
    );
  };

  let title;
  const sub: ReactNode[] = [];
  let extra: ReactNode = null;
  if (state.status === "loading") title = <span className="lp-remote-dim">{t("remote.checking", { host })}</span>;
  else if (state.status === "error") {
    title = t("remote.askFailed", { host });
    sub.push(state.error);
  } else {
    const { remote } = state;
    const photo = state.photo ? serverPhotoOf(state.photo) : null;
    switch (remote.state) {
      case "present":
        title = (
          <span data-testid="remote-state">
            {t("remote.on", { host })}
            {photo?.favourite && <IconStarFilled size={14} className="lp-remote-favorite" aria-label={t("photopage.tiles.favorite")} />}
          </span>
        );
        if (photo?.place) sub.push(photo.place);
        if (photo && photo.tags.length > 0) {
          extra = (
            <div className="lp-remote-tags" aria-label={t("remote.things")}>
              {photo.tags.slice(0, 12).map(tag => (
                <Badge key={tag} tone="gray">
                  {tag}
                </Badge>
              ))}
            </div>
          );
        }
        break;
      case "uploading":
      case "checking":
        title = <span data-testid="remote-state">{t("remote.uploadingTo", { host })}</span>;
        break;
      default:
        title = <span data-testid="remote-state">{remote.state === "failed" ? t("upload.unknown_error") : t("remote.notYet", { host })}</span>;
        extra = (
          <div className="lp-remote-actions">
            <Button size="compact" variant="light" leftIcon={IconCloudUpload} onClick={upload}>
              {t("remote.upload")}
            </Button>
          </div>
        );
    }
  }
  return (
    <DetailRow icon={IconCloud} title={title} sub={sub} label={t("productName")}>
      {extra}
    </DetailRow>
  );
}

export function ServerOnlyRow({ favourite, trashedAt }: { favourite: boolean; trashedAt: string | null | undefined }) {
  const t = useT();
  const [status] = useServerStatus();
  const host = hostOf(status.url);
  const sub: ReactNode[] = [t("remote.notHere")];
  if (trashedAt !== undefined) sub.push(trashedAt ? t("remote.trashedOn", { date: formatDate(new Date(trashedAt), {}) }) : t("remote.inTrash"));
  return (
    <DetailRow
      icon={IconCloud}
      title={
        <span data-testid="remote-state">
          {t("remote.on", { host })}
          {favourite && <IconStarFilled size={14} className="lp-remote-favorite" aria-label={t("photopage.tiles.favorite")} />}
        </span>
      }
      sub={sub}
      label={t("productName")}
    />
  );
}
