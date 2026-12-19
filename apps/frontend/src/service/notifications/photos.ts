import type { SetPhotosLocationResponse, SetPhotosRightsResponse } from "@librephotos/api-client";
import type { ParseKeys } from "i18next";
import i18n from "../../i18n";
import { toast } from "./toast";
import { SHOW_IN_FOLDER } from "./toastIds";

/** Puts back what a toast reports; it gives the toast an Undo button (#127). */
type Undo = () => Promise<unknown>;

// A routine change is one short sentence with no title, as in Google Photos ("Added 2 photos to
// favorites"). The strings are plurals on `count`; `numberOfPhotos` is passed too for the
// translations that still read "{{numberOfPhotos}} photo(s)".

function togglePhotoDelete(isDeleted: boolean, count: number) {
  toast.success(i18n.t(isDeleted ? "toasts.deletephoto" : "toasts.recoverphoto", { count, numberOfPhotos: count }));
}

function removePhotos(count: number) {
  toast.success(i18n.t("toasts.finaldeletephoto", { count, numberOfPhotos: count }));
}

/** Empty trash queued its job (#2203); the photos go in the background. */
function emptyTrashStarted(count: number) {
  toast.success(i18n.t("toasts.emptytrashstarted", { count }), { title: i18n.t("toasts.emptytrashstartedtitle") });
}

/** The Empty trash job deleted every photo it found. */
function trashEmptied(count: number) {
  toast.success(i18n.t("toasts.trashemptied", { count }), { title: i18n.t("toasts.trashemptiedtitle") });
}

/** The Empty trash job left photos behind: their files could not be deleted. It stays until closed. */
function trashEmptiedWithErrors(deleted: number, failed: number) {
  toast.warning(i18n.t("toasts.trashemptiedwitherrors", { count: failed, deleted }), {
    title: i18n.t("toasts.trashemptiedwitherrorstitle"),
    autoClose: false,
  });
}

function trashKeptDriveAway(count: number) {
  toast.warning(i18n.t("toasts.trashkeptdriveaway", { count }), {
    title: i18n.t("toasts.trashkeptdriveawaytitle"),
    autoClose: false,
  });
}

function trashKeptUnrecognised(count: number) {
  toast.warning(i18n.t("toasts.trashkeptunrecognised", { count }), {
    title: i18n.t("toasts.trashkeptdriveawaytitle"),
    autoClose: false,
  });
}

/** The Empty trash job failed before it could say how many photos it deleted. */
function trashEmptyFailed() {
  toast.error(i18n.t("toasts.trashemptyfailed"), { title: i18n.t("toasts.trashemptiedwitherrorstitle") });
}

function downloadStarting() {
  toast.success(i18n.t("toasts.downloadstarting"), { title: i18n.t("toasts.downloadstart") });
}

function downloadCompleted() {
  toast.success(i18n.t("toasts.downloadcompleted"), { title: i18n.t("toasts.downloadcomplete") });
}

function downloadFailed() {
  toast.error(i18n.t("toasts.downloadfailed"), { title: i18n.t("toasts.downloaderror") });
}

function downloadNotFound(count: number) {
  toast.error(i18n.t("toasts.downloadnotfound", { count }), {
    title: i18n.t("toasts.downloadnotfoundtitle"),
    autoClose: false,
  });
}

const FOLDER_PROBLEMS: Partial<Record<string, ParseKeys>> = {
  drive_not_connected: "showinfolder.drivenotconnected",
  another_drive: "showinfolder.anotherdrive",
  file_missing: "showinfolder.filemissing",
  folder_unreadable: "directorypicker.unreadable",
  folder_blocked_by_macos: "directorypicker.blockedbymacos",
  not_in_library: "showinfolder.notinlibrary",
  throttled: "showinfolder.toomany",
};

function folderNotOpened(code: string | null) {
  toast.hide(SHOW_IN_FOLDER);
  toast.error(i18n.t(FOLDER_PROBLEMS[code ?? ""] ?? "showinfolder.failed"), {
    id: SHOW_IN_FOLDER,
    title: i18n.t("showinfolder.failedtitle"),
    autoClose: false,
  });
}

function folderOpensLater() {
  toast.hide(SHOW_IN_FOLDER);
  toast.warning(i18n.t("showinfolder.later"), {
    id: SHOW_IN_FOLDER,
    title: i18n.t("showinfolder.latertitle"),
    autoClose: 10000,
  });
}

