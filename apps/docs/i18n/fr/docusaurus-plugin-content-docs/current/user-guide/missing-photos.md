---
title: "Photos manquantes"
description: "Ce qu’est une photo manquante, quand LibrePhotos en marque une, ce qui se passe quand votre disque externe est débranché, et comment récupérer ou supprimer les photos manquantes"
sidebar_position: 16
---

## Qu’est-ce qu’une photo manquante ? {#what-are-missing-photos}

Une photo que LibrePhotos connaît, mais dont le fichier n’est plus là où il était. LibrePhotos en garde l’aperçu,
la date, les personnes et les albums : elle s’affiche donc toujours parmi vos photos. Seul le fichier lui-même a
disparu. Cela arrive quand :

1. **vous avez supprimé, déplacé ou renommé le fichier** en dehors de LibrePhotos, par exemple dans l’Explorateur de fichiers ou le Finder, ou
2. **le disque ou le dossier réseau qui contient vos photos n’est plus là**, par exemple un disque réseau qui a décroché.

Un disque externe que vous débranchez ne rend pas vos photos manquantes dans les programmes Windows et Mac : voir
[Mon disque externe est débranché](#when-an-external-drive-is-unplugged).

## Pourquoi LibrePhotos garde-t-il les photos manquantes ? {#why-does-librephotos-keep-missing-photos}

Parce que le fichier revient souvent : un disque est rebranché, ou vous remettez la photo là où elle était. Tant que
vous ne supprimez pas vous-même une photo manquante, LibrePhotos conserve tout ce que vous avez fait avec elle :
notes, légendes, noms des personnes qu’elle contient et albums. Quand le fichier revient, même sous un autre nom ou
dans un autre dossier de votre bibliothèque, LibrePhotos le retrouve grâce à son contenu et le relie à nouveau.

## Quand une photo est-elle marquée comme manquante ? {#when-photos-get-marked-as-missing}

### LibrePhotos remarque-t-il tout seul les photos supprimées ? {#future-improvements}

<Since version="1.8.0" /> Oui, tant que [les nouvelles photos apparaissent d’elles-mêmes](./auto-scan.md#by-themselves). C’est activé
dans les programmes Windows et Mac. Une photo que vous supprimez de votre dossier de photos est marquée comme manquante
un peu plus tard. Rien n’est supprimé de votre bibliothèque tout seul.

- Une photo que vous avez déplacée vers un autre dossier de votre bibliothèque est retrouvée à son nouvel
  emplacement et n’est pas manquante. Pendant une grosse copie, une photo peut s’afficher comme manquante pendant un
  moment, jusqu’à la fin de la copie.
- Tant qu’un disque est débranché, ou qu’un autre disque a pris sa place, rien de ce qu’il contient n’est marqué comme manquant.
- Quand la plupart de vos photos semblent supprimées d’un coup, rien n’est marqué non plus. C’est ce que l’on voit
  quand un disque n’est pas là : LibrePhotos attend donc.

Jusqu’à la 1.7.0, seule une analyse marquait des photos comme manquantes.

### Une analyse les marque-t-elle ? {#scan-marks-missing}

Oui. Chaque analyse de toute votre bibliothèque vérifie vos photos, par exemple **Rechercher de nouvelles photos maintenant** ou **Analyser** sur la
page **Bibliothèque**. Ouvrir, afficher ou télécharger une photo dont le fichier a disparu ne la marque pas : vous obtenez
simplement une erreur pour cette photo.

## Comment voir quelles photos sont manquantes ? {#how-to-identify-missing-photos}

### Le badge de la page Bibliothèque {#missing-photos-badge}

Ouvrez **Bibliothèque** dans le menu derrière le bouton rond avec vos initiales. Si certaines de vos photos sont manquantes, un badge
rouge avec leur nombre, par exemple **1 Photos manquantes**, se trouve à côté du titre **Photos**. Sans photos manquantes,
il n’y a pas de badge. Pointez le badge pour lire comment LibrePhotos marque les photos comme manquantes.

![Le titre Photos de la page Bibliothèque avec un badge rouge, 1 Photos manquantes. Dessous, le texte qui s’affiche quand on pointe le badge : LibrePhotos marque une photo comme manquante quand son fichier n’est plus là où il était, et retrouve un fichier déplacé à son nouvel emplacement. Chaque analyse le vérifie. Tant que les nouvelles photos apparaissent d’elles-mêmes, LibrePhotos le vérifie aussi de lui-même.](/img/guide/missing-photos-badge.webp)

:::caution
Cliquer sur le badge ouvre **Supprimer les photos manquantes**, qui supprime définitivement ces photos de LibrePhotos. Ne faites que
le pointer, sauf si c’est ce que vous voulez.
:::

### Dans les détails de la photo {#in-the-photo-details-view}

Une photo manquante ressemble à n’importe quelle autre photo dans vos photos et vos albums. Seuls ses détails montrent la différence : le
nom du fichier indique **Nom de fichier inconnu**, et le dossier où elle se trouvait n’est pas affiché.

## Mon disque externe est débranché. Mes photos ont-elles disparu ? {#when-an-external-drive-is-unplugged}

<Since version="1.8.0" /> Non. Dans le programme [Windows](../installation/windows-standalone.md) et le programme
[Mac](../installation/macos.md), vos photos peuvent se trouver sur un disque externe, que vous pouvez ranger dans un tiroir.
Tant qu’il est débranché, ses photos ne sont pas marquées comme manquantes, et **Supprimer les photos manquantes** les conserve. Il en va de même
pour un dossier que vous utilisiez avant : quand vous choisissez un autre dossier et gardez les photos de l’ancien, le disque qui contient l’ancien
dossier peut rester débranché. Les photos de vos autres disques sont vérifiées comme d’habitude.

Quand une analyse se lance sans le disque, elle se termine par une note du type « X:\ is not connected; nothing was marked missing
there » (X:\ n’est pas connecté ; rien n’y a été marqué comme manquant), et la page **Dossiers** indique que le disque n’est pas connecté. Branchez-le quand vous voulez voir les photos
elles-mêmes ou en ajouter de nouvelles.

### Un autre disque porte la lettre du disque de mes photos {#another-drive}

Par exemple une clé USB que vous avez branchée en premier. LibrePhotos le remarque et ne marque rien comme manquant. Il indique, par
exemple, « E:\Photos looks like another drive, not the one with your photos; nothing was marked missing there. Plug in
the drive with your photos and scan again. » (E:\Photos ressemble à un autre disque, pas à celui qui contient vos photos ; rien n’y a été marqué comme manquant. Branchez le disque qui contient vos photos et analysez à nouveau.) Il ne lit pas non plus l’autre disque : ses images ne sont pas ajoutées à
vos photos, et la note indique « nothing was scanned there » (rien n’y a été analysé).

LibrePhotos reconnaît votre disque grâce au numéro que Windows ou macOS lui a donné lors de son formatage, et à son nom. Il
les mémorise quand une analyse trouve vos photos sur le disque. Ils restent dans LibrePhotos sur votre ordinateur, et rien n’est
écrit sur le disque. Après une mise à jour, faites donc une analyse avec le disque branché.

Certains disques n’ont pas de numéro que LibrePhotos peut lire, par exemple une clé USB au format FAT sous macOS 15. Pour
un tel disque, et pour un disque qu’il n’a pas encore mémorisé, LibrePhotos y cherche quelques-unes de vos photos. S’il n’en trouve
aucune, il le prend pour un autre disque. Donc, si vous supprimez vous-même toutes les photos d’un tel disque, elles ne sont
marquées comme manquantes qu’après qu’un administrateur a réglé la **Limite de photos manquantes** sur 100 % pour une analyse (voir
[Pour les administrateurs](#when-a-scan-asks-is-the-library-mounted)). Cela aide aussi quand c’est bien votre disque,
par exemple parce qu’un autre programme a modifié beaucoup de vos photos avant que LibrePhotos ne connaisse le disque.

### J’ai copié mes photos sur un nouveau disque {#new-drive}

Si le nouveau disque porte la lettre de l’ancien, lancez une analyse. Le nouveau disque est adopté quand toutes vos photos s’y
trouvent. Si certaines n’y sont pas, par exemple parce que la copie est plus ancienne, rien n’est marqué comme manquant et LibrePhotos continue
d’attendre l’ancien disque. Pour utiliser le nouveau disque sans elles, réglez la **Limite de photos manquantes** sur 100 %, lancez une analyse,
puis remettez la limite. Les photos qui ne sont pas sur le nouveau disque sont alors marquées comme manquantes.

### Le disque est perdu pour de bon {#drive-gone}

Et vous voulez aussi supprimer ses photos :

1. Branchez vos autres disques contenant des photos. Les étapes suivantes suppriment aussi les photos de tout disque absent.
2. Si votre dossier de photos se trouvait sur le disque perdu, choisissez d’abord un autre dossier, dans **Paramètres** sous **Compte et
   dossier de photos**. Les photos de l’ancien dossier restent. Pour le dossier d’une autre personne : **Administration > Utilisateurs > Modifier**, et
   gardez les photos quand on vous le demande. Sans dossier présent, une analyse ne démarre pas.
3. Dans **Administration > Paramètres du site**, réglez la **Limite de photos manquantes** sur 100 %.
4. Lancez une analyse, puis [supprimez les photos manquantes](#option-4-delete-missing-photos).
5. Remettez la limite à 50 %.

## Comment récupérer des photos manquantes ? {#resolving-missing-photos}

### Remettre les fichiers {#option-1-restore-the-files}

Déplacez ou copiez les fichiers dans votre dossier de photos, là où ils étaient ou dans n’importe quel autre dossier de votre bibliothèque. Tant que
les nouvelles photos apparaissent d’elles-mêmes, c’est tout. Sinon, cliquez sur **Rechercher de nouvelles photos maintenant** ou **Analyser** sur la
page **Bibliothèque**.

### Des photos que j’ai déplacées vers un autre dossier {#scenario-files-moved-to-different-folder}

Si le nouveau dossier est dans votre dossier de photos, LibrePhotos y retrouve les photos avec leurs notes, personnes et
albums. Si vous les avez déplacées hors de votre dossier de photos, elles sont manquantes : remettez-les, ou faites
[ajouter le nouvel emplacement à votre bibliothèque](./library.md#library-folders).

### Des photos que j’ai supprimées par erreur {#scenario-deleted-files-in-trash}

Sortez-les de la Corbeille de Windows ou de la Corbeille de votre Mac. Elles sont retrouvées comme n’importe quel fichier que vous remettez.
Si vous vouliez les supprimer, [supprimez les photos manquantes](#option-4-delete-missing-photos). La corbeille de LibrePhotos elle-même
est autre chose : voir [Corbeille](./trash.md).

### Comment LibrePhotos les retrouve {#option-3-automatic-relinking}

Chaque analyse, et chaque examen que LibrePhotos fait de lui-même, compare les nouveaux fichiers à vos photos manquantes d’après leur
contenu. Un fichier de même contenu se relie à la photo manquante, même sous un autre nom ou dans un autre dossier de votre
bibliothèque. Tout ce que vous avez fait avec la photo reste.

## Comment supprimer définitivement des photos manquantes ? {#option-4-delete-missing-photos}

Seulement quand vous êtes sûr que les fichiers ne reviendront pas :

1. Ouvrez **Bibliothèque** dans le menu derrière le bouton rond avec vos initiales.
2. Cliquez sur le badge rouge avec le nombre de photos manquantes à côté du titre **Photos**. Il n’est là que si vous
   avez des photos manquantes.
3. **Supprimer les photos manquantes** indique combien de photos il supprime. Vérifiez ce nombre, puis cliquez sur **Confirmer**.

Cela supprime définitivement les photos de LibrePhotos, avec leurs détails, aperçus, visages, emplacements dans les albums, notes
et légendes. Impossible de revenir en arrière. La même action se trouve dans la zone de recherche (<kbd>Ctrl</kbd>+<kbd>K</kbd>) sous le nom **Supprimer les photos
manquantes**.

:::caution
Votre disque est seulement débranché ? Alors ses photos ne sont pas manquantes et restent. Les photos d’un disque réseau qui a décroché peuvent
toutefois sembler manquantes : vérifiez qu’il est de retour avant de supprimer quoi que ce soit.
:::

## Pages liées {#related-documentation}

- [Corbeille](./trash.md) : la corbeille de LibrePhotos.
- [Système de tâches](./job-system.md) : les longues tâches comme « Supprimer les photos manquantes », et comment les suivre.
- [Nouvelles photos d’elles-mêmes](./auto-scan.md) : ce que LibrePhotos remarque dans vos dossiers, et l’analyse planifiée.

## Pour les administrateurs {#administrators}

### Ce qu’une analyse vérifie {#what-a-scan-checks}

La vérification des fichiers manquants s’exécute à la fin d’une analyse quand c’est une **analyse complète** (une nouvelle analyse de toute la bibliothèque), ou
quand elle couvre le dossier d’analyse de l’utilisateur sans liste de fichiers. Elle est ignorée pour les analyses de quelques fichiers ou d’un seul dossier,
comme un envoi, une [nouvelle analyse de quelques photos](./library.md#rescan-some-photos) ou une
[analyse de fichiers signalés par un observateur](./auto-scan.md#tell-librephotos-about-new-files), sauf si cette analyse est une analyse complète.
Elle est aussi ignorée quand l’analyse a dû sauter un dossier qu’elle ne pouvait pas lire. Elle examine les photos de l’utilisateur
et marque chacune dont le fichier est introuvable sur le disque.

<Since version="1.8.0" /> Quand [les nouvelles photos apparaissent d’elles-mêmes](./auto-scan.md#by-themselves), les photos dont les fichiers sont
supprimés sont aussi marquées d’elles-mêmes, dossier par dossier, avec les mêmes vérifications. Le nombre de photos manquantes change après
une telle vérification, ou après une analyse.

### Photos composées de plusieurs fichiers {#several-files}

Une photo composée de plusieurs fichiers n’est manquante que quand il ne reste aucun de ses propres fichiers : un fichier annexe (`.xmp`) seul
ne la maintient pas. <Since version="1.7.0" /> Quand le fichier principal d’une paire RAW+JPEG, ou d’une Live Photo, a disparu mais que l’autre
fichier est encore là, ce fichier prend sa place, et la photo n’est pas manquante. Cela arrive aussi quand le fichier est
supprimé de votre serveur Nextcloud, et la vérification suivante des fichiers manquants ou **Supprimer les photos manquantes** le fait pour une photo qu’une
version antérieure avait marquée comme manquante. Une modification est recalculée à partir du fichier qui prend le relais ; une Live Photo dont la vidéo
prend le relais perd sa modification, car les vidéos ne peuvent pas être modifiées. Si le fichier principal revient, l’analyse suivante en refait le
fichier principal, et une Live Photo s’affiche de nouveau comme une photo plutôt que comme une vidéo. Jusqu’à la 1.6.0, une telle photo était supprimée par
la deuxième **Supprimer les photos manquantes**, et une photo dont il ne restait qu’un fichier annexe demandait deux passages pour être supprimée.

### Quand une analyse demande « Is the library mounted? » {#when-a-scan-asks-is-the-library-mounted}

<Since version="1.4.0" /> Si le disque, le partage réseau ou le montage Docker qui contient les photos a disparu mais que son dossier
existe encore, le dossier d’analyse semble vide, et toutes les photos seraient marquées comme manquantes. LibrePhotos refuse de le faire.
La tâche d’analyse échoue, et rien n’est modifié, quand :

- le dossier d’analyse n’existe pas ou ne peut pas être lu,
- le dossier d’analyse est vide alors que l’utilisateur y a des photos, ou
- la vérification des fichiers manquants constate que plus que la **Limite de photos manquantes** (dans les
  [Paramètres du site](./settings/admin-area.md#site-settings), 50 % par défaut) des photos de l’utilisateur, et plus de 100 photos,
  perdraient tous leurs fichiers. L’erreur de la tâche indique combien, par exemple « 4,812 of 5,003 photos would be marked
  missing. Nothing was changed. Is the library mounted? » (4 812 photos sur 5 003 seraient marquées comme manquantes. Rien n’a été modifié. La bibliothèque est-elle montée ?).

Montez à nouveau la bibliothèque et relancez l’analyse. Si la plupart des photos ont vraiment été supprimées exprès, portez la
**Limite de photos manquantes** à la part que cite l’erreur, ou à 100 % (ce qui désactive la vérification), analysez, puis remettez-la.
<Since version="1.8.0" /> L’erreur indique quelle valeur suffit, par exemple « ... set the missing photos limit in Site
settings to 97% or more and scan again » (... réglez la limite de photos manquantes dans les Paramètres du site sur 97 % ou plus et analysez à nouveau) ; pour un dossier d’analyse vide, seul 100 % suffit.

Supprimer des photos exprès fonctionne comme avant : les fichiers supprimés d’un dossier qui est toujours là, même tous les fichiers d’un
dossier ou de toute la bibliothèque tant qu’il reste d’autres fichiers (comme un `notes.txt`), sont marqués comme manquants, dans la limite de la
**Limite de photos manquantes**.

### Quand un partage de la bibliothèque décroche {#when-a-share-in-your-library-drops}

<Since version="1.8.0" />

Une bibliothèque peut contenir plusieurs disques ou partages réseau, par exemple un dossier propre et un partage NAS monté en dessous
(`/data/local` et `/data/nas`). Quand l’un d’eux décroche, les fichiers qu’il contient semblent supprimés, alors qu’ils sont toujours sur le
partage. LibrePhotos distingue les deux cas grâce aux montages : chaque vérification des fichiers manquants mémorise quels disques et partages sont
montés dans la bibliothèque, et ce que chacun est (son périphérique et son type de système de fichiers, comme `nfs4` ou `cifs`). Un partage mémorisé
est laissé tranquille quand il :

- n’est pas monté en ce moment,
- est monté, mais est autre chose : avec Docker, un partage qui n’était pas monté sur l’hôte au démarrage du conteneur
  apparaît comme le propre dossier de l’hôte (souvent avec un marqueur comme `.mountpoint` ou `@eaDir`, ou quelques fichiers isolés,
  à l’intérieur), sur un autre périphérique et un autre système de fichiers ; ou le serveur du partage exporte un autre dossier,
- ne peut pas être lu, ou semble vide alors qu’il contient des photos.

Un fichier qui ne peut pas être lu à cause d’une erreur autre que « no such file » (par exemple un partage réseau qui a expiré)
n’est jamais marqué comme manquant non plus.

Rien sur un tel partage n’est marqué comme manquant, le reste de la bibliothèque est vérifié comme d’habitude, et la tâche se termine par un
avertissement pour chaque dossier concerné, par exemple « /data/nas looks unmounted; nothing was marked missing there » (/data/nas semble non monté ; rien n’y a été marqué comme manquant), « /data/nas is
mounted from 8:1 ext4 /dev/sda1 now, not from 0:52 nfs4 nas:/photos; nothing was marked missing there » (/data/nas est maintenant monté depuis 8:1 ext4 /dev/sda1, et non depuis 0:52 nfs4 nas:/photos ; rien n’y a été marqué comme manquant) ou « /data/nas:
files that could not be read were not marked missing » (/data/nas : les fichiers qui n’ont pas pu être lus n’ont pas été marqués comme manquants). Il s’affiche sur la page de la tâche (**Menu du compte > Mes tâches**), et
pour un administrateur dans le tableau **Journaux du worker** de l’**Administration**. La vérification remarque aussi un partage qui décroche pendant
son exécution : elle interroge à nouveau les montages après avoir examiné les fichiers.

**Supprimer les photos manquantes** fait la même vérification avant chaque lot et conserve les photos d’un tel partage, avec un avertissement
« ... looks unmounted; nothing was removed there » (... semble non monté ; rien n’y a été supprimé). Il conserve aussi une photo dont le fichier principal, ou une copie exacte de celui-ci, est
de retour sur le disque. [Signaler à LibrePhotos des fichiers supprimés](./auto-scan.md#tell-librephotos-about-deleted-files) répond
plutôt par une erreur 409.

LibrePhotos apprend les disques et partages lors de la première vérification des fichiers manquants après la mise à jour vers la 1.8.0. **Assurez-vous que chaque
partage est monté pour la première analyse après la mise à jour.** Un partage qui est hors service à ce moment-là, derrière un dossier qui ne semble pas
vide, est pris tel quel, et seule la **Limite de photos manquantes** le protège. Quand un partage revient sous un autre périphérique
(un partage NFS monté à nouveau, un disque USB branché sur un autre port), LibrePhotos l’apprend à nouveau quand une analyse y retrouve plus
de la moitié des photos qu’il y connaissait déjà (un partage monté à l’intérieur compte pour lui-même). Les fichiers apparus
depuis, ou quelques fichiers qui se trouvent par hasard dans un dossier de point de montage vide, ne comptent pas. Un partage qui n’avait pas encore de photos
prend aussitôt sa nouvelle identité.

Que faire :

- Montez à nouveau le partage et relancez l’analyse. Les photos sont retrouvées là où elles étaient, et rien n’a été perdu.
- Si l’avertissement dit que le partage est monté depuis ailleurs et que c’est bien le même partage monté à nouveau, lancez une
  analyse normale avec lui monté : il est reconnu dès que plus de la moitié des photos qui s’y trouvent sont retrouvées. Si la plupart de ces photos
  ont été supprimées pendant que le partage était hors service, il ne peut pas être reconnu ainsi et reste retenu jusqu’à ce qu’une analyse se lance avec la
  **Limite de photos manquantes** à 100 %.
- Si l’avertissement dit que le partage est monté depuis ailleurs et que c’est vraiment un autre disque maintenant (les photos ont été déplacées
  vers un autre disque au même endroit), réglez la **Limite de photos manquantes** sur 100 %, lancez une analyse, puis remettez la limite.
  Cette analyse accepte le nouveau disque.
- Si le partage est perdu pour de bon et que ses photos doivent aussi disparaître, réglez la **Limite de photos manquantes** sur 100 %, lancez une analyse,
  puis remettez la limite. Cette analyse oublie le partage, ses photos sont donc marquées comme manquantes, et **Supprimer les photos
  manquantes** les supprime ensuite.

Jusqu’à la 1.7.0, le dossier d’analyse n’était vérifié qu’au démarrage de la tâche : un partage qui décrochait pendant la vérification, ou un
partage monté sous le dossier d’analyse, voyait ses photos marquées comme manquantes, et **Supprimer les photos manquantes** les supprimait ensuite.

### Docker et stockage réseau {#common-scenarios-and-solutions}

#### Le disque n’était pas monté au démarrage de LibrePhotos {#scenario-external-drive-not-mounted}

Montez le disque sur l’hôte, puis redémarrez le conteneur LibrePhotos, pour qu’il voie le disque et non le dossier vide
en dessous. Les photos sont retrouvées ; rien n’a été perdu.

#### Les points de montage Docker ont changé {#scenario-changed-docker-mount-points}

Quand les chemins des photos dans le conteneur ne correspondent plus, remontez les photos à l’ancien emplacement, ou déplacez les
photos pour qu’elles correspondent au nouveau point de montage. Redémarrez LibrePhotos et lancez une analyse depuis la page **Bibliothèque**.

#### Vérifier le stockage {#option-2-fix-storage-configuration}

1. Vérifiez que les disques externes sont montés sur l’hôte.
2. Vérifiez les montages de volumes dans votre configuration Docker.
3. Vérifiez que le stockage réseau est accessible.
4. Redémarrez LibrePhotos après une correction.
5. Lancez une analyse depuis la page **Bibliothèque**, pour que LibrePhotos vérifie et relie les fichiers de retour.
