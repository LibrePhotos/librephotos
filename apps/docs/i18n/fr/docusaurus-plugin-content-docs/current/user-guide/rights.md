---
title: "Droit d’auteur et licences"
description: "Donnez à vos photos une mention de droit d’auteur, un auteur et une licence, et indiquez aux visiteurs ce qu’ils peuvent en faire"
sidebar_position: 6.5
---

<Since version="1.5.0" /> Chaque photo a des **droits** : une mention de droit d’auteur, un auteur et une licence. Ils
indiquent qui a fait la photo et ce que les autres peuvent en faire. LibrePhotos les lit dans vos fichiers, vous permet
de les définir pour une photo ou pour plusieurs, et peut donner à vos nouvelles photos votre valeur par défaut.

## Les licences {#the-licenses}

Une licence appartient à cette liste fixe. Chaque licence Creative Commons renvoie vers son résumé officiel sur
creativecommons.org, qui l’explique en détail.

| Licence | Ce que les autres peuvent faire |
| --- | --- |
| **Tous droits réservés** | Regarder la photo, mais ne pas la réutiliser sans votre autorisation. |
| **CC BY 4.0** | La partager et l’adapter, y compris à des fins commerciales, s’ils vous citent. |
| **CC BY-SA 4.0** | La partager et l’adapter, y compris à des fins commerciales, s’ils vous citent et partagent leur adaptation sous la même licence. |
| **CC BY-NC 4.0** | La partager et l’adapter à des fins non commerciales, s’ils vous citent. |
| **CC BY-NC-SA 4.0** | La partager et l’adapter à des fins non commerciales, s’ils vous citent et partagent leur adaptation sous la même licence. |
| **CC BY-ND 4.0** | La partager sans la modifier, y compris à des fins commerciales, s’ils vous citent. |
| **CC BY-NC-ND 4.0** | La partager sans la modifier à des fins non commerciales, s’ils vous citent. |
| **CC0 1.0** | Tout, sans demander ni citer : vous renoncez à vos droits. |
| **Domaine public** (Public Domain Mark 1.0) | Tout : la photo est libre de tout droit d’auteur connu, par exemple parce qu’elle est très ancienne. |

Il n’y a pas de licence en texte libre ni de champ pour votre propre lien de licence : un lien de licence
mène toujours au résumé ci-dessus.

## Les droits d’une photo {#the-rights-of-one-photo}

Ouvrez une photo : le panneau d’informations (**i**) contient une section **Droits** sous les étiquettes ; la page de la photo a une
carte **Droits**. Elle affiche la licence avec ses marques et un lien vers son résumé (**Ce que permet …**), la
mention de droit d’auteur et l’auteur. Une valeur marquée **Depuis le fichier** est celle qu’indique le fichier de la photo ;
les autres ont été définies dans LibrePhotos.

