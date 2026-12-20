---
title: "How face recognition works"
description: "How LibrePhotos finds faces in photos and videos, groups them and suggests names."
---

You do not need this page to name people. It explains what LibrePhotos does with your photos, step by step. To name people, start with [Face recognition](face-recognition.md).

## Face Detection {#face-detection}

Faces are detected with [InsightFace](https://github.com/deepinsight/insightface). Its detector (SCRFD) finds the faces in each photo and returns a bounding box for every face it sees. This replaced the older dlib detectors, so there is no longer a separate `hog` / `cnn` choice — a single detector is used for everyone.

Photos that already carry XMP `RegionInfo` face regions in the file or its XMP sidecar, for example ones written by digiKam, Lightroom or XnView, are read first. Any region marked `Type="Face"` with usable coordinates is taken as-is, and if the region carries a `Name`, the matching person is created and the face is labelled automatically. The InsightFace detector then still looks at the photo, because other photo managers usually store regions only for the faces someone tagged there. A detected face that overlaps a region is the same face: it is not added again, and it gives that face its ArcFace embedding. Every other detected face is added as usual. Regions without an overlapping detection get their embedding during the next train or re-scan, so clustering and classification work on them normally.

<Since version="1.7.0" /> A photo whose file is no longer known, for example one whose file was removed while the face scan ran, gets the faces the detector finds in its thumbnail; its face regions are not read.

<Since version="1.5.0" /> The detector saves every face it finds unless you set a **Leave out small faces** size under [Settings](./settings/index.md#face-options) → People, things and search → Advanced: faces lower than that share of the photo's shorter side are then skipped on new scans. Face regions from the file are always kept.

## Faces in videos {#faces-in-videos}

<Since version="1.5.0" /> A video is not read only on its first frame, the one its thumbnail shows. The face scan also reads up to 8 frames spread from 5% to 95% of the video (one per second at most, so a short clip gets fewer) and looks for faces in each. A person seen in several frames gets one face for the video, the largest one found: a face that looks like a face the video already has (its first frame's, or one an earlier scan found) is the same person and is not added again. The video then shows up in that person's album once the face is labelled or recognised. Videos shorter than 2 seconds, or whose length the scan could not read, are read on their first frame only, as before.

Reading the frames costs a few seconds per video, and at most two minutes for a long one. To scan videos on their first frame only, turn off **Faces in videos** under **Face detection** in the Features card (see [Feature Toggles](./feature-toggles.md#site-settings-switches)).

### Open a video where a face appears {#open-a-video-where-a-face-appears}

<Since version="1.5.0" /> A face found in a later frame shows its time in the video, for example **▶ 0:42**, in the corner of its thumbnail on the Faces page. Opening the photo from that face (**Show photo**) starts the video a second before that moment, and a note over the video says so for a few seconds: "Started at 0:42, where Anna appears", with a **Play from start** button. On a person's page, a video where the person appears later shows that time in the corner of its tile and opens there too. <Since version="1.8.0" /> From the Faces page the video now opens paused on the face's own second, with the face marked (see [Check a face on its photo](face-suggestions.md#check-a-face-on-its-photo)), and **Play from start** plays it from 0:00. A video opened anywhere else, from the timeline or an album, starts at 0:00 as before.

In the **People** list of the sidebar, a face from a later frame has a time button next to its name: click it to play the video from there. If the video is being converted while it plays (see [Seeking in videos](./photo-viewer.md#seeking-in-videos)), the player cannot jump ahead; the note then says where the face is and that the video can only play from the start.

A face from a later frame has its thumbnail and embedding from the scan, since the frame itself is not kept: **Find more photos of these people** does not encode it again, a thumbnail that went missing is not cut again, and **Write the names of people into your photo files** does not write it into the video as a face region, because its box is in another frame than the one other apps would show.

## Face Quality {#face-quality}

At the moment no matter, which detection methods we use, there will be face detected, which are not actually faces. The user has to manually delete these faces. In the future, we will have a new classifier, which determines if it is a face and how likely it is a face.

<Since version="1.9.0" /> Each face keeps three measures that help tell real faces from false detections, strangers in the background and poor thumbnails:

- **Detector confidence**: how sure the face detector was that its box holds a face, from 0.5 (the least it keeps) to 1. Faces with a low value are more often not faces at all. Each face recognition model has its own detector, which scores differently, so compare it only between faces found with the same model.
- **Sharpness**: how sharp the face's thumbnail is, measured as the variance of the Laplacian of the thumbnail in grey, scaled to 112 × 112 pixels. Blurred and out-of-focus faces get low values, and so do very small faces, whose thumbnails are enlarged to that size. It has no upper limit.
- **Relative size**: the height of the face as a share of the photo's shorter side, the same measure as **Leave out small faces**: 0.04 is a face 4% as tall as that side. A face on a portrait photo can be taller than the photo is wide, so the value can be above 1.

The Faces page does not show them or sort by them yet. The face list of the API returns them with each face (`det_score`, `sharpness` and `relative_size` on `GET /api/faces/`, empty where a face has none).

Faces found before 1.9.0 have none of the three at first. Once after the update, the **Measure faces** job gives every face that has none its sharpness and its relative size, from its thumbnail and its box, without the face service (see [Measure Faces](./job-system.md#measure-faces)). The detector's confidence needs the detector: [Re-scan faces](face-recognition.md#re-scan-faces), or **Detect faces again** for some photos, gives it to each face it finds again, and after a switch of the face recognition model it replaces the earlier model's confidence there. A face read from your file's face regions gets the confidence of the detection on the same spot, and a face you drew gets the confidence of the face found in your box. A box kept as you drew it has none until a later scan of the photo finds a face there. A face found in a later frame of a video has its relative size in that frame; one found before 1.9.0 gets none, because the frame is not kept.

Rotating or editing a photo measures the relative size of each face again on the new picture, and new thumbnails of another size but the same shape keep it. When a photo's thumbnails are made again in another shape without an edit, its face boxes stay where they were and their relative size is emptied.

## Face Recognition {#face-recognition}

Creates a 512-dimension [ArcFace](https://github.com/deepinsight/insightface) embedding for each detected face, which is what makes faces comparable to one another. You can choose which model is used in **Admin area → Site settings → Face recognition model**: smaller packs (like the default `buffalo_sc`) are faster and lighter, while larger packs (`buffalo_l`, `antelopev2`) are more accurate but use more memory.

:::warning Switching the model later
Changing the model only affects faces that do not yet have an embedding. Faces that were already encoded keep the embedding produced by the previous model: **Find more photos of these people** re-encodes only faces that have no embedding yet, and **Re-scan faces** skips faces that overlap ones already stored. Embeddings from different InsightFace packs are not comparable even though they are all 512-dimensional, so until every face is re-encoded, clustering and classification will mix two embedding spaces. To fully switch packs today you have to delete the affected faces and re-scan them.
:::

:::note Upgrading from an older version
Older versions of LibrePhotos used dlib with 128-dimension encodings. When you upgrade to the ArcFace engine, those old encodings and the existing face clusters are cleared automatically because they are not compatible with the new 512-dimension embeddings. Just run **Find more photos of these people** / **Re-scan faces** once and your faces will be re-encoded with the new model.
:::

## Face Clustering {#face-clustering}

Clustering solves the issue of a system, which has no labelled persons yet. Users can get clusters they can name instead of going through a lot of faces and naming them. Clustering is stable, which means that you will get the same clusters out, when you put the same data in. Labels are not fed into the clustering algorithm itself — the encodings are grouped the same way no matter which faces you have already named. They do change the clusters that come out of it, though: any group that contains at least one labelled face is split into one cluster per labelled person, instead of producing a new unknown cluster for you to name.

If you want to change how the grouping itself is done, add images, delete wrong faces, or change the clustering settings under **[Settings](./settings/index.md#face-options) → People, things and search → Advanced**:

- **Faces that make a group** (default **Auto**) — the smallest group the algorithm will treat as a cluster. **Auto** also applies when the stored value is 0 or 1, and grows from 2 to 4, 8 and 16 as your library passes 1,000, 10,000 and 100,000 encoded faces.
- **How strict the groups are** (default **1**) — how conservative clustering is; a higher value is more conservative and leaves more faces unclustered.
- **Join groups that look like the same person** (default **0.95**, shown as "Normal") — how readily nearby clusters are merged; a higher value merges more clusters together. Clustering compares face encodings scaled to length 1, so two faces are 0 to 2 apart and two photos of one person about 0.9. **Small** to **Very high** (0.9 to 1.05) merge more and more of one person's clusters; **Very high** can also put look-alikes, such as siblings, into one cluster.

<Since version="1.8.0" /> On a large library, **Find similar faces** and the **Find more photos of the people you named** job after it now finish within the memory a background worker may use.

Steps which could be done to improve clustering are combining very similar faces from e.g. a serial recording or photo shoot, to prevent from too many small images to be clustered.

## Face Cluster Merging {#face-cluster-merging}

We could train a classifier to merge faces, based on previous merge decisions, which could improve the clusters even more.

## Face Classification {#face-classification}

Classification matches unknown faces against already known persons. Unlike clustering (which groups all faces from scratch), classification respects your previous labelling input and only tries to match faces to people you've already identified. This makes it much more accurate for large datasets where most persons are already known. You can filter between cluster and classification results on the Faces page (**Everyone** or **People you named** in its **Filter**), and see the label probability for each inferred face. Classification probabilities are saved alongside clustering probabilities, so you can compare both approaches.

## Names from other users {#shared-names}

<Since version="1.10.0" /> When another user [shares their names](./sharing.md#sharing-names) with you, LibrePhotos compares your unnamed faces with the people they named. It happens on your server, and you see a name only where it matched one of your own photos.

- A face that is clearly the same person gets the name suggested, even if it is the only photo you have of them.
- A less clear face gets it when the [group](#face-clustering) it is in looks like that person and the face itself is not too different.
- People you named yourself are left out. Somebody you named with a **Yes** is not: the other faces under that name stay until you answer them. Your own suggestions go first.
- Faces are compared only when the same face recognition model made both embeddings. After a change of the model, older faces get no shared names until you delete them and scan again (see the warning under [Face Recognition](#face-recognition)).

The limits are strict, because a stranger with a wrong name is worse than a missing suggestion. In a test with public photos, about 99 % of the faces got the right name and about 1 in 2,000 strangers got a wrong one. Relatives who look alike and small children can be mixed up more often, so nothing gets a name without your **Yes**.

A new name arrives about a minute after it was given, and new photos are compared as soon as their faces are found. Neither needs **Find more photos of these people**.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.7.0**

- [Face Clustering](#face-clustering): Saving the clusters loaded every face of the group of faces that fit no cluster at once, often most faces of the library, so on a library of about 200,000 faces the worker was stopped over its memory limit after hours of grouping, and the job failed a day later with "Job made no progress for 24 hours" ([#3257](https://github.com/LibrePhotos/librephotos/issues/3257)). On the Windows app and other SQLite installs, the same step failed with "too many SQL variables" once that group held more than 32,766 faces.

**Up to 1.6.0**

- [Face Detection](#face-detection): A photo whose file was no longer known failed the face scan and was tried again on every run.

**Up to 1.4.0**

- [Faces in videos](#faces-in-videos): Only the first frame of a video was read. After updating, the next face scan (after a photo scan, or **Scan faces** on the Library page) reads the other frames of every video once; the faces the videos have already stay as they are.

**Up to 1.3.0**

- [Face Detection](#face-detection): A photo with even one face region was not given to the detector at all, so the other people in it were never found, not even by **Re-scan faces**. Run **Re-scan faces** once after updating to find them.
- [Face Detection](#face-detection): The face regions of a HEIC or AVIF photo whose EXIF Orientation disagrees with the file's own rotation (for example one turned with **Save to media file** in an earlier version) were read from, and written to, the wrong part of the photo.
