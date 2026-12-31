import i18n from "../../i18n";
import { toast } from "./toast";

function namesShared(name: string) {
  toast.success(i18n.t("nameSharing.toastShared", { name }));
}

function namesShareStopped(name: string) {
  toast.success(i18n.t("nameSharing.toastStopped", { name }));
}

function namesFromStopped(name: string) {
  toast.success(i18n.t("nameSharing.toastFromStopped", { name }));
}

export const nameShares = {
  namesShared,
  namesShareStopped,
  namesFromStopped,
};