Cliquez sur le crayon pour les modifier : **Droit d’auteur** (par exemple `© 2026 Anna Berger`), **Auteur** et
**Licence**, puis sur la coche pour enregistrer. Laisser un champ vide le supprime. Chaque modification est consignée dans
l’historique des modifications de la photo et, si [Écrire les modifications dans les fichiers](./exif-data.md#what-librephotos-writes) est activé,
écrite dans le fichier ou dans son fichier sidecar.

Une photo sans aucun droit l’indique. Si vous définissez des [droits par défaut](#default-rights-for-your-photos),
la section propose **Utiliser mes droits par défaut**, qui remplit les champs vides de la photo avec eux.

## Les droits de plusieurs photos {#the-rights-of-many-photos}

Sélectionnez des photos, ouvrez **Actions sur les photos** (le **⋮** dans la barre de sélection) et choisissez **Modifier les informations → Définir les droits…**. La boîte de dialogue affiche la licence, l’auteur
et le droit d’auteur que les photos sélectionnées ont en commun. Quand ils diffèrent, le champ indique
**Valeurs mixtes : garder celle de chaque photo**. Seuls les champs que vous modifiez sont définis ; les autres restent tels que chaque photo
les a, et un champ que vous videz est supprimé de chaque photo.

`{year}` dans le droit d’auteur devient l’année de prise de vue de chaque photo, si bien que `© {year} Anna Berger` donne à une
photo de 2019 `© 2019 Anna Berger` (une photo sans date reçoit l’année où elle a été ajoutée).

Les valeurs qu’indique le fichier d’une photo sont conservées, si bien qu’une photo arrivée avec le droit d’auteur de quelqu’un d’autre le garde.
Quand certaines des photos sélectionnées ont des droits provenant de leurs fichiers, la boîte de dialogue propose
**Modifier aussi N photos dont les droits proviennent de leurs fichiers** pour remplacer aussi ceux-là.

## Droits par défaut pour vos photos {#default-rights-for-your-photos}

**Paramètres > Photos > Avancé > Droits de vos photos** contient un auteur, une mention de droit d’auteur (avec
`{year}`) et une licence, enregistrés avec vos autres paramètres.

- **Les nouvelles photos** les reçoivent lors de leur analyse, pour chaque champ que leur fichier n’indique pas. C’est
  consigné comme votre modification, mais une analyse n’écrit jamais dans vos fichiers : utilisez
  [Écrire les modifications existantes dans les fichiers](./exif-data.md#writing-the-edits-of-a-whole-library) pour les y mettre.
- **Les photos que vous avez déjà** gardent leurs droits jusqu’à ce que vous cliquiez sur **Appliquer à mes photos…**. La boîte de dialogue
  indique combien de photos sont concernées et demande si vous voulez **Compléter seulement ce qui manque** (un droit d’auteur,
  un auteur ou une licence qu’une photo a déjà est conservé) ou modifier **Chaque photo**. Modifier plus tard la valeur par défaut
  ne change pas les photos qui l’ont déjà, si bien qu’une photo publiée n’est jamais relicenciée dans votre
  dos.

## Sur les pages publiques {#on-public-pages}

Une licence est votre déclaration délibérée de ce que les autres peuvent faire d’une photo : un album public, une
[photo publique](./public-links.md#making-individual-photos-public) et un
[lien de photo](./public-links.md#revocable-photo-links) affichent donc les droits d’une photo **qui a une licence**,
quels que soient les interrupteurs de partage : la licence, et avec elle la mention de droit d’auteur et l’auteur. Une
photo sans licence n’affiche aucun droit aux visiteurs, pas même un droit d’auteur ou un auteur que son fichier
contient : les appareils photo et les applications y écrivent souvent votre nom complet, et vous n’avez jamais choisi de le publier. La
licence peut être une que vous avez définie, vos [droits par défaut](#default-rights-for-your-photos) ou une licence indiquée par le fichier.

Les personnes avec qui vous [partagez votre bibliothèque](./sharing.md#sharing-your-whole-library) voient les droits d’une photo comme
vous, avec ou sans licence.

Les visiteurs voient d’abord une section **Licence** dans les détails de la photo (sous la photo sur un lien de photo) :

- la licence avec ses marques, la mention de droit d’auteur et l’auteur ;
- une phrase sur ce qu’ils peuvent faire, et une ligne chacune pour le partage, la modification et l’usage commercial, avec
  ce que la licence leur demande (citer l’auteur, la même licence pour les adaptations) ;
- un lien vers le résumé de la licence ;
- pour une licence qui demande de citer l’auteur, **Comment citer** : une ligne qui nomme l’auteur, la page et la
  licence avec son résumé, avec un bouton de copie (en HTTP simple, où les navigateurs n’autorisent pas la copie, la
  ligne peut être sélectionnée).

Une photo sans licence n’affiche aucune section Licence aux visiteurs.

## Dans vos fichiers {#in-your-files}

LibrePhotos lit les droits dans ces balises, la première qu’une photo possède :

| Champ | Balises, la meilleure d’abord |
| --- | --- |
| Droit d’auteur | `XMP:Rights`, `IPTC:CopyrightNotice`, `EXIF:Copyright` |
| Auteur | `XMP:Creator`, `IPTC:By-line`, `EXIF:Artist` |
| Licence | `XMP-cc:License`, puis `XMP-xmpRights:WebStatement` quand c’est un résumé Creative Commons ; `XMP-xmpRights:Marked` à true sans l’une ni l’autre donne **Tous droits réservés** (« Copyrighted » de Lightroom) |

Un `WebStatement` qui renvoie vers autre chose, comme votre propre page de droits, n’est pas une licence et est
laissé tel quel.

Quand [Écrire les modifications dans les fichiers](./exif-data.md#what-librephotos-writes) est activé, une modification est réécrite :

| Champ | **Enregistrer dans un fichier sidecar** | **Enregistrer dans le fichier multimédia** |
| --- | --- | --- |
| Droit d’auteur | `XMP-dc:Rights` | `XMP-dc:Rights` et `EXIF:Copyright`, et `IPTC:CopyrightNotice` si le fichier contient déjà des données IPTC |
| Auteur | `XMP-dc:Creator` | `XMP-dc:Creator` et `EXIF:Artist`, et `IPTC:By-line` si le fichier contient déjà des données IPTC |
| Licence | `XMP-cc:License` et `XMP-xmpRights:WebStatement` (le résumé), `XMP-xmpRights:UsageTerms` (le nom de la licence et son résumé), `XMP-xmpRights:Marked` (true, false pour CC0 et la Public Domain Mark) | la même chose |

Lightroom, digiKam et d’autres applications lisent ces balises, si bien que la licence voyage avec la photo. Un droit d’auteur
ou un auteur est écrit sur une seule ligne : les sauts de ligne deviennent des espaces.

Une nouvelle analyse conserve les droits que vous avez définis dans LibrePhotos, comme vos autres modifications, et restaurer la photo
depuis son fichier par l’API de métadonnées les reprend du fichier (voir [Comment une nouvelle analyse traite vos modifications](./exif-data.md#how-a-rescan-treats-your-edits)).
