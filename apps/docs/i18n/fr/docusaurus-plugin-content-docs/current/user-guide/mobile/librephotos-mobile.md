---
title: "LibrePhotos Mobile"
description: "Essayez l’application mobile LibrePhotos conçue pour fonctionner hors ligne (pas encore publiée, à lancer depuis les sources) : première connexion, navigation hors ligne, sauvegarde de la pellicule, état de la synchronisation, souvenirs et cible de partage."
sidebar_position: 3
---

**LibrePhotos Mobile** est l’application officielle. Elle conserve une copie locale de
votre bibliothèque sur l’appareil : vous pouvez donc parcourir vos photos, albums et personnes
sans aucune connexion. Le réseau ne sert qu’à mettre l’application à jour par rapport au
serveur et à sauvegarder les nouvelles photos de votre téléphone.

Elle fonctionne sur Android et iOS.

:::caution Pas encore publiée
LibrePhotos Mobile n’a encore été publiée nulle part : il n’y a aucune version sur
Google Play Store, l’App Store, F-Droid ou TestFlight, ni de `.apk` sur
la page des versions de GitHub. D’ici là, la seule façon de l’utiliser est de la lancer depuis
le code source, comme décrit ci-dessous. Si vous voulez une application que vous pouvez installer depuis un
store dès aujourd’hui, voir [UhuruPhotos](./index.md#uhuruphotos).
:::

## Essayer l’application {#trying-the-app}

L’application se trouve dans
[`apps/mobile/`](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile)
du dépôt LibrePhotos. Pour la lancer, il vous faut un ordinateur avec
[Node.js](https://nodejs.org/) 24 et une copie du dépôt :

```bash
git clone https://github.com/LibrePhotos/librephotos.git
cd librephotos
npm ci            # installs the app and the shared API client
cd apps/mobile
```

Choisissez ensuite l’une des deux façons de la mettre sur votre téléphone :

- **Expo Go (le plus rapide).** Installez l’application gratuite [Expo Go](https://expo.dev/go)
  sur votre téléphone, lancez `npx expo start --go` sur l’ordinateur, et scannez le QR
  code qu’il affiche. Le téléphone doit atteindre l’ordinateur par le réseau, et
  Expo Go charge l’application depuis celui-ci : laissez donc `expo start` tourner pendant que vous utilisez
  l’application. Cela fonctionne sur Android et sur iPhone.
- **Version de développement (plus proche d’une vraie installation).** Sur Android, avec
  Android Studio et un téléphone connecté en USB (ou un émulateur), lancez
  `npx expo run:android`. Cela construit l’application et l’installe sur l’appareil sous le nom
  **LibrePhotos**. La sauvegarde en arrière-plan et la cible de partage fonctionnent mieux dans une
  version de développement. Sur iOS, une version de développement exige un Mac avec Xcode et un
  compte Apple Developer payant.

Le [guide du développeur](../../development/contribution/mobile/index.md) et le
[README de l’application](https://github.com/LibrePhotos/librephotos/tree/dev/apps/mobile#readme)
détaillent la mise en place. Vos problèmes et retours sont les bienvenus sur le
[suivi des tickets](https://github.com/LibrePhotos/librephotos/issues) avec l’étiquette
`mobile`.

## Première connexion {#first-login}

Quand vous ouvrez l’application pour la première fois, on vous demande d’abord l’**adresse de votre serveur**
avant toute autre chose : c’est une application auto-hébergée, elle doit donc savoir où se trouve votre
LibrePhotos.

1. Dans le champ **URL du serveur**, saisissez la même adresse que celle que vous utilisez pour atteindre LibrePhotos
   dans un navigateur, par exemple `photos.example.com` ou `192.168.1.10:3000`. Le
   protocole est facultatif.
2. Attendez que la vérification de la connexion réussisse.
3. Connectez-vous avec votre **nom d’utilisateur et mot de passe** LibrePhotos.

<Since version="1.9.0" /> Après une première connexion, le champ **URL du serveur**
commence par l’adresse que l’application a utilisée en dernier, même après une déconnexion. Le bouton en forme d’œil
à côté du mot de passe affiche ce que vous avez saisi, et le masque de nouveau.

<Since version="1.9.0" /> Quand votre serveur propose l’[authentification unique](../settings/single-sign-on.md#mobile-app),
ses boutons apparaissent sous **Se connecter** dès que l’adresse du serveur est saisie. Un bouton ouvre votre fournisseur
d’identité dans un navigateur à l’intérieur de l’application ; après votre connexion là-bas, le navigateur se ferme et l’application est connectée.
Si le fournisseur ou le serveur refuse, l’application en donne la raison, avec les mêmes messages que sur le web. Si le
navigateur a été fermé avant la fin de la connexion, l’application affiche sa propre adresse : quand le navigateur a affiché
une erreur, votre administrateur doit d’abord autoriser cette adresse.

<Since version="1.9.0" /> **Mot de passe oublié ?** sous **Se connecter** demande à votre serveur d’envoyer par e-mail un lien
de réinitialisation à l’adresse que vous saisissez. Sans e-mail, la personne qui gère LibrePhotos peut définir un nouveau mot de passe.

<Since version="1.9.0" /> Quand la connexion échoue, l’application indique si le nom ou le mot de passe était incorrect,
si aucun serveur LibrePhotos ne répond à cette adresse, ou si le serveur n’a pas pu être joint.
Le formulaire de connexion défile au-dessus du clavier.

<Since version="1.9.0" /> **Changer le mot de passe** dans la carte **Compte** des paramètres de l’application demande d’abord votre mot de passe actuel, puis le nouveau, et reconnecte l’application avec le nouveau mot de passe ; l’application attend, pour tout le reste, d’y être parvenue, pendant une minute au plus. Vos autres appareils et navigateurs sont déconnectés. Si la nouvelle connexion échoue, l’application indique que le mot de passe a changé et vous demande de vous connecter. Se déconnecter pendant que le changement est encore en cours vous déconnecte pour de bon : l’application ne se reconnecte pas ensuite d’elle-même.

Votre identifiant est stocké de façon sécurisée sur l’appareil. Après la première connexion, l’application
commence à télécharger une copie de votre bibliothèque en arrière-plan (voir
[Mode hors ligne](#offline-mode)).

<Since version="1.8.0" /> **Se déconnecter** retire cette copie du téléphone, avec
les modifications faites hors ligne qui n’ont pas encore été envoyées, la file de sauvegarde et les
miniatures en cache. Cela fonctionne aussi hors ligne : l’application indique alors que le serveur n’a pas pu être
prévenu, et la connexion reste valide sur le serveur jusqu’à son expiration. Si l’application est
fermée en pleine déconnexion, elle termine la déconnexion au prochain démarrage,
et prévient alors le serveur ; si le serveur est injoignable, l’écran de connexion l’indique.
Si quelque chose n’a pas pu être retiré du téléphone, l’écran de connexion l’indique : soit
l’application réessaie au démarrage, soit, quand le téléphone n’a même pas pu enregistrer la
déconnexion, elle vous demande de vous connecter puis de vous déconnecter de nouveau. Si l’application ne peut pas ouvrir ses données
sur le téléphone (par exemple quand le stockage est plein), elle affiche un message avec
**Réessayer** au lieu de charger indéfiniment.
Se connecter à un autre compte ou à un autre serveur repart d’une copie vide, avec la
sauvegarde désactivée jusqu’à ce que vous l’activiez pour ce compte. Quand le serveur met fin à votre
session (après 7 jours, ou quand le jeton d’actualisation a été révoqué), la copie reste pour
votre prochaine connexion, ainsi que les modifications faites hors ligne qui n’ont pas encore été envoyées :
elles sont envoyées dès que vous vous reconnectez au même compte. Un serveur qui redémarre ou qui est injoignable ne vous déconnecte
plus.

## Mode hors ligne {#offline-mode}

Après la première synchronisation, l’application garde un **miroir local** de votre bibliothèque
(photos, albums, personnes et éléments partagés) avec les miniatures de la grille. Vous
pouvez donc ouvrir l’application en mode avion et quand même :

- parcourir toute la chronologie et faire défiler la miniature de chaque photo,
- ouvrir les albums, personnes, lieux, objets et tags,
- mettre en favori, masquer, mettre à la corbeille ou restaurer, noter, légender, et ajouter ou retirer des photos
  d’albums.

Les modifications faites hors ligne sont enregistrées immédiatement et **mises en file d’attente**. La prochaine fois que l’
application est en ligne, elle les envoie automatiquement au serveur. Une note en étoiles est
écrite dans le fichier de la photo ou son fichier annexe XMP quand
[Écrire les modifications dans les fichiers](../exif-data.md#what-librephotos-writes) est activé, comme pour un favori
défini sur le web.

<Since version="1.8.0" /> L’application envoie les modifications en file d’attente dans l’ordre où vous les avez faites,
de sorte que la dernière modification faite sur une photo est celle que le serveur conserve. Elle
réessaie tant que le téléphone est hors ligne ou que le serveur est arrêté ou en cours de
mise à jour, et attend aussi longtemps que le serveur le demande. Une modification que le serveur refuse
est abandonnée avec un message, et la photo affiche de nouveau ce que détient le serveur. Une
modification qui échoue huit fois de suite sur le serveur reste sur le téléphone :
**État de la synchronisation** indique alors combien de modifications n’ont pas pu être envoyées, avec **Réessayer** et
**Abandonner**. Réessayer les tente encore une fois (l’application le fait aussi à chaque
démarrage), et Abandonner les supprime et affiche ce que détient le serveur. D’ici là, une
modification ultérieure de la même photo, du même album ou de la même personne attend derrière elles ; vos autres modifications sont quand même envoyées. Une synchronisation qui tourne pendant que vous modifiez n’annule
plus la modification sur le téléphone : photos, légendes, albums et noms
de personnes gardent votre modification tant que le serveur ne l’a pas. Quand le téléphone était hors ligne,
l’application envoie ce qui attend au plus environ 15 secondes après le retour de la connexion,
tant qu’elle reste ouverte. Ajouter des photos à un album n’envoie que les photos : un
nouveau titre donné à l’album sur le web est donc conservé.

:::note[Notes en étoiles <Since version="1.3.0" />]
Avant ce correctif, une note en étoiles définie dans l’application s’affichait sur le téléphone mais n’arrivait jamais
au serveur. Enregistrer les notes exige une version de l’application qui inclut le
correctif et un serveur plus récent que la 1.2.1 (1.3.0 ou plus) ; un serveur plus ancien rejette la
note et l’application affiche une erreur. Les notes définies avant le correctif n’existent que sur
ce téléphone : définissez-les de nouveau une fois les deux mis à jour.
:::

Les originaux en pleine résolution sont récupérés à la demande quand vous ouvrez une photo : afficher
un original exige donc encore une connexion, sauf si c’est une photo déjà présente sur
votre appareil.

<Since version="1.8.0" /> Faire pivoter une photo exige une connexion. Si la réponse
à une rotation est perdue et que vous faites pivoter de nouveau la photo, ou si la photo a été tournée
sur un autre appareil depuis que vous l’avez ouverte, l’application ne la tourne pas une seconde fois :
elle indique que la photo a déjà été tournée ou modifiée et l’affiche telle qu’elle est sur le
serveur. Jusqu’à la 1.7.0, le second essai tournait la photo de 180°.

<Since version="1.8.0" /> Les miniatures de la grille restent dans la taille de cache définie dans
les paramètres, et quand le cache est plein, l’application supprime les miniatures que vous n’avez pas
regardées depuis le plus longtemps. **Vider le cache** dans les paramètres supprime les
fichiers de miniatures du téléphone, pas seulement la liste que l’application en tient, et attend
une miniature en cours d’enregistrement à ce moment. Une miniature dont l’enregistrement ou la suppression a été interrompu
par l’arrêt de l’application est nettoyée à la prochaine synchronisation : aucune
vignette de la grille ne reste vide, et une mise à jour de l’application conserve le cache.

## Dans la visionneuse de photos {#viewer-extras}

<Since version="1.8.0" /> Pendant que vous modifiez une légende, **Suggérer une légende** demande
au serveur de décrire la photo ; la suggestion s’affiche ensuite sous le champ de texte
et un toucher la place dedans. Le bouton n’est là que sur vos propres photos et quand la légende
d’image est activée sur votre serveur, et il exige une connexion. Les légendes des photos
que d’autres personnes partagent avec vous ne peuvent pas être modifiées.

<Since version="1.8.0" /> Une photo à vous qui contient du texte reçoit un bouton de texte dans
la barre du haut. Il marque chaque morceau de texte sur la photo, y compris quand vous zoomez ; toucher
un morceau le copie. **Tout afficher** liste tout le texte de la photo, pour en sélectionner une partie
ou tout copier. C’est le texte que la [reconnaissance
de texte](../text-recognition.md#selecting-text-in-the-photo-viewer) a trouvé sur
le serveur, le même que celui que **Sélectionner le texte de la photo** affiche dans l’application web.

<Since version="1.8.0" /> Une photo animée reçoit un bouton **Lire la photo animée** dans
la barre du haut, qui lit sa vidéo une fois. Garder un doigt appuyé sur la photo la lit aussi longtemps que
vous appuyez. La vidéo vient du serveur : il faut donc une connexion.

<Since version="1.8.0" /> Pour une photo que vous avez modifiée sur le web, **Plus** propose
**Enregistrer la version modifiée sur l’appareil** et **Enregistrer l’original sur l’appareil** au lieu d’un seul
**Enregistrer sur l’appareil**. Tant que l’image modifiée est en cours de création, sa ligne
l’indique.

<Since version="1.9.0" /> La barre du haut affiche la date courte, avec l’heure en dessous.
**Plus** → **Diaporama** passe à la photo suivante toutes les 4 secondes ; touchez la
photo pour arrêter. Les menus et le panneau d’informations sont sombres, comme la visionneuse.

<Since version="1.9.0" /> Quand le panneau d’informations est ouvert, la photo remonte pour
rester visible au-dessus, et la date ne s’affiche que dans le panneau. **Modifier** dans la
barre d’actions fait pivoter une photo ; la date, le lieu et les tags se modifient depuis le
panneau d’informations.

## Recherche {#search}

<Since version="1.8.0" /> **Filtres** sous le champ de recherche ouvre une feuille
avec les mêmes filtres que la recherche du web : le type (photos, vidéos ou RAW),
la date de prise de vue (cette année, l’an dernier, les 12 derniers mois, ou un jour de début
et de fin), les personnes, une note minimale en étoiles, le fabricant, le modèle et l’objectif
de l’appareil que votre serveur suggère, et si la photo a un lieu. Les filtres s’appliquent
aussitôt et s’affichent en pastilles sous le champ de recherche ; touchez la croix d’une pastille pour
la retirer. Quand des filtres sont définis, le champ de recherche peut rester vide.

À côté de **Filtres**, un bouton indique l’ordre actuel, par exemple **Plus récentes
d’abord**. Le toucher ouvre **Trier par** : plus récentes ou plus anciennes d’abord, ou plus grandes ou
plus petites d’abord. Une recherche par le sens et une recherche de photos semblables proposent aussi
**Meilleure correspondance**, leur choix par défaut. Hors ligne, seuls les ordres plus récentes et plus anciennes d’abord s’appliquent,
et le bouton indique l’ordre des résultats hors ligne.

**Trouver des photos similaires** dans la feuille **Plus** de la visionneuse ouvre la recherche avec les
photos qui ressemblent le plus à celle que vous regardez. Il faut une connexion,
et une photo qui n’est que sur votre téléphone ne le propose pas.

Tant que le serveur lit ou reconnaît encore vos photos, la recherche l’indique
au-dessus des résultats et recherche de nouveau une fois terminé. Quand le serveur doit d’abord
télécharger ce dont il a besoin pour reconnaître les photos, l’avis propose de lancer ce
téléchargement.

En ligne, appuyez longuement sur un résultat pour le sélectionner, puis touchez d’autres résultats pour agir
dessus ensemble, comme dans la chronologie.

Hors ligne, l’application recherche dans sa copie locale par lieu et par date. Parmi les filtres,
seuls le type (photos ou vidéos) et la date de prise de vue s’y appliquent ; les autres
sont grisés avec « Nécessite une connexion », et une recherche par filtres seuls attend
une connexion.

<Since version="1.9.0" /> Avant que vous saisissiez quoi que ce soit, la recherche affiche vos recherches récentes,
**Filtres** et des raccourcis vers **Favoris**, **Vidéos**, **Ajoutées récemment** et
**Lieux**, puis vos personnes, tags, lieux et objets à toucher. Les résultats commencent juste
sous le champ de recherche. Quand rien ne correspond, un seul message l’indique, avec **Effacer les
filtres** quand des filtres sont définis, ou sinon quelques-unes de vos personnes et de vos tags à essayer
à la place. Pendant le chargement des résultats, des vignettes grises tiennent lieu de photos.

## Sélection de photos et vues de la bibliothèque {#selecting-and-views}

<Since version="1.8.0" /> **Collections** → **Plus** propose deux vues de plus :
**Sans lieu** liste vos photos sans position GPS, et **Dans aucun album** liste vos photos qui ne sont
dans aucun de vos propres albums. Un album que quelqu’un a partagé avec vous ne compte pas, et les photos que d’autres utilisateurs
partagent avec vous ne sont pas listées. Les deux vues sont lues dans la copie du téléphone : elles fonctionnent donc
hors ligne. Les vignettes de la grille affichent une petite étoile sur vos favoris.

<Since version="1.8.0" /> Appuyez longuement sur une photo pour commencer à sélectionner. Dans une vue
de **Collections** (favoris, corbeille, sans lieu et les autres),
**Tout sélectionner** à côté de **Annuler** sélectionne toutes les photos de la vue. **Plus**
dans la barre de sélection propose maintenant aussi :

- **Ajouter un tag** : saisissez un tag ou choisissez l’un des vôtres ; un nouveau nom crée le tag.
- **Marquer comme photo**, **Marquer comme capture d’écran**, **Marquer comme document** : corrige
  une mauvaise catégorie automatique, comme sur le web. Les nouvelles analyses conservent votre choix.
- **Rendre publique** et **Rendre privée** : les photos apparaissent dans votre galerie publique, ou la quittent.

Ces actions s’adressent directement au serveur : elles exigent une connexion et sont grisées
hors ligne. Elles ne sont pas proposées dans la **Corbeille** ni quand aucune des
photos sélectionnées n’est à vous, et seules vos propres photos changent. Une grande sélection est
envoyée par paquets de 5 000 photos ; si une partie échoue, un message indique combien de photos
n’ont pas été modifiées. Le téléphone affiche le résultat après la synchronisation qui suit. Dans les informations de la photo, la ligne sous la date indique si une
photo à vous est une photo, une capture d’écran ou un document ; touchez-la pour la changer.

<Since version="1.8.0" /> **Plus** dans la barre de sélection change aussi la date
et le lieu des photos sélectionnées, comme sur le web :

- **Définir la date et l’heure** leur donne à toutes la date et l’heure que vous choisissez.
- **Décaler la date et l’heure** les déplace **Plus tôt** ou **Plus tard** du nombre de jours,
  d’heures et de minutes que vous saisissez, pour un appareil dont l’horloge était fausse. Les photos
  sans date restent telles quelles, et un message indique combien.
- **Définir le lieu** recherche un lieu par son nom et le donne à toutes, y compris aux photos qui avaient déjà un lieu.

Comme les actions ci-dessus, elles exigent une connexion et ne changent que vos propres
photos.

<Since version="1.8.0" /> La vue **Corbeille** a deux boutons en haut :
**Tout restaurer**, qui fonctionne aussi hors ligne (la modification est mise en file d’attente comme toute
restauration), et **Vider la corbeille**, qui exige une connexion. Les deux demandent d’abord confirmation.
**Vider la corbeille** demande confirmation avec le nombre de photos de votre corbeille sur le serveur,
qui peut différer de celui du téléphone quand des photos ont été mises à la corbeille sur le web
depuis la dernière synchronisation. Vider la corbeille supprime toutes les photos de votre corbeille sur
le serveur, fichiers compris, et ne peut pas être annulé. Tant que des photos que vous avez mises à la corbeille ou
sorties de la corbeille sur le téléphone attendent encore d’être envoyées, **Vider la corbeille** l’indique et
ne fait rien, de sorte qu’une photo que vous avez restaurée n’est jamais supprimée. Si une telle modification
n’a pas pu être envoyée du tout, l’application propose **Ouvrir l’état de la synchronisation**, où vous pouvez réessayer
ou abandonner. Tant que la vue **Corbeille**
reste ouverte, l’application suit la tâche et indique comment elle s’est passée : combien de photos
ont été supprimées, et lesquelles restent dans la corbeille parce que leur disque n’est pas connecté
ou que leurs fichiers ne sont pas reconnus. Si elle perd la trace de la tâche, elle l’indique.
Elle synchronise ensuite, et les photos supprimées quittent
le téléphone. Si vous quittez la vue avant, elles partent à la synchronisation suivante.

<Since version="1.9.0" /> Les photos gardent leur propre forme dans toutes les grilles, comme sur le
web : les photos en paysage et en portrait se placent côte à côte sur des lignes qui remplissent la largeur
de l’écran, au lieu d’être découpées en carrés. Pincez la chronologie avec deux
doigts pour des photos plus grandes ou plus petites ; elle reste sur les photos que vous regardiez.
Tant qu’une photo n’est pas chargée, sa vignette affiche un aperçu flou de celle-ci, y compris hors ligne.

<Since version="1.9.0" /> Le haut de l’onglet **Photos** indique combien de photos
contient la chronologie. Les jours qui n’ont qu’une photo ou deux partagent une ligne, chacun avec sa propre
date. **Favoris**, **Vidéos** et **Ajoutées récemment** sont regroupés par jour
(**Ajoutées récemment** par jour d’ajout), et **Vidéos** et **Ajoutées
récemment** ont un bouton pour afficher les plus anciennes d’abord. Chaque vue affiche son total sous
son nom. Les vignettes de vidéos affichent leur durée dans le coin du haut. Pendant la sélection, le
total et **Tout sélectionner** se placent en haut et les actions sur une ligne en bas.

<Since version="1.9.0" /> Les photos sans date terminent l’onglet **Photos** sous
**Sans horodatage**, et le total en haut les inclut (« 219 photos · 18
jours »). La barre d’onglets se masque pendant la sélection. Une photo pour laquelle le serveur n’a pas de miniature
affiche une vignette grise avec une icône.

## Personnes et visages {#people-and-faces}

<Since version="1.9.0" /> La page **Personnes** liste toutes les personnes que l’application connaît,
celles qui ont le plus de visages en premier. Le bouton de tri les ordonne par nom ou par nombre de visages.
Appuyez longuement sur une personne pour la renommer, la fusionner avec une autre personne ou
la supprimer ; fusionner et supprimer exigent une connexion. Le bouton des visages à côté du
bouton de tri ouvre le marquage des visages et indique combien de visages suggérés attendent
une vérification.

La page d’une personne affiche sa date de naissance et son âge sous le nombre de photos, qui
compte des photos, comme sur le web. Touchez la
ligne, ou utilisez **Ajouter une date de naissance** dans le menu de la personne, pour la définir ; le menu peut
aussi la modifier ou la retirer. **Vérifier les visages** dans le même menu ouvre les visages de cette personne
dans l’onglet **Nommés**.

Si vous renommez une personne avec un nom qu’une autre de vos personnes porte déjà, le
serveur refuse le renommage. L’application indique que le nom est déjà utilisé et réaffiche
l’ancien nom de la personne ; fusionnez plutôt les deux personnes.

<Since version="1.9.0" /> Les [groupes de personnes](../albums.md#groups-of-people) sont
les mêmes que sur le web. Dès que vous en avez un, la page **Personnes** affiche une rangée
au-dessus des personnes : **Tous** et une entrée par groupe, chacune avec le nombre de
ses personnes. Touchez-en une pour n’afficher que ses personnes. Le bouton des personnes dans l’en-tête
ouvre **Gérer les groupes**, qui crée un nouveau groupe, et renomme ou supprime un groupe
quand vous le touchez. Supprimer un groupe demande d’abord confirmation et conserve ses personnes. Appuyez
longuement sur une personne, ou ouvrez **⋯** sur sa page, et choisissez **Groupes…** pour cocher les
groupes dont elle fait partie : chaque case cochée est enregistrée aussitôt, et **Nouveau groupe** crée un groupe
avec la personne dedans.

<Since version="1.9.0" /> **Partager…** dans le menu **⋯** d’une personne
[partage la personne](../sharing.md#sharing-a-person) avec d’autres utilisateurs de votre
serveur, comme sur le web. Touchez un utilisateur pour partager la personne avec lui, touchez-le de nouveau
pour arrêter. **Où les photos ont été prises** et **Noms des autres personnes sur
ces photos** ajoutent des informations à ce qu’ils voient. Quand des photos que vous avez étiquetées après
le partage attendent votre vérification, la page de la personne indique combien ; **Vérifier** les
affiche, chacune cochée, et **Partager** partage les photos cochées. Une photo décochée
est retenue définitivement.

<Since version="1.9.0" /> Les personnes que d’autres ont partagées avec vous s’affichent sous **Partagés
avec vous** dans la rangée de la page **Personnes**, avec le nom de la personne à qui elles appartiennent. Touchez-en une
pour voir les photos partagées avec vous sur lesquelles elle figure.

Les groupes et le partage exigent une connexion : hors ligne, la rangée ne s’affiche pas tant que
l’application n’a pas chargé les groupes une première fois, et les modifier affiche *Nécessite une connexion*.

<Since version="1.9.0" /> Le marquage des visages s’appelle **Visages**, comme sur le web. Ouvrez-le
depuis **Personnes** dans **Collections**, où le lien indique combien de visages attendent
une vérification. Chaque onglet indique combien de visages il contient. Au-dessus des visages, le nom
du groupe, ou **Ajouter un nom** pour un groupe que personne n’a encore nommé, nomme chaque visage
affiché ; dessous se trouvent le nombre de visages et **Vérifier un par un**, et le cercle à droite
sélectionne tous les visages. Le bouton d’analyse à côté du titre (**Trouver plus de
photos**) cherche les personnes nommées dans toutes vos photos. Pendant le chargement des visages, des espaces réservés
gris indiquent où ils seront.

**Visages** comporte quatre onglets :

- **Suggérés** : les visages que le serveur pense appartenir à une personne. Choisissez une personne en
  haut, puis confirmez ou rejetez chaque visage.
- **Inconnus** : les visages de personne. Sélectionnez-en quelques-uns et attribuez un nom.
- **Nommés** : les visages de chaque personne nommée. Renvoyez un mauvais visage vers les visages
  inconnus, donnez-le à quelqu’un d’autre, ou supprimez-le.
- **Supprimés** : les visages supprimés. Sélectionnez-les et touchez **Restaurer** pour les rendre
  à leur personne.

Touchez des visages pour en sélectionner plusieurs à la fois. **Vérifier un par un** affiche un visage à la
fois avec de grands boutons, et vous pouvez balayer le visage à la place :

- **Suggérés**, pour une personne nommée : **Confirmer** ou **Pas** *nom*. Balayez vers la droite
  pour confirmer, vers la gauche pour **Pas** *nom*.
- **Suggérés**, pour un groupe de visages sans nom : il n’y a pas de **Confirmer**, seulement
  **Nommer…** ou **Déplacer vers Inconnus**. Balayez vers la gauche pour déplacer le visage vers Inconnus,
  vers la droite pour le passer.
- **Inconnus** : **Nommer…** ou **Passer**. Les deux balayages passent.
- **Nommés** : **Pas** *nom* ou **Nommer…**. Balayez vers la gauche pour **Pas** *nom*, vers la droite
  pour passer.
- **Supprimés** : **Restaurer**. Balayez vers la droite pour restaurer, vers la gauche pour passer.

**Annuler** reprend votre dernière réponse qui a changé la personne d’un visage : **Confirmer**,
**Pas** *nom*, **Déplacer vers Inconnus** ou un nouveau nom.

<Since version="1.10.0" /> Quand un autre utilisateur [partage ses noms](../sharing.md#sharing-names)
avec vous, **Suggérés** commence par une entrée pour chacun de ses noms qui
correspond à vos visages, par exemple **Gerda ? · 6**. Sa carte indique combien
de vos visages sont concernés et de qui vient le nom. **Oui** nomme les visages
affichés, **Non** dit qu’ils ne sont pas Gerda, et toucher le nom permet d’en
donner un autre. Le ✓ et le ✗ sous un visage, ou une sélection, répondent pour
des visages seuls. Si vous avez déjà quelqu’un appelé Gerda, l’application
demande d’abord : **Même personne** ou **Quelqu’un d’autre**. Une barre en bas
dit ce qui s’est passé, et son **Annuler** le reprend.

Dans la visionneuse de photos, la section **Personnes** de la feuille d’informations peut aussi donner un
visage à une autre personne (**Changer de personne**) ou le retirer de la photo
(**Retirer le visage**). Les deux exigent une connexion.

## Configurer la sauvegarde {#backup-setup}

L’application peut sauvegarder les nouvelles photos et vidéos de la pellicule de votre téléphone vers votre
serveur LibrePhotos.

1. Ouvrez l’onglet **Sauvegarde**.
2. Accordez l’accès à la photothèque quand on vous le demande. Sur iOS, vous pouvez accorder l’accès à toutes les
   photos ou à une sélection limitée : l’application sauvegarde tout ce qu’elle a le droit de
   voir.
3. Choisissez **quels albums** sauvegarder (par exemple seulement votre pellicule).
4. Définissez les conditions avec **Wi‑Fi uniquement** et/ou **En charge uniquement**.
5. Activez **Sauvegarder mes photos**.

<Since version="1.9.0" /> Sans accès aux photos, l’écran Sauvegarde indique **Pas d’accès aux photos** et
propose **Autoriser l’accès** : l’application redemande au téléphone, ou ouvre les réglages de l’application quand le
téléphone ne demande plus. L’application ne demande que les photos et les vidéos. **Sauvegarder maintenant** s’affiche dès que la sauvegarde
est activée et que l’application a l’accès ; la file d’attente ne s’affiche que lorsqu’il y a quelque chose en attente.

<Since version="1.8.0" /> Chaque album a trois choix : **Désactivé**, **Sauvegardé**
et **Exclu**. Un toucher définit celui que vous voulez ; une photo d’un album exclu n’est
jamais sauvegardée, même si elle est dans **Toutes les photos** ou dans un autre album que vous
sauvegardez. Choisir des albums n’active jamais la sauvegarde. Quand vous l’activez avec **Toutes les
photos** sauvegardées et aucun album exclu, l’application demande d’abord si vous voulez
exclure des albums, pour que les albums privés ne soient pas envoyés avant que vous y arriviez. Chaque album
du téléphone est listé dès que la première analyse démarre, de sorte que vous pouvez en exclure un avant
que l’analyse n’ait atteint ses photos. Quand la
sauvegarde est déjà activée, l’application attend cinq secondes après que vous avez choisi **Sauvegardé**
pour un album avant de démarrer, et chaque choix supplémentaire pendant ce délai relance
l’attente ; la prochaine exécution en arrière-plan peut quand même démarrer plus tôt : excluez donc les albums avant
de sauvegarder un album qui les contient.

<Since version="1.8.0" /> Sur Android, l’application demande l’accès à la position
enregistrée dans vos photos en même temps que l’accès aux photos. Sans lui, Android
retire la position GPS de chaque photo que l’application lit, et les photos sauvegardées
arrivaient sur le serveur sans lieu.

<Since version="1.9.0" /> Android donne la position à l’application chaque fois qu’il lui donne
les photos, avec **Toujours tout autoriser** comme avec **Autoriser l’accès limité**. Si le
téléphone retient quand même la position, l’application sauvegarde vos photos sans elle, et
l’écran Sauvegarde indique **Sauvegarde sans le lieu**. Touchez-le pour autoriser la
position : l’application demande au téléphone, ou ouvre les réglages de l’application. Les photos envoyées
avant restent sur le serveur sans lieu. L’application reconnaît une photo à son
contenu et les compte comme sauvegardées : elle ne les renvoie donc pas. Sur iOS, l’
application envoie toujours le fichier original avec sa position ; il n’y a rien à autoriser.

La sauvegarde exige deux choses qu’un administrateur configure sur le serveur :

- **Les envois doivent être activés.** Le commutateur **Autoriser les importations** de la zone d’administration doit
  être activé. Ce commutateur est le réglage qui fait foi ; la variable d’environnement `ALLOW_UPLOAD`
  ne fournit que sa valeur par défaut initiale (voir
  [Variables d’environnement](../../installation/environment-variables.md)).
- **Votre compte a besoin d’un dossier d’analyse** qui existe sur le serveur. Les fichiers envoyés
  sont enregistrés dans son dossier `uploads/web/`, ou dans le dossier `web/` situé dans
  le dossier d’envoi qu’un administrateur a défini pour vous (voir
  [Dossier d’envoi](../managing-users.md#upload-folder)). Voir
  [Comment changer votre dossier d’analyse](../first-steps.md#how-to-change-your-scan-directory).

Si l’un des deux manque, le serveur rejette l’envoi.

<Since version="1.8.0" /> Les vidéos sont sauvegardées comme les photos. L’application ne lit une
vidéo que juste avant son envoi, quand **Wi‑Fi uniquement** et **En charge uniquement**
le permettent, pour voir si le serveur l’a déjà : une longue vidéo ne ralentit donc pas
l’analyse de votre pellicule.

L’onglet Sauvegarde affiche la progression et une file d’attente élément par élément. Les photos déjà sur le serveur
(reconnues par leur contenu, de sorte que les doublons ne sont jamais renvoyés) sont ignorées. Le badge d’une photo
sauvegardée passe de *en attente* à *synchronisée* dès que le serveur le confirme.
La sauvegarde continue en arrière-plan dans les limites que le système d’exploitation de votre téléphone
autorise ; garder l’application au premier plan est le moyen le plus rapide d’écouler un
gros retard.

<Since version="1.5.0" /> Après un envoi, le serveur doit encore créer les miniatures de la
photo avant qu’elle n’apparaisse dans votre chronologie. Jusqu’à ce que la prochaine synchronisation de l’application
l’amène, l’onglet Sauvegarde la compte comme *en traitement sur le serveur*, sa ligne
de file d’attente indique **Traitement sur le serveur**, et sa vignette de grille affiche un sablier
au lieu de la flèche d’envoi. L’onglet Sauvegarde n’indique que tout est sauvegardé qu’une fois
que le serveur a terminé.

<Since version="1.8.0" /> Au démarrage de l’application, quand vous ouvrez l’onglet **Sauvegarde**
ou touchez **Sauvegarder maintenant**, quand le téléphone signale un changement dans la photothèque pendant que l’application tourne (au
plus une fois toutes les dix minutes ; un changement survenu moins de dix minutes après la dernière comparaison
est comparé quand elles sont écoulées), et au moins une fois par jour, l’analyse de sauvegarde compare
chaque photo du téléphone à celle qu’elle a sauvegardée. Elle remarque donc une photo que vous avez
modifiée sur le téléphone (la modification conserve la date de la photo), y compris une dont l’original
n’est que dans iCloud, une photo que vous avez déplacée vers un autre album (Android ne signale pas un
déplacement à l’application), et une photo supprimée alors qu’une autre a été ajoutée entre deux analyses.
Entre-temps, une analyse ne cherche que les nouvelles photos, au plus une fois par minute tant que le
téléphone signale des changements. Une photo modifiée est sauvegardée de nouveau comme une nouvelle photo
sur le serveur ; la version sauvegardée auparavant y reste. Une photo d’un album que vous
avez exclu de la sauvegarde n’est pas sauvegardée de nouveau. Sur une grande pellicule, la
comparaison lit la photothèque par petites étapes et reprend là où elle s’était arrêtée si
l’application est fermée, y compris à travers des milliers de photos qui partagent une même date ou n’en ont aucune.

<Since version="1.8.0" /> Quand la date de modification d’une photo dont l’original n’est
que dans iCloud change, l’application télécharge l’original une fois pour voir si
la photo elle-même a changé. Sur iOS, un changement de ses seules métadonnées, comme la marquer
comme favorite, peut aussi le provoquer. Le téléchargement attend **Wi‑Fi uniquement** et
**En charge uniquement** comme un envoi. Si la photo est la même, elle n’est pas envoyée une
seconde fois.

<Since version="1.8.0" /> Une photo que l’application a sauvegardée et que vous avez ensuite supprimée sur le
serveur reste supprimée : l’application ne la renvoie qu’après que vous avez modifié la photo
elle-même sur le téléphone, ou que vous l’avez partagée vers LibrePhotos. Quand l’application remarque que le
serveur a une nouvelle base de données, par exemple parce que vous l’avez réinstallé, elle revérifie toutes
ses photos auprès du serveur d’elle-même et envoie celles que le serveur n’a
pas. Après que vous avez restauré le serveur à partir d’une ancienne sauvegarde, touchez **Revérifier toutes les
photos** dans l’onglet Sauvegarde : l’application fait la même vérification. Les deux renvoient aussi les
photos que vous avez supprimées sur le serveur.

<Since version="1.9.0" /> Cela vaut aussi pour une photo qui était sur le serveur avant que l’application ne la
sauvegarde, par exemple une que vous avez envoyée depuis un autre appareil : une fois que l’application l’a vue sur le serveur,
la supprimer là-bas la garde supprimée.

<Since version="1.8.0" /> Juste avant chaque envoi, l’application revérifie vos choix d’albums,
et demande au téléphone si la photo est dans un album que vous avez exclu.
Une photo qui y est, ou qui n’est plus dans aucun album sélectionné, quitte la file d’attente
sans être envoyée, y compris quand elle y avait été mise avant que vous changiez le choix ;
sélectionnez de nouveau son album et elle est remise en file. Si le téléphone n’indique pas dans quel
album se trouve une photo, la photo attend pendant que les autres continuent : l’onglet Sauvegarde indique
combien attendent, et l’application redemande au plus tôt après 15 minutes, à sa
prochaine synchronisation, ou quand vous touchez **Sauvegarder maintenant**. Exclure un album n’arrête
pas une photo déjà en cours d’envoi, et tant que l’application ne peut voir que les
photos que vous avez sélectionnées pour elle sur iOS, elle ne peut pas voir dans quels albums se trouve une photo : seules
comptent donc les exclusions qu’elle a apprises avant.

<Since version="1.9.0" /> Quand vous limitez l’accès de l’application à des photos sélectionnées, les photos en file d’attente qu’elle ne
peut plus lire attendent au lieu d’échouer : l’onglet Sauvegarde indique combien et pourquoi. L’application réessaie
au plus tôt après 15 minutes, ou quand vous touchez **Sauvegarder maintenant**. Autorisez l’accès à toutes les photos pour les
sauvegarder.

<Since version="1.8.0" /> Quand un album exclu disparaît du téléphone, par
exemple parce que vous l’avez supprimé ou que vous avez déplacé ses photos ailleurs, ses photos ne sont
plus retenues : elles sont sauvegardées si elles sont dans un album que vous sauvegardez. L’
application n’oublie les photos de l’album qu’après une comparaison complète avec l’accès à toutes les
photos, et seulement quand le téléphone indique que l’album a disparu. Si le même album
revient, par exemple un dossier d’une carte mémoire que vous remettez, il est de nouveau exclu.

<Since version="1.8.0" /> **Wi‑Fi uniquement** vaut pour tout l’envoi : l’application
revérifie juste avant l’envoi d’une photo et arrête l’envoi quand le téléphone
quitte le Wi‑Fi (ou le chargeur, avec **En charge uniquement**). L’onglet Sauvegarde indique
*En attente du Wi‑Fi*, la photo reprend plus tard à partir de la dernière partie que le serveur a
confirmée, et un envoi arrêté ainsi ne compte pas comme une tentative échouée. Quand le téléphone est de retour sur
le Wi‑Fi alors que l’application est ouverte, les envois en attente démarrent en moins d’une minute, sans
analyser de nouveau la photothèque ; avant, ils attendaient la prochaine ouverture de l’application. Deux limites : l’application remarque la sortie du Wi‑Fi un instant après qu’elle
se produit, la fin d’une photo peut donc encore passer par le réseau mobile ; et sur iOS, un envoi
qui continue pendant que l’application est en arrière-plan ne peut pas être arrêté tant que l’
application ne tourne pas de nouveau.

<Since version="1.8.0" /> Une photo que le serveur a rejetée cinq fois (par exemple
parce que votre compte n’a pas de dossier d’analyse) n’est plus renvoyée à chaque
synchronisation. Elle reste dans la file d’attente comme échouée jusqu’à ce que vous touchiez **Réessayer les échecs** dans l’onglet Sauvegarde.

<Since version="1.8.0" /> Seules les réponses de votre serveur comptent comme une tentative échouée.
Quand le serveur est injoignable, ou que la page de connexion du Wi‑Fi d’un hôtel ou d’un train répond à sa place,
la photo attend et est envoyée quand le serveur est de retour.
Si la connexion tombe sans cesse pour la même photo alors que le serveur
répond, chaque essai compte : la photo finit donc dans la liste des échecs au lieu
d’attendre indéfiniment. Une telle page ne vous déconnecte pas non plus : seul le refus de votre propre serveur
le fait, ou l’expiration de votre connexion alors que le serveur reste injoignable.
**Partager** dans la visionneuse indique *Impossible de partager cet élément* au lieu de transmettre la
page à une autre application.

<Since version="1.8.0" /> L’application envoie chaque photo et vidéo par parties d’au plus
1 Mo, de sorte que les envois passent un proxy inverse avec la limite par défaut de nginx
(`client_max_body_size 1m`), que le proxy de l’installation Docker de LibrePhotos
conserve. Quand un envoi s’arrête (l’application est fermée, le téléphone quitte le Wi‑Fi, la
connexion tombe), la tentative suivante reprend à partir de la dernière partie que le serveur a
confirmée au lieu de recommencer. Un envoi que le serveur a abandonné au bout d’un jour
repart du début, comme une photo qui a changé sur le téléphone entre-temps. Sur iOS, chaque partie est un transfert en arrière-plan distinct : quand iOS suspend
l’application, la partie en cours peut quand même se terminer, et la partie suivante part quand
l’application tourne de nouveau. Si le proxy refuse ne serait-ce qu’une partie comme trop grande (HTTP 413),
l’application cesse d’essayer cette photo et l’onglet Sauvegarde l’indique. Augmentez la
limite du proxy (`client_max_body_size` dans nginx), par exemple à `2m`, puis touchez **Réessayer les échecs**.

## Compte et bibliothèque {#account-and-library}

<Since version="1.9.0" /> Touchez votre nom en haut de l’écran **Compte** pour
modifier votre profil : prénom, nom, adresse e-mail et **Partage public**.
Changer l’adresse e-mail demande d’abord votre mot de passe actuel. **Choisir à partir d’un
visage** liste les personnes ayant un visage, et **Envoyer** fait du visage que vous avez choisi
votre photo de profil. Ces modifications exigent une connexion.

<Since version="1.9.0" /> **Paramètres** contient aussi les préférences que l’application web garde pour
votre compte : comment vous marquez vos meilleures photos (favoris ou étoiles), combien d’
objets LibrePhotos nomme dans une photo, combien de photos qui ressemblent seulement à ce que vous avez
recherché une recherche affiche, si les personnes avec qui vous partagez voient les noms des
personnes de vos photos, et si les nouveautés d’une version s’affichent après
une mise à jour. Chacune est enregistrée sur le serveur dès que vous la choisissez. La liste
**Langue** n’affiche que les langues pour lesquelles l’application a une traduction :
anglais, allemand et français. Si vous aviez choisi une autre langue dans une version
antérieure, l’application repasse à l’anglais.

<Since version="1.9.0" /> **Bibliothèque** sur l’écran Compte est là pour chaque
utilisateur, pas seulement pour les administrateurs. Elle affiche :

- les totaux que la page Bibliothèque de l’application web affiche (photos et jours, personnes et visages,
  événements et lieux), avec les photos dont les fichiers sont manquants et un bouton **Supprimer**
  pour elles, qui demande confirmation avant de les supprimer ;
- **Analyser** et **Réanalyse complète**, avec la progression de l’analyse que vous avez lancée ;
- l’**État du traitement** : ce que chaque étape (miniatures, objets, recherche, lieux,
  visages, texte, légendes) a encore à faire, avec **Lancer maintenant**, les échecs de sa
  dernière exécution, et **Réessayer** pour les régions de visage sans correspondance de visage. Quand toutes les
  étapes sont terminées, la carte tient en une ligne avec **Afficher les détails** ;
- les actions de la bibliothèque : générer des événements, régénérer les titres d’événements, trouver plus de photos
  des personnes que vous avez nommées, et réanalyser les visages ;
- vos tâches, avec **Annuler la tâche** pour une tâche en cours et **Supprimer l’entrée** pour toute
  tâche sauf l’analyse sur laquelle s’appuie la prochaine analyse. Les administrateurs peuvent passer aux tâches de tout le monde.
  Les tâches en attente viennent en premier ; chaque tâche indique quand elle a démarré, ou quand elle a été mise en file
  pendant qu’elle attend, comme dans la liste des tâches de l’application web.

Pendant qu’une tâche tourne, le haut de l’écran l’affiche avec sa progression, comme le
cercle de progression autour de l’avatar dans l’application web. Une tâche qui n’a pas encore démarré
s’affiche comme **En attente de démarrage**, en haut et dans l’étape de traitement à laquelle elle
appartient. Pendant qu’une tâche tourne ou attend, ou que le téléphone est hors ligne, les boutons qui
lancent une tâche sont désactivés, et le haut de l’écran en donne la raison. Sans dossier de photos,
l’analyse attend qu’un administrateur en définisse un. Quand une carte ne peut pas joindre le serveur alors
que le téléphone est en ligne, elle indique **Impossible de charger ceci.** avec **Réessayer** ; hors ligne,
elle vous demande de vous connecter.

<Since version="1.9.0" /> Après la mise à jour du serveur, l’application affiche une fois ce qui
est nouveau dans les versions depuis votre dernière visite, comme le fait l’application web. **Nouveautés**
sur l’écran Compte les affiche à tout moment. Les notes décrivent toute la
version : certaines de leurs étapes concernent donc l’application web. Désactivez-le avec **Nouveautés
après les mises à jour** dans les paramètres.

<Since version="1.9.0" /> L’écran Compte bascule entre un aspect clair et un
aspect sombre (**Système** suit le téléphone) et renvoie vers la **Corbeille**.

<Since version="1.9.0" /> L’écran Compte indique aussi le taux de remplissage du disque du serveur, et la
version du serveur à côté de son adresse. Touchez un nombre sous **Statistiques de la bibliothèque** pour ouvrir ces photos.
**Photos** compte les photos et vidéos sans les masquées et les archivées, comme le font le web et la
page Bibliothèque. Dans les paramètres, **Sauvegarde** ouvre l’écran Sauvegarde, qui contient les règles de Wi‑Fi et de
charge ; **Favori à partir de** ne s’affiche que si vous marquez vos meilleures photos avec des étoiles ; et
**Rangée de souvenirs dans Photos** se trouve à côté du rappel des souvenirs.

<Since version="1.9.0" /> Le choix clair ou sombre se trouve uniquement dans les paramètres. Les tailles utilisent les mêmes unités que
le web (1 To fait 1000 Go), de sorte que la barre de stockage se lit comme celle du web. **À propos** sur l’écran Compte
indique la version du serveur et renvoie vers la documentation et vers **Soutenez-nous**. Les paramètres comportent
**Diaporama** (secondes par photo dans un souvenir), et **Avancé** contient **Objets par photo**,
**Correspondances visuelles** et la rigueur avec laquelle les **Doublons** sont appariés, comme sur le web. **Personnes** sur l’écran
Compte compte les personnes que vous avez nommées et les ouvre.

## État de la synchronisation et réparation {#sync-status-and-repair}

Ouvrez **Détails de la synchronisation** (à la fin des paramètres) pour voir ce que fait l’application :

- l’heure et le résultat de la dernière synchronisation,
- combien d’éléments ont été ajoutés, mis à jour ou supprimés,
- un journal continu que vous pouvez **exporter** pour le joindre à un rapport de bogue.

Comme la copie locale est jetable, l’application peut toujours se rétablir d’un mauvais
état en **resynchronisant depuis zéro**. Si les totaux s’écartent de ceux du serveur,
l’application le planifie automatiquement, et vous pouvez le déclencher vous-même depuis l’écran
État de la synchronisation. Une resynchronisation ne perd jamais de données du serveur : elle reconstruit simplement le miroir
local.

<Since version="1.8.0" /> La resynchronisation automatique après un écart de totaux
retire aussi les photos, albums et personnes que le serveur n’a plus, de sorte que l’écart
n’est pas signalé de nouveau à chaque synchronisation. Une modification que vous faites pendant qu’une synchronisation tourne est
envoyée avant le reste de cette synchronisation : elle n’attend donc pas une longue première sauvegarde.
Quand le serveur refuse une modification d’un album ou d’une personne, l’application relit
aussitôt les albums ou les personnes depuis le serveur, de sorte que le téléphone affiche ce que
détient le serveur.

<Since version="1.8.0" /> Quand les photos reviennent après une resynchronisation, elles affichent les modifications
de favori, de masquage, d’archivage, de corbeille ou de note encore en attente d’envoi.
Si le serveur rejette une modification, l’application rétablit la valeur du serveur dès qu’aucune
autre modification en file d’attente n’affecte cette valeur.

<Since version="1.9.0" /> **Problèmes** liste chaque étape en échec une fois, avec le nombre d’échecs et une
courte raison comme **Pas d’accès aux photos** ; touchez-la pour voir l’erreur complète et **Copier les détails**. Quand
l’accès aux photos est la raison, **Autoriser l’accès** ouvre les réglages de l’application sur le téléphone.

<Since version="1.9.0" /> Le haut de l’écran indique **À jour**, **Synchronisation** avec ce qui est mis à
jour, ou ce qui bloque la synchronisation (**En pause · Pas d’accès aux photos**). Le nombre à côté de **Problèmes** est
la somme de ses lignes. **Détails** ouvre les tâches, la progression par étape, ce qui se trouve sur ce téléphone, le
journal et **Réparer la synchronisation**. L’écran Compte ne liste **Synchronisation** que lorsque quelque chose a échoué ou attend
d’être envoyé.

## Albums, événements et tags {#albums-events-and-tags}

<Since version="1.8.0" /> Les listes **Mes albums**, **Événements**, **Objets**,
**Lieux** et **Tags** ont chacune un bouton de tri dans l’en-tête. Mes albums
retient son ordre ; les autres listes repartent de leur ordre habituel à chaque fois.
Dans Mes albums, un cadenas marque un album verrouillé, un globe un album avec un lien public, deux
personnes un album que vous avez partagé, et une personne un album que quelqu’un d’autre a partagé avec vous. Le cadenas et le globe viennent du serveur et s’affichent
quand l’application est en ligne ; les deux marques de partage viennent de la copie du téléphone et
s’affichent aussi hors ligne.

Le menu **⋯** d’un album propose aussi **Verrouiller l’album** et **Déverrouiller l’album** pour vos
propres albums : un album verrouillé garde ses photos telles quelles. Quand l’application est
en ligne, un album verrouillé ne propose pas **Retirer** et ne peut pas être choisi dans **Ajouter à
un album**. Sur un album que quelqu’un a
partagé avec vous, le menu ne propose que **Quitter l’album**, qui retire l’album de
vos albums après confirmation ; le propriétaire peut le partager de nouveau avec vous. **Retirer** et **Définir comme couverture**, dans la barre de sélection et dans les
informations d’une photo, ne sont là que dans vos propres albums.

Le **⋯** d’un événement définit sa couverture à partir de ses photos (ou revient à la couverture automatique)
et supprime l’événement, après confirmation ; ses photos restent. Le **⋯** de la liste Événements
lance **Régénérer les événements** sur le serveur ; les nouveaux événements apparaissent après la
prochaine synchronisation. Le **⋯** d’un tag le renomme, y fusionne un autre tag, ou le supprime
(ses photos restent) ; appuyez longuement sur un tag dans la liste Tags pour le même menu. Dans
Objets, Lieux et Tags, appuyez longuement sur une photo pour sélectionner des photos, comme dans la
chronologie. Tout cela exige une connexion.

<Since version="1.9.0" /> Sous le nom d’un album, l’application affiche combien de photos
il contient et les mois où elles ont été prises, et avec qui il est partagé. Un événement
affiche sa date et son nombre de photos, et un tag, un objet ou un lieu ses photos et ses jours.
Sur vos propres albums, un bouton de partage se trouve à côté de **⋯**. Les vignettes de photos affichent la durée d’une
vidéo, **RAW** pour une photo avec un fichier RAW, et une étoile sur les favoris.
Dans l’onglet **Collections**, les tags affichent leurs photos de couverture, et la section **Personnes**
nomme chacun sur deux lignes. **Dossiers**, et **Lieux** et **Objets**
tant que vous n’en avez pas, sont des lignes de la liste **Plus**, les lignes sans photos sont
atténuées, et **Doublons** et **Piles** indiquent combien il y en a.

Le **+** en haut de **Collections** crée un nouvel album vide. **Mes albums**
ne compte que vos propres albums ; les albums que d’autres ont partagés avec vous ont leur propre
rangée **Partagés avec vous**. Les tags et les événements sont comptés comme tags et événements, et
chaque carte d’événement affiche sa date. Les vignettes carrées gardent la partie haute d’une photo
en hauteur, là où se trouvent d’ordinaire les visages.

### Collections {#collections}

<Since version="1.9.0" /> Les [collections](../albums.md#grouping-albums-into-collections)
sont vos propres groupes d’albums, les mêmes que sur le web. Elles ne sont pas l’onglet
**Collections** en bas de l’application. Dès que vous en avez une, **Mes albums**
affiche une rangée au-dessus des albums : **Toutes**, une entrée par collection et **Dans
aucune collection**, chacune avec le nombre de ses albums. Touchez-en une pour n’afficher que ses
albums. Le bouton en forme de dossier dans l’en-tête ouvre **Gérer les collections**, qui
crée une nouvelle collection, et renomme ou supprime une collection quand vous la touchez. Supprimer une
collection demande d’abord confirmation et conserve ses albums. Sur l’un de vos albums, **⋯** →
**Collections…** liste vos collections avec une coche à celles qui contiennent
l’album : touchez une collection pour y mettre l’album ou l’en retirer. La modification est enregistrée
aussitôt, et **Nouvelle collection** en crée une et y met l’album. Un album
que quelqu’un d’autre a partagé avec vous n’a pas de **Collections…**. Les collections exigent une
connexion : hors ligne, la rangée ne s’affiche pas tant que l’application ne les a pas chargées une première fois,
et les modifier affiche *Nécessite une connexion*.

### Commentaires et mentions J’aime {#comments-and-likes}

<Since version="1.9.0" /> Une photo ouverte depuis l’un de vos albums, ou depuis un
album que quelqu’un a partagé avec vous, affiche **Commentaires** à la fin de ses détails,
le même fil que sur le web (voir
[Commentaires et mentions J’aime](../sharing.md#comments-and-likes)). Le cœur à côté du
titre aime la photo ou retire la mention, avec le nombre de personnes qui l’ont aimée et
lesquelles. Dessous se trouvent les commentaires, avec leur auteur et leur date, et un champ pour
en écrire un ; **Envoyer** le publie. Le **⋯** d’un commentaire propose **Modifier** sur vos propres
commentaires et **Supprimer** sur les vôtres, ou sur n’importe quel commentaire d’un album dont vous êtes propriétaire.
Supprimer demande d’abord confirmation. Quand le propriétaire de l’album a désactivé les commentaires, les détails
l’indiquent et n’offrent ni champ ni cœur. Le fil appartient à la photo dans cet album :
une photo vers laquelle vous balayez et qui n’est pas dans l’album n’en affiche aucun. Les commentaires et les mentions J’aime
exigent une connexion ; hors ligne, la section l’indique.

## Carte des lieux et vos lieux {#places-map-and-your-places}

<Since version="1.9.0" /> La liste **Lieux** commence par une carte **Carte**. La
carte affiche des tuiles OpenStreetMap avec vos photos dessus : les photos proches sont
regroupées sous une seule miniature avec un nombre. Faites glisser pour déplacer la carte, pincez ou utilisez
**+** et **−** pour zoomer. Toucher un groupe zoome jusqu’à ce qu’il se divise ; toucher une
photo seule l’ouvre, et un groupe qui reste uni au zoom maximal
liste ses photos en bas de la carte. Les photos viennent de la copie de votre bibliothèque sur le téléphone, elles s’affichent donc aussi hors ligne ; les tuiles de carte que vous n’avez jamais
regardées restent vides tant que le téléphone n’est pas de nouveau en ligne.

Sous la carte, **Vos lieux** liste les lieux que vous avez dessinés sur la
[page Lieux](../places.md#your-places), avec leur nombre de photos. Touchez-en un pour voir
ses photos (appuyez longuement sur une photo pour sélectionner des photos) ; son **⋯** renomme ou supprime
le lieu (ses photos restent), et le bouton de carte l’affiche sur la carte. Pour ajouter un
lieu, appuyez longuement sur la carte à son emplacement, choisissez un rayon avec **+** et **−**, donnez-lui
un nom et touchez **Enregistrer le lieu** ; le panneau indique combien de vos photos se trouvent
dedans. Vos lieux s’affichent sur la carte comme des cercles bleus, et en toucher un l’ouvre.
Vos lieux, ainsi que leur ajout, leur renommage et leur suppression, exigent une connexion. Le téléphone
ne modifie pas encore le cercle ou l’icône d’un lieu : faites-le sur le web.

<Since version="1.9.0" /> La carte s’intitule **Lieux**. Quand aucune de vos photos
n’a de lieu, le titre l’indique.

## Souvenirs et Rewind {#memories-and-rewind}

<Since version="1.8.0" /> Au-dessus de la chronologie **Photos**, **Souvenirs** affiche les
mêmes souvenirs que l’application web : une carte de récit par année passée contenant des photos
proches d’aujourd’hui (« il y a 2 ans »), ou, un jour où il n’y en a aucune, le mois des années passées
(« août 2019 »). **Tout voir** les liste, avec **Tout lire** pour lire chaque
année à la suite. Sans connexion, ou avec un serveur trop ancien pour envoyer des
souvenirs, l’application affiche à la place les photos qu’elle a synchronisées de ce jour des années
passées, et un toucher les ouvre dans la visionneuse.

<Since version="1.9.0" /> **Rangée de souvenirs dans Photos** dans la carte **Souvenirs** des
paramètres désactive cette rangée ou la réactive. C’est le même
réglage que **Afficher les souvenirs au-dessus de la chronologie** sur le web : le désactiver sur
l’un le désactive sur les deux. La rangée ne s’affiche que lorsque l’application a les réglages de votre compte
depuis le serveur : elle n’apparaît donc jamais pour disparaître ensuite. Quand l’application
ne peut pas joindre le serveur, elle affiche la rangée comme avant, avec les souvenirs qu’elle a
sur le téléphone. Avec la rangée désactivée, le rappel des souvenirs ouvre toujours la liste des
souvenirs. Basculer le commutateur exige une connexion.

Un toucher sur une carte lit le souvenir en plein écran, comme une story. Chaque photo reste pendant
l’intervalle de diaporama de votre compte (5 secondes sauf si vous l’avez changé sur le
web), et la barre du haut montre l’avancement. Les vidéos sont lues sans le son jusqu’à
leur fin ; une vidéo qui ne peut pas être lue s’affiche comme une image fixe. Touchez le côté droit pour avancer, le côté
gauche pour revenir, maintenez n’importe où pour mettre en pause, et balayez vers le bas ou touchez ✕ pour fermer.
Le souvenir se met aussi en pause quand l’application est en arrière-plan.

<Since version="1.8.0" /> Du 20 décembre au 6 janvier, quand l’année compte au
moins 10 photos, l’écran Compte affiche **Votre Rewind** : votre année en photos en quelques diapositives (combien de photos vous avez prises,
les personnes et les lieux que vous avez le plus photographiés, votre mois le plus chargé). Touchez le côté droit
pour avancer et le côté gauche pour revenir. La dernière diapositive montre ce que
l’offre cloud la moins chère pour votre bibliothèque aurait coûté cette année et un bouton
qui ouvre LibrePhotos sur GitHub pour lui donner une étoile. Tant que le serveur le permet (le
réglage du site **Afficher la Rétrospective autour de Noël**), l’application ouvre d’elle-même une fois une année d’au
moins 10 photos, quand vous êtes sur l’onglet Photos sans rien d’ouvert par-dessus. L’ouvrir depuis l’application ou le web pendant la
saison compte comme vu sur les deux. Rewind exige une connexion.

<Since version="1.9.0" /> Ouvert en dehors de la saison, Rewind affiche la dernière
année d’au moins 10 photos. Si aucune année n’en a assez, il l’indique, et si le
serveur est injoignable, il propose **Réessayer**.

<Since version="1.9.0" /> Un souvenir est lu en plein écran. **Partager** et **Ouvrir la
photo** en bas partagent la photo à l’écran ou l’ouvrent dans la visionneuse ; maintenez
la photo pour mettre en pause.

## Doublons et piles {#duplicates-and-stacks}

<Since version="1.9.0" /> **Collections** a une liste **Organisation** avec
**Doublons** et **Piles**, comme sur le web (voir
[Détection des doublons](../duplicate-detection.md) et
[Piles et variantes de fichiers](../stacks-and-file-variants.md)). Les deux exigent une
connexion.

**Doublons** affiche un groupe de doublons à la fois, sous forme de carte : ses photos
côte à côte avec résolution, taille de fichier, date, appareil et chemin. Touchez la photo à
garder (l’application choisit celle gardée auparavant, la suggestion du serveur ou la
plus grande), puis **Garder la sélection, mettre le reste à la corbeille**, ou **Pas des doublons**, ou
**Passer**. Balayez pour passer d’un groupe à l’autre. Après que vous avez gardé une photo, **Annuler** ressort
les autres de la corbeille. Les onglets **Résolus** et **Ignorés**
montrent les groupes que vous avez déjà vérifiés ; un groupe résolu peut être annulé ou
résolu de nouveau avec une autre photo. **Rechercher les doublons** dans le menu **⋯** lance
la recherche de doublons sur le serveur.

<Since version="1.9.0" /> Les onglets indiquent combien de groupes chacun contient, et l’onglet
**Pas des doublons** s’appelle **Ignorés**. Quand il n’y a rien à vérifier, la page
propose **Rechercher les doublons**, et une page **Piles** vide propose **Rechercher les piles**.

**Piles** liste vos rafales, vos séries d’expositions et les piles que vous avez créées. Ouvrez-en une pour
voir ses photos ; touchez une photo pour l’ouvrir, en faire la couverture de la pile, ou la sortir
de la pile. Une pile qui n’a plus qu’une photo disparaît. **Dissocier** dans le menu **⋯**
supprime la pile et garde ses photos ; **Rechercher les piles** cherche des rafales.

Les informations d’une photo affichent ses piles avec leurs autres photos : touchez-en une pour l’ouvrir,
**Ouvrir la pile** pour voir toute la pile, et sur vos propres photos **Définir comme couverture** et
**Retirer de la pile**. Sélectionnez des photos dans n’importe quelle grille de photos (la chronologie, les vues
de Collections, les albums, les personnes, les dossiers et les résultats de recherche) et utilisez **Plus** pour
**Créer une pile**, **Fusionner les piles** (fusionne les piles que vous avez créées et dans lesquelles les photos
se trouvent) et **Défaire les piles** (sort les photos des piles que vous avez
créées). Comme les autres modifications sur le serveur, elles ne sont pas proposées dans la Corbeille ni
quand aucune des photos sélectionnées n’est à vous. Le mode sélection se termine dès que la modification
démarre, et un message indique comment elle s’est passée. Défaire les piles fonctionne sur 100
photos sélectionnées au plus à la fois. Les photos qui ne sont que sur ce téléphone et pas encore sauvegardées,
et les photos d’autres personnes, sont écartées, et l’application indique combien. Avant que vous gardiez une photo d’un groupe de doublons, l’application revérifie le groupe ;
s’il a changé depuis que vous l’avez vu, rien n’est mis à la corbeille et la carte
affiche le groupe tel qu’il est maintenant.

## Partage {#sharing}

<Since version="1.9.0" /> **Partager l’album** dans le menu **⋯** de l’un de vos
albums ouvre son partage. **Lien public** active ou désactive le lien de l’album
(le désactiver demande d’abord confirmation, et l’ancien lien ne fonctionne plus jamais) ; tant qu’il
est activé, **Copier le lien** et **Partager le lien** le transmettent, ce dernier par la
feuille de partage du téléphone, et **Lien personnalisé** définit la fin de l’adresse, par exemple
`summer-2026`. Sous **Personnes**, **Ajouter des personnes** partage l’album avec un autre
utilisateur du serveur, qui peut alors le voir ; touchez un membre pour le passer à **Peut
ajouter des photos** ou de nouveau à **Peut voir**, ou pour le retirer. Retirer **Peut ajouter des
photos** à quelqu’un retire de l’album les photos qu’il y a ajoutées, l’
application demande donc d’abord confirmation. **Ce que voient les membres** définit quels détails des photos les membres
peuvent voir, et s’ils peuvent commenter et aimer.

L’écran **Partage** (sous **Plus** dans l’onglet Collections) montre ce que vous avez partagé et ce que d’autres
ont partagé avec vous. Dans **Partagé par moi**, appuyez longuement sur une photo pour sélectionner des photos, puis
**Plus › Arrêter le partage** : avec une personne, l’application demande confirmation, avec plusieurs
elle demande avec qui, ou avec tout le monde. **Partager** dans la barre de sélection de n’importe quelle grille
propose aussi **Ne plus partager avec…**.

**Liens publics** liste vos albums avec un lien public (touchez-en un pour modifier son
partage) et vos liens de photos. <Since version="1.9.0" /> Le **⋮** d’un album copie ou partage son
lien, ou arrête de le partager. Chaque lien de photo peut être copié, partagé, doté d’une
expiration (dans 7, 30 ou 90 jours, ou jamais), remplacé par un nouveau lien, ou révoqué. Pour
créer un lien pour l’une de vos propres photos, ouvrez-la et choisissez **Plus › Lien de la photo**.
Un lien expiré l’indique sous son adresse.

**Partage de bibliothèque** partage toute votre bibliothèque, en lecture seule, avec un autre utilisateur :
**Partager ma bibliothèque**, puis choisissez ce qu’il voit (lieu, noms des personnes,
informations sur l’appareil, légendes, fichiers originaux). Touchez une personne pour changer cela ou
pour **Arrêter le partage**. Les bibliothèques que d’autres partagent avec vous sont listées dessous :
touchez-en une pour la parcourir, ou touchez l’icône de sortie pour la quitter.

<Since version="1.10.0" /> **Noms** [partage les noms que vous avez donnés aux
visages](../sharing.md#sharing-names) : **Partager les noms**, choisissez un
utilisateur, puis **Tout le monde** ou certains de vos groupes de personnes.
Seuls les noms partent, aucune photo. Touchez une personne pour changer cela ou
pour **Arrêter le partage**. Quand quelqu’un partage ses noms avec vous,
**Partagé avec moi** affiche aussi **Noms**, où **Arrêter** y met fin.

<Since version="1.9.0" /> **Partagé par moi** affiche chaque album avec sa couverture, son nombre de photos et
les personnes avec qui il est partagé. **Liens publics** indique combien de liens vous avez, et **Partage de
bibliothèque** avec combien de personnes vous partagez votre bibliothèque.

Dans **Partagé avec moi**, les personnes, lieux et objets des photos que d’autres ont
partagées avec vous viennent avant les albums et les photos ; touchez-en un pour voir ses photos.
Tout le partage exige une connexion.

## Rappel des souvenirs {#memories-reminder}

L’application peut vous rappeler vos **souvenirs** : les photos de ce jour les
années précédentes. Activez **Rappel des souvenirs** dans les paramètres et choisissez une heure : chaque
jour qui a des souvenirs, vous recevez à cette heure une notification locale indiquant
de combien d’années passées ils viennent, et la toucher ouvre les souvenirs. Les jours
sans souvenirs ne donnent aucune notification.

Les rappels sont planifiés sur l’appareil deux semaines à l’avance, à partir des photos que
l’application a synchronisées, ils fonctionnent donc sans service de notifications push. Ils sont replanifiés
chaque fois que vous ouvrez l’application, après chaque synchronisation, et quand vous changez l’heure ou
la langue de l’application. Si l’application n’est ni ouverte ni synchronisée pendant deux semaines, les
rappels s’arrêtent jusqu’à ce qu’elle le soit.

## Cible de partage {#share-target}

LibrePhotos Mobile s’enregistre comme **cible de partage**. Depuis une autre application
(Photos, un navigateur, une application de messagerie), utilisez la feuille **Partager** du système et choisissez
LibrePhotos pour envoyer des images dans votre bibliothèque. Sur Android, cela fonctionne dans une
version de développement (pas dans Expo Go, qui s’enregistre comme sa propre application) ; sur iOS, l’extension
de partage est en cours de finalisation.

<Since version="1.8.0" /> Les photos partagées sont envoyées même quand la sauvegarde est désactivée : le
commutateur **Sauvegarde** ne couvre que la pellicule. Elles attendent quand même le Wi‑Fi ou
le chargeur quand **Wi‑Fi uniquement** ou **En charge uniquement** est activé. Partager
de nouveau le même fichier après son envoi le revérifie : un fichier modifié est
envoyé, et un fichier inchangé est indiqué comme déjà sur le serveur.

<Since version="1.9.0" /> **Partager** dans la visionneuse fonctionne aussi pour une photo que vous avez partagée vers LibrePhotos : l’
application la copie d’abord, car les autres applications ne prennent que des fichiers.

<Since version="1.9.0" /> **Ajouter à un album** sur l’écran de partage choisit l’un de vos albums ou en nomme un nouveau,
comme déposer des fichiers sur un album sur le web. Les photos y entrent une fois que tous les envois du partage
sont terminés, y compris celles qui étaient déjà sur le serveur ; un nouvel album est alors créé, avec les
photos dedans, et rien n’est créé quand aucun envoi n’a réussi. Une photo dont l’envoi a échoué définitivement, ou qui
est retentée après que les autres sont entrées dans l’album, reste seulement dans votre bibliothèque. Effacez le choix avec la
croix pour envoyer vers la bibliothèque seule. Les albums créés hors ligne que le serveur ne connaît pas encore ne sont
pas proposés.
