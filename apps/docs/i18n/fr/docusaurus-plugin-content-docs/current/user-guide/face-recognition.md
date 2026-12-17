---
title: "Reconnaissance faciale"
description: "Comment dire qui figure sur vos photos, sur la page Visages"
sidebar_position: 7
---

Cette page explique comment nommer les personnes de vos photos. Parcourir les noms que LibrePhotos suggère est expliqué sous [Vérifier les suggestions de visages](face-suggestions.md), et ce qui se passe en arrière-plan sous [Comment fonctionne la reconnaissance faciale](how-face-recognition-works.md).

## Comment nommer des personnes {#how-naming-works}

<Since version="1.8.0" /> La page **Visages** l’explique une fois, au-dessus des visages ; choisissez **Compris** pour fermer l’explication. **Comment nommer des personnes** dans le menu **⋯** de la page l’affiche de nouveau. Elle est mémorisée dans ce navigateur.

1. Sous **Suggestions**, choisissez **Ajouter un nom** à l’endroit où figure le nom d’un groupe de visages (en haut de la carte du groupe), puis saisissez qui c’est. S’il n’y a pas encore de tel groupe, choisissez l’étiquette d’un visage sous **Pas encore reconnus**. LibrePhotos affiche l’étape qui convient à vos visages.
2. Choisissez **Trouver plus de photos de ces personnes** (**Trouver plus de photos** sur un téléphone). LibrePhotos cherche les mêmes personnes dans toutes vos photos.
3. Parcourez **Suggestions**. Choisissez la coche verte si le nom est correct, ou la croix sinon. Sur un téléphone, touchez d’abord un visage.

## Ouvrir la page Visages {#open-the-face-dashboard}

La page **Visages** est l’endroit où vous nommez, vérifiez et nettoyez les visages.

<Since version="1.6.0" /> Ouvrez-la de l’une de ces façons :

- Dans **Albums** › **Personnes**, cliquez sur le lien de la ligne sous le titre. Il indique **_N_ visages à nommer ou vérifier** tant que des suggestions vous attendent, et **Nommer des personnes** sinon, et il ouvre l’onglet **Suggestions** (restreint au groupe que vous regardez, le cas échéant).
- Sur la page d’une personne, ouvrez le menu **⋮** (**Actions sur la personne**) et choisissez **Vérifier les visages**. La page Visages s’ouvre sur l’onglet **Nommés** avec seulement les visages de cette personne, et une pastille avec son nom dans la barre d’outils ; retirez la pastille pour voir les visages de tout le monde.
- Épinglez-la à la barre latérale : cliquez sur **Personnaliser la barre latérale** sous les pages de la barre latérale et cochez **Visages**. La ligne épinglée indique combien de visages attendent d’être vérifiés.
- Appuyez sur `Ctrl+K` (`Cmd+K` sur macOS) et saisissez « Nommer des personnes ».

Sur un téléphone, Personnes se trouve sous l’onglet **Albums**, en bas de l’écran.

## Nommer un visage {#label-a-face}

Pour nommer un visage, sélectionnez-le et cliquez sur **Indiquer qui c’est…** dans la barre d’outils, ou choisissez **Indiquer qui c’est…** dans le menu **⋮** du visage. Une boîte de dialogue intitulée **Qui est-ce ?** s’affiche : vous pouvez y chercher une personne qui existe déjà ou ajouter une nouvelle personne. Nous voulons ajouter une nouvelle personne : saisissez le nom dans le champ **Nom** sous **Nouvelle personne** et cliquez sur **Ajouter la personne** (le bouton reste désactivé tant que vous n’avez pas saisi un nom qui n’existe pas déjà). Le visage est maintenant associé à la personne.

Au-dessus de la liste des personnes, **Récemment nommés** affiche les dix dernières personnes pour lesquelles vous avez nommé des visages, chacune sous la forme d’un petit visage avec son nom dessous. Cliquez sur l’une d’elles pour nommer les visages comme cette personne sans chercher le nom. La section se masque pendant que vous saisissez un nom. Pendant la saisie, les personnes dont le nom correspond sont listées, celles qui ont le plus de visages d’abord, puis par nom ; sans saisie, la liste est dans l’ordre des noms.

### Le même visage dans une rafale ou un groupe de doublons {#the-same-face-in-a-burst-or-duplicate-group}

<Since version="1.5.0" />

