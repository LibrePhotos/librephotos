---
title: "Faire tourner une démo publique"
description: "Faites tourner LibrePhotos en démo en lecture seule, avec des photos d’exemple, sur un petit serveur."
sidebar_position: 15
---

<Since version="1.7.0" />

Une démo permet de découvrir LibrePhotos avant de l’installer. C’est l’image habituelle à un seul conteneur, avec quelques variables d’environnement : `DEMO_SITE=true` met tout le serveur en lecture seule, et les services d’apprentissage automatique et les tâches de fond restent éteints, si bien que le conteneur n’utilise qu’une fraction de sa mémoire habituelle. La bibliothèque est préparée une seule fois, avec l’apprentissage automatique activé, puis servie telle quelle.

La démo officielle sur [demo.librephotos.app](https://demo.librephotos.app/) fonctionne ainsi.

## Ce que les visiteurs peuvent et ne peuvent pas faire {#what-visitors-can-and-cannot-do}

Les visiteurs se connectent avec un compte partagé. La page de connexion affiche son nom et son mot de passe et propose **Se connecter à la démo**, personne n’a donc à les saisir.

Ils peuvent tout parcourir de ce que le compte contient : la chronologie, les photos et les vidéos, le panneau d’informations avec les photos similaires, les personnes, les lieux, les événements, les objets, les albums, la recherche et la carte. L’application affiche un badge **Démo, lecture seule** à côté du menu du compte, et masque l’envoi de fichiers, **Sélectionner**, la retouche, le partage, la notation et la suppression.

<Since version="1.8.0" /> Chaque page d’une démo renvoie vers les pages **Impressum** et **Datenschutz / Privacy** de la documentation de LibrePhotos : sous la carte de connexion, en bas de la barre latérale, à la fin du menu du compte sur un téléphone et dans l’en-tête des pages partagées. La loi allemande les exige sur chaque page de la démo officielle. Un serveur sans `DEMO_SITE` n’affiche aucun de ces liens.

Le serveur refuse toute modification avec `403` et le code d’erreur `demo_site_read_only` : envois de fichiers, analyses, retouches, suppressions, partage, paramètres, administration des utilisateurs, changements de mot de passe et lancements de tâches, pour tous les comptes, administrateurs compris. Seuls la connexion, le renouvellement d’une connexion et la déconnexion fonctionnent encore. Lorsqu’une modification est encore proposée quelque part dans l’application web, elle reçoit un message indiquant que la démo est en lecture seule.

## 1. Préparer la bibliothèque {#1-prepare-the-library}

Utilisez des photos que vous avez le droit de publier. N’utilisez jamais vos propres photos : tous ceux qui ouvrent la démo les voient, avec leurs dates et leurs lieux.

Lancez d’abord l’image normalement, sans `DEMO_SITE`, afin que les services d’apprentissage automatique trouvent les visages, les objets et les lieux. Un ordinateur de bureau y arrive en quelques minutes. Sur un petit serveur Arm, le modèle des objets met à lui seul jusqu’à une demi-heure à construire ses représentations de tags, et les photos analysées pendant ce temps n’obtiennent leurs objets qu’à l’analyse suivante : préparez donc la bibliothèque sur une machine plus rapide si vous le pouvez, puis copiez les dossiers sur le serveur.

```bash
docker run -d --name demo-prep --stop-timeout 35 \
  -v /srv/demo/photos:/data \
  -v /srv/demo/db:/db \
  -v /srv/demo/protected_media:/protected_media \
  -v /srv/demo/logs:/logs \
  -e SERVE_FRONTEND=true -e WEB_CONCURRENCY=1 \
  -e ADMIN_USERNAME=admin -e ADMIN_PASSWORD='<a long random password>' -e ADMIN_EMAIL= \
  -e MAP_API_PROVIDER=exiftool \
  -p 127.0.0.1:3000:8001 \
  reallibrephotos/librephotos-unified:<tag>
```

Créez ensuite le compte de démonstration, indiquez-lui les photos et lancez l’analyse :

```bash
docker exec -e DJANGO_SETTINGS_MODULE=librephotos.settings.production_noproxy demo-prep \
  python manage.py createuser demo demo@example.org --password demo1234
```

Connectez-vous en tant qu’administrateur, ouvrez **Administration**, définissez le dossier d’analyse du compte de démonstration (`/data/demo` si les photos sont dans `/srv/demo/photos/demo`), puis connectez-vous en tant que `demo` et lancez **Analyser les photos**. Attendez que la page des tâches indique que toutes les tâches sont terminées, nommez les personnes, puis arrêtez le conteneur : `docker rm -f demo-prep`. Les volumes conservent la base de données, les miniatures et les vignettes des visages.

Faites du compte de démonstration un utilisateur normal, pas un administrateur : un administrateur de démo pourrait lire les pages d’administration.

## 2. Lancer la démo {#2-run-the-demo}

Démarrez la même image sur les mêmes volumes, avec le mode démo activé :

```bash
docker run -d --name demo --restart unless-stopped --stop-timeout 35 \
  --memory 1500m \
  -v /srv/demo/photos:/data:ro \
  -v /srv/demo/db:/db \
  -v /srv/demo/protected_media:/protected_media \
  -v /srv/demo/logs:/logs \
  -e SERVE_FRONTEND=true \
  -e DEMO_SITE=true -e DEMO_USERNAME=demo -e DEMO_PASSWORD=demo1234 \
  -e WEB_CONCURRENCY=2 \
  -e NUM_PROXIES=1 -e AUTH_THROTTLE_RATE=120/minute \
  -e UPDATE_CHECK=false \
  -p 3000:8001 \
  reallibrephotos/librephotos-unified:<tag>
```

| Variable | Pourquoi |
| --- | --- |
| `DEMO_SITE=true` | Lecture seule, aucune tâche de fond et, parmi les services d’apprentissage automatique, seulement le petit index des photos similaires ([Mode démo](environment-variables.md#demo-mode)). |
| `DEMO_USERNAME`, `DEMO_PASSWORD` | Le compte que propose la page de connexion. Son mot de passe est public. |
| `DEMO_SERVICES` | Laissez-la non définie : elle vaut par défaut `image_similarity`, sans quoi chaque photo ouverte attend environ une seconde pour afficher les photos similaires. `image_similarity,tags` rétablit aussi la recherche par le sens, pour environ 1 Go de mémoire en plus ; le compte de démonstration doit alors activer les résultats de recherche sémantique dans ses paramètres. |
| `WEB_CONCURRENCY=2` | Un processus de serveur web par cœur. `1` économise environ 170 Mio et répond à moins de personnes à la fois (voir plus bas). |
| `NUM_PROXIES=1` | Derrière un proxy inverse (Traefik, Caddy, nginx). Sinon, chaque visiteur semble venir de l’adresse du proxy et tous partagent le même quota de connexions ([Limites de connexion](sign-in-and-security.md#sign-in-rate-limits)). Laissez `0` lorsque les visiteurs atteignent directement le conteneur. |
| `AUTH_THROTTLE_RATE=120/minute` | Des visiteurs derrière une même adresse (une classe, une conférence) se connectent tous au même compte, et la valeur par défaut de 10 par minute en refuserait certains. |
| `UPDATE_CHECK=false` | Personne n’installe de mises à jour d’une démo depuis l’application. |

La base de données reste SQLite : une démo ne fait que lire, et SQLite n’a pas besoin d’un second conteneur.

## Les ressources nécessaires {#how-much-it-needs}

Mesures faites sur un Hetzner CAX11 (2 cœurs Arm, 4 Go) avec 38 photos d’exemple, `DEMO_SITE=true` et les réglages ci-dessus :

| | Au repos | Sous charge |
| --- | --- | --- |
| Mémoire | environ 330 Mio (160 Mio avec `WEB_CONCURRENCY=1`) | 650 Mio au plus |
| Processeur | moins de 1  % | les deux cœurs occupés à partir d’environ 20 visiteurs simultanés |
| Disque | 690 Mo : 80 Mo de photos plus la base de données et les miniatures, et 600 Mo de modèles issus de la préparation, que la démo n’utilise pas et que vous pouvez supprimer | |

Environ 10 à 15 personnes qui cliquent au même moment obtiennent 95  % de leurs réponses en moins d’une seconde. Le serveur traite alors environ 150 requêtes par seconde, soit à peu près 25 nouveaux visiteurs par minute. Avec plus de visiteurs simultanés, l’attente s’allonge mais chacun obtient toutes ses réponses (200 à la fois : 95  % en moins de 15  s). La limite est le processeur, pas la mémoire ni la bande passante (environ 12  Mbit/s à pleine charge) ; un cache devant les fichiers de l’application web (`/assets/`) ou davantage de cœurs la repoussent.

Chaque visiteur du test de charge se connecte, fait défiler la chronologie (deux écrans de miniatures), ouvre trois photos, puis les personnes, les lieux et les événements, avec quelques secondes entre chaque étape, comme le ferait une personne. Comment les mesures ont été faites et tous les chiffres : [Test de charge de la démo](../development/demo-load-test.md).