function downloadIncomplete(included: number, total: number) {
  toast.warning(i18n.t("toasts.downloadincomplete", { included, count: total }), {
    title: i18n.t("toasts.downloadincompletetitle"),
    autoClose: false,
  });
}

function copiedLinkReach(reach: "computer" | "home", count: number) {
  const key = reach === "computer" ? "toasts.copiedlinkcomputer" : "toasts.copiedlinkhome";
  toast.warning(i18n.t(key, { count }), { id: "copied-link-reach", autoClose: false });
}

function togglePhotoSharing(username: string, count: number, isShared: boolean) {
  const key = isShared ? "toasts.sharephoto" : "toasts.unsharephoto";
  toast.success(i18n.t(key, { username, count, numberOfPhotos: count }));
}

// The bulk toggles below add up while their toast is on screen and take the Undo of their change:
// the flag set back on the photos the server changed (api_client/photos/hooks/useBulkPhotoToggle.ts).

function togglePhotosPublic(count: number, isPublic: boolean, undo?: Undo) {
  const key = isPublic ? "toasts.addpublicphoto" : "toasts.removepublicphoto";
  toast.successCounted(
    `photos-public-${isPublic}`,
    count,
    total => i18n.t(key, { count: total, numberOfPhotos: total }),
    {
      undo,
    }
  );
}

function togglePhotosFavorite(count: number, isFavorite: boolean, undo?: Undo) {
  const key = isFavorite ? "toasts.favoritephoto" : "toasts.unfavoritephoto";
  toast.successCounted(
    `photos-favorite-${isFavorite}`,
    count,
    total => i18n.t(key, { count: total, numberOfPhotos: total }),
    { undo }
  );
}

function setPhotosRating(numberOfPhotos: number, rating: number) {
  const message =
    rating === 0
      ? i18n.t("toasts.clearrating", { count: numberOfPhotos })
      : i18n.t("toasts.setrating", { count: numberOfPhotos, rating });
  toast.success(message);
}

function photosLabelled(numberOfPhotos: number) {
  toast.success(i18n.t("toasts.labelled", { count: numberOfPhotos }));
}

function keepNewerRatings(count: number) {
  toast.info(i18n.t("toasts.keepnewerratings", { count }));
}

// One toast for a bulk date change (#2278): how many photos moved, and how many a shift skipped
// because they have no date.
function photosDateChanged(changed: number, skippedWithoutDate: number, skippedOtherZone: number) {
  const parts = [i18n.t("toasts.datechanged", { count: changed })];
  if (skippedWithoutDate) parts.push(i18n.t("toasts.dateskipped", { count: skippedWithoutDate }));
  if (skippedOtherZone) parts.push(i18n.t("toasts.dateotherzone", { count: skippedOtherZone }));
  toast.success(parts.join(" "), { title: i18n.t("toasts.datechangedtitle") });
}

/** Apply date rules to existing photos (#437) queued its job. */
function dateRulesStarted() {
  toast.success(i18n.t("toasts.daterulesstarted"), { title: i18n.t("toasts.daterulesstartedtitle") });
}

/**
 * The Apply date rules job went through every photo: how many moved to another day, and how many keep
 * the date set by hand. Photos it could not read make it a warning that stays until closed.
 */
function dateRulesApplied(moved: number, keptHandSet: number, failed: number) {
  const parts = [i18n.t("toasts.daterulesmoved", { count: moved })];
  if (keptHandSet) parts.push(i18n.t("toasts.dateruleskept", { count: keptHandSet }));
  if (failed) {
    parts.push(i18n.t("toasts.daterulesunread", { count: failed }));
    toast.warning(parts.join(" "), { title: i18n.t("toasts.daterulesappliedtitle"), autoClose: false });
    return;
  }
  toast.success(parts.join(" "), { title: i18n.t("toasts.daterulesappliedtitle") });
}

/** The Apply date rules job failed: too many photos could not be read, or it could not start them. */
function dateRulesFailed() {
  toast.error(i18n.t("toasts.daterulesfailed"), { title: i18n.t("toasts.daterulesfailedtitle") });
}

/** "Write metadata to files" (#2287) queued its job. */
function writeMetadataStarted() {
  toast.success(i18n.t("toasts.writemetadatastarted"), { title: i18n.t("toasts.writemetadatastartedtitle") });
}

/**
 * The "Write metadata to files" job went through every photo: how many it wrote. Photos it could
 * not write make it a warning that stays until closed.
 */