Les images d’une rafale, d’un bracketing d’exposition et les doublons sont des photos distinctes : le même visage est donc trouvé une fois dans chaque image. Quand vous nommez l’un d’eux, LibrePhotos nomme aussi ce visage dans les autres photos de la même [pile de rafale ou de bracketing](./stacks-and-file-variants.md) ou du même [groupe de doublons](./duplicate-detection.md) : le message indique alors, par exemple, « Le même visage sur 4 photos presque identiques porte aussi ce nom », et son bouton **Annuler** les annule toutes.

Seul un visage clairement identique est nommé en même temps : un visage qui n’a pas encore de nom, presque au même endroit sur l’image, et qui ressemble presque exactement au visage que vous avez nommé. Les autres personnes de ces images, les visages que vous avez déjà nommés ou supprimés, et un visage dont vous avez dit que ce n’est pas cette personne (**Ce n’est pas _nom_**) ne sont pas touchés. Une pile manuelle et un groupe de doublons que vous avez écarté comme n’étant pas des doublons ne comptent pas. Envoyer un visage vers « Pas encore reconnus » ne modifie que ce visage.

### Écrire les balises de visages dans vos fichiers {#writing-face-tags-to-your-files}

Par défaut, nommer un visage ne met à jour que la base de données de LibrePhotos : vos fichiers image ne sont pas modifiés.

Si vous activez **Paramètres → Personnes, objets et recherche → Avancé → Écrire les noms des personnes dans vos fichiers photo**, alors chaque fois que vous nommez un visage, LibrePhotos écrit aussi la zone du visage et le nom de la personne dans la photo sous forme de balises de région XMP MWG-RS. Vos données de visages peuvent ainsi être reprises par d’autres gestionnaires de photos comme Lightroom, digiKam et XnView.

L’interrupteur ne prend effet qu’avec **Paramètres → Photos → Avancé → Écrire les modifications dans les fichiers**, qui décide où vont les balises :

- **Enregistrer dans un fichier sidecar** : les régions vont dans le fichier sidecar `.xmp` de la photo ; l’image d’origine reste inchangée.
- **Enregistrer dans le fichier multimédia** : les régions sont écrites dans le fichier image d’origine lui-même.
- **Désactivé** (par défaut) : rien n’est écrit, et l’interrupteur est grisé tant que vous n’avez pas choisi l’une des deux autres options.

## Changer le nom d’un visage {#change-the-label-of-a-face}

Pour attribuer un visage à une autre personne, sélectionnez-le et cliquez sur **Indiquer qui c’est…** dans la barre d’outils, ou choisissez **Indiquer qui c’est…** dans son menu **⋮**. Cherchez la personne voulue et cliquez dessus. Le visage est maintenant associé à la nouvelle personne.

## Nommer un visage depuis la photo elle-même {#name-a-face-from-the-photo-itself}

Vous n’avez pas besoin de passer par la page Visages. Ouvrez une photo et regardez la section **Personnes** de la barre latérale : elle affiche chaque visage trouvé dans cette photo sous forme de petite vignette avec son nom dessous, y compris les visages que rien n’a encore nommés. Survoler une vignette dessine un cadre autour du visage sur la photo, ce qui permet de voir à quel visage correspond la vignette.

