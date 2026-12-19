---
title: "Quand une tâche reste bloquée"
description: "Quand LibrePhotos marque une tâche comme échouée, comment arrêter une tâche et comment la retirer de la liste."
---

LibrePhotos vérifie toutes les heures si des tâches n’ont pas progressé depuis un jour et les marque comme échouées, avec l’erreur « Job made no progress for 24 hours » (la tâche n’a pas progressé en 24 heures) ; la tâche garde les erreurs qu’elle avait déjà enregistrées. Une tâche qui dure plusieurs jours mais continue de progresser, comme la première analyse d’une grande bibliothèque, est laissée tranquille. Le seuil est la variable `STUCK_JOB_HOURS` (voir [Variables d’environnement](../installation/environment-variables.md#stuck-jobs)).

<Since version="1.5.0" /> Une tâche dont un worker en cours d’exécution s’occupe encore est aussi laissée tranquille, même si elle reste longtemps sans progresser : **Rechercher les visages similaires** n’en signale aucune pendant qu’elle regroupe les visages d’une grande bibliothèque.

<Since version="1.7.0" /> Il en va de même pour une tâche dont le travail attend encore dans la file d’attente, par exemple derrière l’analyse d’une grande bibliothèque d’un autre utilisateur : elle démarre à son tour.

<Since version="1.7.0" /> Une tâche exécute désormais toujours exactement les photos qu’elle a comptées à son démarrage, et atteint 100 % avec la dernière d’entre elles. Les photos qui ont besoin du traitement seulement après son démarrage attendent la prochaine exécution.

<Since version="1.7.0" /> Certaines tâches concernent tout le serveur plutôt que la bibliothèque d’un seul utilisateur : **Rechercher les noms de lieux**, **Vérifier le contenu des fichiers**, **Télécharger les modèles** et les tâches de mise à niveau (comme **Retirer les détails des photos des miniatures**). Une seule de chaque s’exécute à la fois, quel que soit l’administrateur qui la lance ; un second lancement répond que la tâche est déjà en cours. Une analyse ne démarre pas pendant qu’un déplacement ou un renommage de vos photos est en cours, de même qu’un déplacement attend la fin d’une analyse ; un déplacement ou un renommage de quelques photos à la fois apparaît donc dans la liste des tâches comme une courte tâche **Déplacer les photos** ou **Renommer les photos**. Une tâche qui attend son tour dans la file d’attente compte comme en cours, quelle que soit la durée de l’attente, pour que la même tâche ne soit pas lancée deux fois entre-temps.

<Since version="1.5.0" /> Quand LibrePhotos redémarre pendant que des tâches s’exécutent (une mise à jour, un fichier compose modifié, un redémarrage de l’ordinateur, un worker arrêté parce qu’il utilisait trop de mémoire), le travail que l’ancien backend avait déjà pris dans la file d’attente est exécuté de nouveau environ 10 minutes après le redémarrage. Une analyse interrompue de cette façon atteint quand même 100 % et lance ses tâches de suite.

Si une tâche est encore en cours et que vous voulez l’arrêter, utilisez le bouton **Annuler** dans sa ligne des **Journaux du worker** ou sur sa page de détails, ou celui qui se trouve sous la barre de progression dans le menu du compte. Une boîte de dialogue demande d’abord confirmation ; **Laisser en cours** laisse la tâche tranquille. L’annulation marque la tâche comme annulée et terminée, et retire celles de ses étapes qui attendent encore dans la file d’attente. Les tâches vérifient en cours de route si elles ont été annulées et s’arrêtent à leur prochain point de contrôle : il peut donc se passer quelques secondes avant qu’une tâche en cours s’arrête vraiment ; les photos qu’une analyse a déjà prises dans la file d’attente sont ignorées. Un téléchargement de modèle ou un téléchargement de photos sélectionnées va quand même jusqu’au bout. **Rechercher les visages similaires** est la seule exception pendant qu’elle reconstruit les groupes de visages : elle termine la reconstruction, pour que vous ne vous retrouviez pas sans groupes, mais elle ne lance pas ensuite **Trouver plus de photos de ces personnes**. L’annulation libère aussitôt la file d’attente pour une nouvelle tâche, il n’est donc pas nécessaire de retirer l’entrée ensuite. La prochaine analyse reprend ce qu’une analyse annulée ou échouée, un étiquetage, une géolocalisation ou une analyse des visages a laissé de côté.

Le bouton **Retirer** (ou **Retirer l’entrée** dans le menu **⋮** d’une ligne) supprime seulement l’entrée du journal dans la base de données : il n’arrête **pas** une tâche en cours. Utilisez-le pour une tâche qui a vraiment planté (rien ne progresse et les journaux montrent un échec brutal), afin que la file d’attente accepte de nouveau de nouvelles tâches.

Retirer une tâche terminée supprime son enregistrement et son résultat ; rien ne change dans votre bibliothèque. Deux exécutions sont différentes, parce qu’une exécution ultérieure part d’elles :

- La plus récente analyse de tout le dossier de photos qui a atteint chaque fichier sert de référence pour la prochaine analyse normale, qui relit seulement les fichiers modifiés depuis (voir [Analyser les photos](job-system.md#scan-photos)). Sans elle, la prochaine analyse normale relit chaque fichier de votre bibliothèque, comme le fait une analyse complète. C’est pourquoi **Retirer** et **Retirer l’entrée** sont grisés pour elle, et que le pointer affiche « Cette analyse sert de référence pour la prochaine analyse incrémentale » ; LibrePhotos refuse aussi de la retirer de toute autre façon, y compris pour un administrateur. Elle peut être retirée une fois qu’une analyse plus récente de toute la bibliothèque est terminée. Une analyse annulée, une analyse de quelques fichiers sélectionnés ou une analyse Nextcloud ne la remplace pas. Cette analyse est aussi conservée par le nettoyage automatique des anciennes tâches.
- La plus récente exécution complète de **Ajouter la géolocalisation** : la suivante recherche les photos ajoutées depuis son démarrage. Si vous la retirez, la prochaine exécution recherche les lieux de chaque photo ajoutée depuis l’exécution précédente, ou de toutes vos photos s’il n’en reste aucune. La boîte de dialogue de confirmation vous en avertit.

<Since version="1.6.0" /> Pour vider d’un coup une longue liste, ouvrez **Menu du compte > Mes tâches** et cliquez sur **Retirer les tâches terminées**. Une boîte de dialogue indique combien de tâches vont disparaître. Elle retire les enregistrements de vos tâches terminées, qu’elles soient réussies, échouées ou annulées. Elle garde une tâche encore en cours ou en file d’attente, l’analyse à laquelle la prochaine analyse normale se mesure, et chaque exécution de **Ajouter la géolocalisation** qui a parcouru toutes ses photos : rien ne change donc dans votre bibliothèque et les prochaines analyses fonctionnent comme avant. Le bouton est grisé, avec la raison, quand il n’y a rien à retirer. Il n’est pas dans le tableau des **Journaux du worker** de la zone d’administration, qui liste les tâches de tous les utilisateurs ; retirez celles-ci une par une.

## Versions précédentes {#earlier-versions}

Comment les anciennes versions se comportaient, de la plus récente à la plus ancienne.

**Jusqu’à la 1.6.0**

- Une tâche restée plus d’un jour dans la file d’attente était marquée comme échouée et ne faisait rien quand son tour venait.
- Une tâche pouvait s’arrêter avant 100 % quand une autre tâche traitait entre-temps une partie de ses photos (elle comptait alors comme en cours pendant un jour et retardait le démarrage suivant), ou atteindre 100 % et lancer ses tâches de suite avant que toutes ses photos soient traitées. Le travail repris après un redémarrage était compté deux fois.
- Deux administrateurs pouvaient lancer côte à côte la même tâche à l’échelle du serveur, et une analyse pouvait démarrer au milieu d’un déplacement.

**Jusqu’à la 1.5.1**

- **Mes tâches** ne pouvait retirer qu’une tâche par clic.

**Jusqu’à la 1.4.0**

- Une tâche dont un worker s’occupait encore pouvait être marquée comme échouée, et apparaissait toujours comme échouée après avoir réussi.
- Après un redémarrage, le travail que l’ancien backend avait pris dans la file d’attente y restait pendant des mois : l’analyse s’arrêtait juste avant 100 %, était marquée comme échouée un jour plus tard et ne lançait jamais ses tâches de suite.

**Jusqu’à la 1.3.0**

- Chaque tâche était marquée comme échouée 24 heures après son démarrage, même quand elle travaillait encore.
- Une analyse annulée continuait d’importer les photos qu’elle avait mises en file d’attente, et la détection des doublons et des piles, l’entraînement des visages, les embeddings de recherche, la réparation des variantes de fichiers et les albums d’événements allaient jusqu’au bout.
- L’analyse de référence pouvait être retirée, et la prochaine analyse relisait alors toute la bibliothèque. La boîte de dialogue de confirmation ne pouvait pas dire quelle analyse était la référence, et elle avertissait aussi à propos de **Analyser les visages**, qui choisit les photos dont les visages n’ont pas encore été recherchés, quoi qu’il se soit passé avant.
- **Annuler** et **Retirer** agissaient dès le premier clic, sans demander confirmation.