function writeMetadataDone(written: number, failed: number) {
  const message = i18n.t("toasts.writemetadatawritten", { count: written });
  if (failed) {
    const unwritten = i18n.t("toasts.writemetadataunwritten", { count: failed });
    toast.warning(`${message} ${unwritten}`, { title: i18n.t("toasts.writemetadatadonetitle"), autoClose: false });
    return;
  }
  toast.success(message, { title: i18n.t("toasts.writemetadatadonetitle") });
}

/** The "Write metadata to files" job failed: too many files could not be written, or it could not start. */
function writeMetadataFailed() {
  toast.error(i18n.t("toasts.writemetadatafailed"), { title: i18n.t("toasts.writemetadatafailedtitle") });
}

function togglePhotosHidden(count: number, isHidden: boolean, undo?: Undo) {
  const key = isHidden ? "toasts.hidephoto" : "toasts.unhidephoto";
  toast.successCounted(
    `photos-hidden-${isHidden}`,
    count,
    total => i18n.t(key, { count: total, numberOfPhotos: total }),
    {
      undo,
    }
  );
}

/** Archived photos leave the timeline and Memories only (#545): the toast says where they still are. */
function togglePhotosArchived(count: number, isArchived: boolean, undo?: Undo) {
  const key = isArchived ? "toasts.archivephoto" : "toasts.unarchivephoto";
  toast.successCounted(`photos-archived-${isArchived}`, count, total => i18n.t(key, { count: total }), { undo });
}

function setPhotosCategory(numberOfPhotos: number, category: "photo" | "screenshot" | "document") {
  toast.success(i18n.t(`toasts.setcategory.${category}`, { count: numberOfPhotos }));
}

function startPhotoScan() {
  toast.success(i18n.t("toasts.scanphotos"), { title: i18n.t("toasts.scanphotostitle") });
}

function startFullPhotoScan() {
  toast.success(i18n.t("toasts.fullscanphotos"), { title: i18n.t("toasts.fullscanphotostitle") });
}

/** A rescan of chosen photos started (#2214): what it reads again, and what it keeps. */
function rescanPhotosStarted(count: number) {
  toast.success(i18n.t("toasts.rescanphotos"), { title: i18n.t("toasts.rescanphotostitle", { count }) });
}

/** A rescan of chosen photos did not start; `message` says why (the server's words). */
function rescanPhotosFailed(message: string) {
  toast.error(message, { title: i18n.t("toasts.rescanphotosfailedtitle") });
}

function startOcrScan() {
  toast.success(i18n.t("toasts.ocrscan"), { title: i18n.t("toasts.ocrscantitle") });
}

function startFullOcrScan() {
  toast.success(i18n.t("toasts.fullocrscan"), { title: i18n.t("toasts.ocrscantitle") });
}

/** The library caption job started (#2211); `downloadsModel`: it waits for the captioning model. */
function startCaptionsJob(fullScan: boolean, downloadsModel: boolean) {
  let message = i18n.t(fullScan ? "toasts.captionsjobfull" : "toasts.captionsjob");
  if (downloadsModel) {
    message = i18n.t("toasts.captionsjobmodeldownload");
  }
  toast.success(message, { title: i18n.t("toasts.captionsjobtitle") });
}

function startThingsJob(fullScan: boolean) {
  toast.success(i18n.t(fullScan ? "toasts.thingsjobfull" : "toasts.thingsjob"), {
    title: i18n.t("toasts.thingsjobtitle"),
  });
}

function startNextcloudPhotoScan() {
  toast.success(i18n.t("toasts.scannextcloudphotos"), { title: i18n.t("toasts.scannextcloudphotostitle") });
}

function savePhotoCaptions() {
  toast.success(i18n.t("toasts.savecaptions"), { title: i18n.t("toasts.captionupdate") });
}

function updatePhoto() {
  toast.success(i18n.t("toasts.editphoto"), { title: i18n.t("toasts.editphototitle") });
}

/** A location edit kept the coordinates, but no place name was found for them (#2253). */
function locationSavedWithoutPlace() {
  toast.warning(i18n.t("toasts.locationsavedwithoutplace"), { title: i18n.t("toasts.editphototitle") });
}

/** A location edit whose lookup worked, at a spot with no place name such as open sea (#2589). */
function locationSavedNoPlace() {
  toast.success(i18n.t("toasts.locationsavednoplace"), { title: i18n.t("toasts.editphototitle") });
}