Un visage que le regroupement et la classification n’ont associé à personne est affiché comme **Qui est-ce ?**. Cliquez sur la vignette (ou sur **Nommer ce visage** dans son menu **⋮**) pour ouvrir la même boîte de dialogue **Qui est-ce ?** que celle de la page Visages, et choisissez ou créez une personne. Cliquer sur un visage nommé lance la recherche de cette personne. Le menu **⋮** dans le coin de chaque vignette (visible quand vous pointez la vignette, toujours visible sur un écran tactile) contient les actions du visage : **Confirmer comme _nom_** pour un nom que la classification a deviné, **Indiquer qui c’est…** pour choisir une autre personne, **Ce n’est pas _nom_** pour rejeter la proposition, et **Supprimer le visage** pour retirer une détection qui n’est pas du tout un visage. **Supprimer le visage** demande d’abord confirmation, comme sur la page Visages (voir [Supprimer des visages](#delete-faces)).

<Since version="1.8.0" /> Un nom deviné par la classification est précédé d’un point coloré, qui indique le degré de certitude : vert au-dessus de 90 %, orange de 70 à 90 %, rouge en dessous. Pointez le point pour voir le chiffre. Sous un tel nom se trouvent deux boutons : la coche est **Confirmer comme _nom_** et la croix est **Ce n’est pas _nom_**, ce qui permet de répondre à la proposition en un clic sans ouvrir le menu **⋮**. Les deux boutons disparaissent dès le premier clic, de sorte qu’un visage reçoit une seule réponse ; ils reviennent si le serveur la refuse. Le point disparaît une fois les personnes de la photo mises à jour.

Une ligne intitulée **Personne sans nom 1** (ou avec un autre numéro) est un visage que le regroupement a rassemblé avec d’autres qui lui ressemblent, sans que personne n’ait nommé le groupe. Cette étiquette est le nom du groupe, pas celui d’une personne : il n’y a donc rien à confirmer et pas d’entrée **Confirmer comme …** ; nommez un tel visage avec **Indiquer qui c’est…**.

## Ajouter un visage que l’analyse a manqué {#add-a-face-the-scan-missed}

Le détecteur ne trouve pas tous les visages. Une personne tournée de dos, un enfant, un visage derrière un chapeau ou des lunettes de soleil, un visage trop petit ou trop flou : aucun de ceux-ci ne reçoit de fiche de visage, il n’y a donc rien à nommer et la personne n’apparaît jamais sur la photo.

Ouvrez la photo, puis cliquez sur le bouton personne-plus (**Ajouter un visage que l’analyse a manqué**) en haut de la section **Personnes** de la barre latérale. La photo s’assombrit et le pointeur devient un réticule : tracez un cadre autour du visage, et la boîte de dialogue **Qui est-ce ?** s’ouvre pour que vous choisissiez une personne existante ou saisissiez un nouveau nom. Appuyez sur **Échap**, ou utilisez le bouton **Annuler** de la barre latérale, pour quitter sans rien ajouter.

<Since version="1.5.0" /> Le cadre peut être approximatif. Tant que la section **Personnes** indique « Recherche du visage dans votre cadre… », le service de reconnaissance faciale examine seul cette partie de la photo, agrandie, où il trouve des visages trop petits ou trop tournés pour être trouvés dans la photo entière. Le visage trouvé est enregistré avec son propre cadre exact, et avec un encodage comme tout visage détecté, de sorte qu’il est regroupé avec les autres visages de cette personne ; le message indique alors « Le visage a été trouvé dans votre cadre ». Seul un visage dont le centre se trouve dans votre cadre est retenu. S’il n’y a aucun visage dans le cadre, la section indique **Aucun visage trouvé dans le cadre** et propose **Conserver mon cadre** (le visage est enregistré avec votre cadre et le nom que vous avez choisi, comme avant) ou **Redessiner**. Quand le service de reconnaissance faciale est désactivé ou ne répond pas, votre cadre est enregistré tel que vous l’avez tracé.

Quelques points utiles à savoir :

- **Le visage que vous ajoutez compte comme votre propre nommage.** Il est enregistré exactement comme un visage que vous avez nommé sur la page Visages, et la classification s’entraîne dessus : ajouter quelques visages que le détecteur a manqués l’aide donc aussi à reconnaître cette personne ailleurs. Il ne démarre jamais un groupe à lui seul.
- **Il est encodé tout de suite** par le service de reconnaissance faciale. Si ce service n’est pas disponible, le visage est tout de même enregistré avec son nom : la prochaine exécution de **Trouver plus de photos de ces personnes** lui donne un embedding.
- **Vous ne pouvez pas tracer un second visage sur un visage qui existe déjà.** Si le cadre que vous tracez tombe sur un visage déjà enregistré, LibrePhotos le signale et vous demande de nommer ce visage à la place. Un visage que vous avez _supprimé_ ne vous bloque pas : tracer un cadre à cet endroit revient à annuler la suppression.
- **Zoomer et déplacer sont possibles, pivoter ne l’est pas.** Vous pouvez zoomer pour tracer un cadre autour d’un petit visage. Tant que la photo est pivotée, le bouton est désactivé (le cadre ne pourrait pas être aligné de façon fiable avec la photo) : remettez-la d’abord à l’endroit.
- <Since version="1.8.0" /> **Une photo qui change pendant que vous dessinez n’est pas nommée.** Si le fichier a été remplacé, ou si la photo a été pivotée ou retouchée (dans un autre onglet, par exemple) avant l’enregistrement du visage, LibrePhotos indique que l’image a changé. La photo est rechargée ; retracez le cadre sur ce que vous voyez maintenant.
- **La photo doit avoir une miniature.** Les cadres sont mesurés par rapport à la grande miniature de la photo : une photo qui n’a pas encore été entièrement traitée ne peut donc pas recevoir de visage.

Si **Paramètres → Personnes, objets et recherche → Avancé → Écrire les noms des personnes dans vos fichiers photo** est activé, un visage ajouté à la main est écrit dans la photo (ou son fichier sidecar) sous forme de région XMP comme tout autre, de sorte que le travail peut être repris par d’autres gestionnaires de photos.

## Supprimer des visages {#delete-faces}

Il arrive que la reconnaissance faciale trouve un visage qui n’en est pas un. Pour le retirer, sélectionnez le visage et cliquez sur **Supprimer** dans la barre d’outils, ou choisissez **Supprimer le visage** dans le menu ⋮ du visage ; une boîte de dialogue de confirmation s’affiche d’abord. Le visage est alors masqué partout dans LibrePhotos : il disparaît de la page Visages, de la liste des visages de la personne et de la liste des visages de la photo, et il n’est plus utilisé pour l’entraînement, le regroupement ni la classification. Notez que masquer un visage ne libère pas d’espace disque : l’image recadrée du visage et son embedding sont conservés, afin que la même zone ne soit pas détectée de nouveau lors d’une analyse ultérieure, et que le visage puisse être [restauré](#restore-deleted-faces).

Si **Écrire les noms des personnes dans vos fichiers photo** est activé, supprimer des visages les retire aussi des fichiers : les régions de visages de chaque photo concernée sont réécrites à partir des visages qui lui restent, dans une tâche en arrière-plan, et le nom de la personne supprimée est retiré des mots-clés de la photo. Supprimer le dernier visage d’une photo efface ses régions, y compris celles qu’un autre gestionnaire de photos comme digiKam a écrites et que LibrePhotos a importées : le fichier multimédia perd `XMP-mwg-rs:RegionInfo`, et avec **Enregistrer dans un fichier sidecar**, le fichier sidecar reçoit une liste de régions vide, qui masque les régions encore stockées dans l’original. Un nom que vous avez aussi ajouté à la photo comme balise reste un mot-clé. Seules les régions XMP MWG sont modifiées : les régions Microsoft Photo (`XMP-MP:RegionInfo`) et les entrées `People/…` de digiKam dans `XMP-digiKam:TagsList` restent dans le fichier.

Un visage enregistré deux fois sur la même photo (deux cadres qui se chevauchent, par exemple issus d’une ancienne analyse et de régions de visages lues dans le fichier) peut être nettoyé pour toute l’instance par un administrateur avec [Supprimer les visages en double](./job-system.md#remove-duplicate-faces).

## Annuler une action sur un visage {#undo-a-face-action}

<Since version="1.4.0" />

Le message qui confirme une suppression, un nommage (**Indiquer qui c’est…**, **Confirmer comme _nom_**, **Confirmer _N_**, **Confirmer les _N_**) ou une mauvaise correspondance (**Ce n’est pas _nom_**, **Pas cette personne**) comporte un bouton **Annuler**. <Since version="1.8.0" /> Il en va de même pour `C` et `X` et les réponses dans la visionneuse de photos. Il reste affiché 8 secondes, plus longtemps tant que vous le pointez. Annuler remet les visages exactement comme ils étaient : les visages supprimés reviennent à leur personne, et les visages nommés retournent à l’onglet d’où ils venaient, avec la suggestion qu’ils avaient (un visage que vous avez confirmé sur l’onglet Suggestions redevient une suggestion sur l’onglet Suggestions). Quand vous agissez sur plusieurs visages l’un après l’autre, le message les additionne, et son bouton Annuler les annule tous.

<Since version="1.8.0" /> Les 8 secondes repartent à zéro à chaque visage que le message ajoute, et le message reste affiché tant que son bouton **Annuler** a le focus clavier. Annuler ne touche pas un visage que vous (ou quelqu’un dans un autre onglet) avez nommé de nouveau depuis : quand vous nommez cinq visages comme Anna, corrigez l’un d’eux en Ben, puis annulez Anna, Ben garde son visage, et un message indique « 1 visage a été nommé de nouveau entre-temps et reste tel quel ». Quand l’un des visages ne peut pas être remis, LibrePhotos le signale et remet quand même les autres.

### Restaurer des visages supprimés {#restore-deleted-faces}

L’onglet **Supprimés** liste tous les visages que vous avez supprimés, regroupés par la personne qu’avait chaque visage ; les visages supprimés qui n’avaient pas de personne sont sous « Pas encore reconnus ». Pour récupérer des visages :

- sélectionnez-les et cliquez sur **Restaurer _N_ visages** dans la barre d’outils,
- cliquez sur le bouton de restauration à côté du nom d’une personne pour restaurer tous ses visages, ou
- pointez un visage et cliquez sur son bouton **Restaurer le visage**.

Un visage restauré retourne à sa personne (ou aux visages inconnus), compte de nouveau pour cette personne et est trouvé par la recherche sous son nom. Si **Écrire les noms des personnes dans vos fichiers photo** est activé, la région du visage et le nom de la personne sont de nouveau écrits dans la photo.

## Réanalyser les visages {#re-scan-faces}

Réanalyser les visages parcourt de nouveau toutes vos photos et ajoute tout visage trouvé qui n’a pas encore de fiche. Cela prend du temps, car il faut examiner de nouveau toutes les photos.

<Since version="1.7.0" /> Une analyse de visages traite vos photos par lots de 64, de sorte que plusieurs tâches de fond peuvent les examiner en même temps. Quand le dernier lot est terminé, **Générer les embeddings de visages** puis **Rechercher les visages similaires** s’exécutent une fois, et seulement si aucune tâche de ce type n’est déjà en file d’attente ou en cours pour vous. Si vous annulez l’analyse, ou si elle échoue parce que le service de visages est injoignable, aucune des deux ne s’exécute.

<Since version="1.4.0" /> Chaque analyse de visages, celle qui suit une analyse de photos comme Réanalyser les visages, donne d’abord une nouvelle miniature à chaque visage dont la miniature manque, découpée dans la photo où le visage a été trouvé. Un visage dont la photo n’a pas de miniature garde l’icône de personne grise jusqu’à ce que la photo en ait une.

<Since version="1.9.0" /> Un visage que Réanalyser les visages retrouve reçoit la confiance du détecteur du modèle de reconnaissance faciale actuel, même si un modèle précédent lui en avait donné une. Voir [Qualité des visages](how-face-recognition-works.md#face-quality).

:::note
Une réanalyse ne ramène pas les visages que vous avez retirés avec l’action de suppression de visage. Supprimer un visage le marque comme supprimé mais conserve sa région dans les enregistrements, et la réanalyse ignore tout visage nouvellement détecté qui chevauche un enregistrement existant, y compris les supprimés. Pour récupérer un visage supprimé, restaurez-le depuis l’onglet **Supprimés** (voir [Restaurer des visages supprimés](#restore-deleted-faces)).
:::

### Détecter de nouveau les visages de quelques photos ou d’un dossier {#detect-faces-again-in-some-photos-or-a-folder}

<Since version="1.4.0" />

Réanalyser les visages sur la page Bibliothèque examine chaque photo, ce qui prend des heures sur une grande bibliothèque. Pour n’examiner que quelques photos ou un seul dossier :

- **Quelques photos** : sélectionnez-les, ouvrez le menu **⋮** (Actions sur les photos) et choisissez **Détecter à nouveau les visages** dans le groupe **Fichiers** (jusqu’à 1 000 photos). Dans la visionneuse de photos, il se trouve dans le menu **⋮**, après les boutons de rotation, et sur la page d’une photo sous **Plus**.
- **Un dossier** : sur la page du dossier (ouvrez-le depuis **Dossiers**), ouvrez le menu **⋮** (Actions sur le dossier) et choisissez **Détecter à nouveau les visages dans ce dossier**. Cela couvre le dossier et ses sous-dossiers et demande d’abord confirmation, en indiquant combien de photos cela représente.

<Since version="1.5.0" /> Pour une seule photo (depuis la visionneuse de photos ou la page de la photo), la section **Personnes** de la photo suit l’analyse : elle indique « Recherche de visages en cours… » pendant l’analyse, puis marque les visages trouvés avec **Nouveau**, ou indique **Aucun nouveau visage trouvé**. L’analyse utilise le même détecteur qu’avant : un visage qu’il a manqué reste manqué. Utilisez alors **Dessiner le visage** pour tracer un cadre autour de lui (voir [Ajouter un visage que l’analyse a manqué](#add-a-face-the-scan-missed)).

Cela fonctionne comme Réanalyser les visages pour ces photos : les visages déjà trouvés et nommés restent tels quels, et un visage que vous avez supprimé n’est pas retrouvé ; restaurez-le plutôt depuis l’onglet **Supprimés**. Les autres photos ne sont pas touchées, et la prochaine analyse de visages après une analyse de photos examine toujours chaque photo dont les visages n’ont pas encore été cherchés. Seules vos propres photos peuvent être analysées, et un dossier doit se trouver dans votre répertoire d’analyse ou votre dossier d’envoi.

<Since version="1.8.0" /> Pivoter une photo déplace aussi les cadres des visages.

## Marche à suivre {#workflow}

Une fois la première analyse terminée, allez sur la page Visages. Nommez quelques visages par personne. Choisissez ensuite **Trouver plus de photos de ces personnes**. Vérifiez les suggestions, confirmez les bonnes, puis choisissez-le de nouveau. Vous obtiendrez les meilleurs résultats si toutes les personnes présentes sur les photos sont connues et si chaque nom a au moins quelques visages.

## Versions précédentes {#earlier-versions}

Comment les anciennes versions différaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.7.0**

- [Nommer un visage depuis la photo elle-même](#name-a-face-from-the-photo-itself) : le point qui indique le degré de certitude d’une proposition se trouvait dans le coin du visage où se trouve le menu **⋮**, et un clic à côté du **⋮** lançait la recherche de la personne.
- [Ajouter un visage que l’analyse a manqué](#add-a-face-the-scan-missed) : quand la photo avait été pivotée pendant votre saisie, le nom était enregistré à l’emplacement de l’ancienne image.
- [Annuler une action sur un visage](#undo-a-face-action) : les 8 secondes comptaient à partir du premier visage, Annuler remplaçait aussi les noms plus récents, et il s’arrêtait au premier visage en échec.
- [Détecter de nouveau les visages de quelques photos ou d’un dossier](#detect-faces-again-in-some-photos-or-a-folder) : les cadres des visages restaient là où ils étaient avant une rotation, si bien que sur une photo pivotée d’un quart de tour, ils étaient dessinés à côté des visages. La mise à jour ne les déplace pas : **Réanalyser les visages** retrouve le visage à sa place, et vous pouvez supprimer le cadre à côté.

**Jusqu’à la 1.6.0**

- [Réanalyser les visages](#re-scan-faces) : une seule tâche examinait chaque photo à tour de rôle.

**Jusqu’à la 1.5.x**

- [Ouvrir la page Visages](#open-the-face-dashboard) : la page Visages s’ouvrait avec **Gérer les visages** dans le menu de la page Personnes.

**Jusqu’à la 1.4.0**

- [Nommer un visage](#label-a-face) : pendant la saisie d’un nom, les correspondances restaient dans l’ordre des noms.
- [Ajouter un visage que l’analyse a manqué](#add-a-face-the-scan-missed) : le cadre que vous aviez tracé était enregistré tel quel.
- [Supprimer des visages](#delete-faces) : les visages supprimés étaient encore regroupés, si bien qu’un tableau ou un motif supprimé pouvait encore fusionner ou séparer les groupes de vrais visages.

**Jusqu’à la 1.3.0**

- [Écrire les balises de visages dans vos fichiers](#writing-face-tags-to-your-files) : les balises de visages étaient écrites dans le fichier image d’origine alors que la synchronisation était sur **Désactivé**. Si l’interrupteur était activé avec la synchronisation sur **Désactivé**, vos originaux portent peut-être déjà des régions de visages et des noms de personnes ; LibrePhotos ne les supprime pas.
- [Supprimer des visages](#delete-faces) : supprimer un visage laissait sa région et son nom dans le fichier.

### Les noms jusqu’à la 1.7.0 {#the-names-up-to-170}

<Since version="1.8.0" /> La page dit ce qu’elle fait avec des mots de tous les jours. Seuls les mots ont changé : vos noms, suggestions et visages supprimés sont toujours là, et les liens vers la page fonctionnent toujours.

| Jusqu’à la 1.7.0 | Maintenant |
| ----------- | --- |
| Inférés | Suggestions |
| Inconnus, Unknown - Other | Pas encore reconnus |
| Étiquetés | Nommés |
| Unknown 001 | Personne sans nom 1 |
| Entraîner les visages | Trouver plus de photos de ces personnes |
| Étiqueter les visages, Étiqueter comme… | Qui est-ce ?, Indiquer qui c’est… |
| Clusters, Classifications (dans Filtrer) | Tout le monde, Personnes que vous avez nommées |
| Confiance (dans Filtrer) | Certitude minimale |
| Clusters de visages (dans Statistiques) | Visages similaires |