/**
 * The location of selected photos was set (#2279): how many got it and how many kept their own,
 * or a warning when the place name could not be looked up (the coordinates are saved).
 */
function photosLocationSet({ count, skipped_with_location: skipped, geocoded }: SetPhotosLocationResponse) {
  const title = i18n.t("toasts.setlocationtitle");
  const kept = skipped > 0 ? ` ${i18n.t("toasts.setlocationkept", { count: skipped })}` : "";
  if (count === 0) {
    toast.warning(i18n.t("toasts.setlocationnone"), { title });
  } else if (!geocoded) {
    toast.warning(`${i18n.t("toasts.setlocationwithoutplace", { count })}${kept}`, { title });
  } else {
    toast.success(`${i18n.t("toasts.setlocation", { count })}${kept}`, { title });
  }
}

/** Rights were set on photos (#425): how many changed, and how many kept a value of theirs. */
function photosRightsSet({ count, kept }: SetPhotosRightsResponse) {
  const title = i18n.t("toasts.setrightstitle");
  const keptNote = kept > 0 ? ` ${i18n.t("toasts.setrightskept", { count: kept })}` : "";
  if (count === 0) {
    toast.warning(`${i18n.t("toasts.setrightsnone")}${keptNote}`, { title });
  } else {
    toast.success(`${i18n.t("toasts.setrights", { count })}${keptNote}`, { title });
  }
}

/** A photo's location was removed: it left the map and Places (#2209). */
function locationRemoved() {
  toast.success(i18n.t("toasts.locationremoved"), { title: i18n.t("toasts.locationremovedtitle") });
}

/** `clockwiseDegrees` is the turn the user chose, as seen on screen; negative is counter-clockwise (#2587). */
function photoRotated(clockwiseDegrees: number) {
  const degrees = Math.abs(clockwiseDegrees);
  const message =
    clockwiseDegrees < 0
      ? i18n.t("toasts.rotatephotocounterclockwise", { degrees })
      : i18n.t("toasts.rotatephotoclockwise", { degrees });
  toast.success(message, { title: i18n.t("toasts.rotatephototitle") });
}

function deleteMissingPhotos() {
  toast.success(i18n.t("toasts.deletemissingphotos"), { title: i18n.t("toasts.deletemissingphotostitle") });
}

function copyPhotoToClipboard() {
  toast.success(i18n.t("toasts.copyphoto"), { title: i18n.t("toasts.copyphototitle") });
}

function copyPhotoToClipboardFailed() {
  toast.error(i18n.t("toasts.copyphotofailed"), { title: i18n.t("toasts.copyphototitle") });
}

function captionModelDownloading() {
  toast.warning(i18n.t("toasts.captionmodeldownloading"), { title: i18n.t("toasts.captionupdate") });
}

function scanDirectoryRequired() {
  toast.error(i18n.t("toasts.scan_directory_required"), { title: i18n.t("toasts.scanphotostitle") });
}

export const photos = {
  captionModelDownloading,
  copiedLinkReach,
  copyPhotoToClipboard,
  copyPhotoToClipboardFailed,
  dateRulesApplied,
  dateRulesFailed,
  dateRulesStarted,
  deleteMissingPhotos,
  downloadCompleted,
  downloadFailed,
  downloadIncomplete,
  downloadNotFound,
  downloadStarting,
  emptyTrashStarted,
  folderNotOpened,
  folderOpensLater,
  locationRemoved,
  locationSavedNoPlace,
  locationSavedWithoutPlace,
  photoRotated,
  photosDateChanged,
  photosLocationSet,
  photosRightsSet,
  removePhotos,
  rescanPhotosFailed,
  rescanPhotosStarted,
  savePhotoCaptions,
  scanDirectoryRequired,
  setPhotosCategory,
  keepNewerRatings,
  setPhotosRating,
  photosLabelled,
  startCaptionsJob,
  startFullOcrScan,
  startFullPhotoScan,
  startNextcloudPhotoScan,
  startOcrScan,
  startPhotoScan,
  startThingsJob,
  togglePhotoDelete,
  togglePhotosFavorite,
  togglePhotoSharing,
  togglePhotosArchived,
  togglePhotosHidden,
  togglePhotosPublic,
  trashEmptied,
  trashEmptiedWithErrors,
  trashEmptyFailed,
  trashKeptDriveAway,
  trashKeptUnrecognised,
  updatePhoto,
  writeMetadataDone,
  writeMetadataFailed,
  writeMetadataStarted,
};
