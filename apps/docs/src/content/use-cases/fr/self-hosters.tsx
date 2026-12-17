import React from "react";
import Link from "@docusaurus/Link";
import type { UseCase } from "@site/src/pages/use-cases/_shared/UseCasePage";

const K8S_URL = "https://github.com/LibrePhotos/librephotos/tree/dev/deploy/k8s#kubernetes-installation";

const USE_CASE: UseCase = {
  slug: "self-hosters",
  pageTitle: "LibrePhotos pour les auto-hébergeurs",
  description:
    "Comment LibrePhotos sert les auto-hébergeurs et les utilisateurs de homelab : apprentissage automatique sur votre machine, noms de lieux hors ligne, Docker, Kubernetes, Unraid ou Windows, authentification unique, une API, chaque connexion sortante listée, et ce qu’il ne fait pas encore.",
  title: "Un serveur photo qui tourne sur votre matériel et garde tout pour lui.",
  lead: (
    <>
      Les visages, les objets, les légendes et la recherche sont calculés par des modèles sur votre propre serveur, et
      les noms de lieux sont cherchés dans une base de données sur le serveur aussi. Les connexions sortantes d’une
      installation par défaut sont listées plus bas, chacune avec le réglage qui la coupe.
    </>
  ),
  hero: {
    kind: "app",
    id: "admin-site-settings",
    alt: "L’administration avec les paramètres du site : des interrupteurs pour l’inscription des utilisateurs, les imports, l’intégration Nextcloud, un dossier pour chaque nouvel utilisateur et la recherche de nouvelles versions",
  },
  problemsLead: (
    <>
      Ce que demandent les personnes qui hébergent leurs propres services avant d’installer un serveur photo, et ce que
      LibrePhotos y répond. Chaque réponse renvoie à la page de la documentation qui l’explique en détail.
    </>
  ),
  problems: [
    {
      said: "Pas de cloud. Mes photos et les visages dessus restent sur ma machine.",
      title: "L’apprentissage automatique sur votre serveur",
      body: (
        <p>
          La reconnaissance faciale, les objets, les légendes, la recherche sémantique et la reconnaissance de texte
          tournent avec ONNX Runtime dans votre installation. Une fois les modèles téléchargés, aucun n’a besoin
          d’internet. Les nouvelles installations cherchent les noms de lieux dans la base de données hors ligne
          d’ExifTool, donc les coordonnées ne quittent pas non plus le serveur.
        </p>
      ),
      links: [
        { label: "Utilisation hors ligne", to: "/docs/user-guide/offline-setup" },
        { label: "Noms de lieux hors ligne", to: "/docs/user-guide/places#offline-place-names-with-exiftool" },
      ],
    },
    {
      said: "Dites-moi exactement ce qu’il envoie, et à qui.",
      title: "Les connexions sortantes, et comment les arrêter",
      body: (
        <ul>
          <li>Les téléchargements de modèles depuis Hugging Face, ou aucun si vous copiez les modèles à la main.</li>
          <li>
            Une vérification quotidienne des versions sur stats.librephotos.app, qui envoie un identifiant de serveur
            aléatoire, la version et le type d’installation pour que le projet puisse compter les serveurs. Sans{" "}
            <strong>Compter ce serveur</strong> dans les paramètres du site, elle interroge github.com sans ces valeurs ;
            coupez toute la vérification au même endroit ou avec <code>UPDATE_CHECK=false</code>.
          </li>
          <li>
            Les fonds de carte, depuis le serveur de tuiles de PhotoPrism par défaut. Choisissez OpenStreetMap, ou{" "}
            <strong>Aucun</strong> pour ne charger aucune carte.
          </li>
          <li>Les noms de lieux, seulement si vous choisissez un fournisseur en ligne comme Nominatim au lieu d’ExifTool.</li>
          <li>Nextcloud, l’e-mail sortant et l’authentification unique, seulement vers les serveurs que vous configurez vous-même.</li>
          <li>Les rapports d’erreur restent sur votre serveur jusqu’à ce qu’un administrateur décide de les partager.</li>
        </ul>
      ),
      links: [
        { label: "Rechercher de nouvelles versions", to: "/docs/installation/environment-variables#update-check" },
        { label: "Cartes et vie privée", to: "/docs/user-guide/places#privacy-considerations" },
        { label: "Rapports d’erreur", to: "/docs/user-guide/error-reporting" },
      ],
    },
    {
      said: "Je veux le faire tourner comme je fais tourner tout le reste.",
      title: "Votre installation, votre base de données",
      body: (
        <p>
          Un conteneur avec SQLite dedans, une configuration Docker Compose avec votre propre proxy, des manifestes
          Kubernetes, un modèle Unraid, ou un programme Windows qui n’a pas besoin de Docker. Utilisez le SQLite intégré
          ou votre propre PostgreSQL. Les images existent pour x86 et ARM64.
        </p>
      ),
      links: [
        { label: "Installation", to: "/docs/installation" },
        { label: "Installation en conteneur unique", to: "/docs/installation/unified-deployment" },
        { label: "Unraid", to: "/docs/installation/unraid" },
      ],
    },
    {
      said: "La machine est petite. Je n’ai pas besoin de tous les modèles.",
      title: "Coupez ce que vous n’utilisez pas",
      body: (
        <p>
          La reconnaissance faciale, les légendes, les objets et les aperçus vidéo ont chacun un interrupteur, dans les
          paramètres du site ou en variable d’environnement. Désactivées, la reconnaissance faciale et les légendes ne
          démarrent pas leur service et ne téléchargent pas leur modèle. La reconnaissance de texte est désactivée tant
          que vous ne choisissez pas de modèle. Les conteneurs peuvent être limités en CPU et en mémoire.
        </p>
      ),
      links: [
        { label: "Apprentissage automatique minimal", to: "/docs/user-guide/feature-toggles#minimal-machine-learning" },
        { label: "Limiter le CPU et la mémoire", to: "/docs/installation/cpu-and-memory" },
      ],
    },
    {
      said: "J’ai un GPU dedans. Utilisez-le.",
      title: "Les modèles sur Intel, AMD ou NVIDIA",
      body: (
        <p>
          La configuration standard comme le conteneur unique peuvent faire tourner les modèles sur une carte graphique
          Intel, AMD ou NVIDIA. La conversion vidéo reste sur le CPU.
        </p>
      ),
      links: [{ label: "Accélération GPU", to: "/docs/installation/gpu" }],
    },
    {
      said: "Tout le monde a déjà un compte chez mon fournisseur d’identité.",
      title: "Authentification unique avec OpenID Connect",
      body: (
        <p>
          Keycloak, Authentik, Authelia, Zitadel et d’autres fournisseurs OpenID Connect peuvent gérer la connexion, et
          les comptes LDAP passent par un tel fournisseur. La connexion par mot de passe continue de marcher à côté.
        </p>
      ),
      links: [
        { label: "Authentification unique", to: "/docs/user-guide/settings/single-sign-on" },
        { label: "Comptes LDAP", to: "/docs/user-guide/settings/single-sign-on#using-ldap-accounts" },
      ],
    },
    {
      said: "J’automatise tout avec des scripts.",
      title: "API, commandes de gestion et plannings",
      body: (
        <p>
          L’API REST accepte JWT ou l’authentification Basic. Les commandes de gestion analysent les bibliothèques, créent
          des utilisateurs, écrivent les métadonnées et sauvegardent une base de données SQLite. Les analyses peuvent
          tourner selon un planning réglé dans l’application, ou être lancées par un observateur de dossier ou une tâche
          cron sur l’hôte.
        </p>
      ),
      links: [
        { label: "Authentification de l’API", to: "/docs/user-guide/api-authentication" },
        { label: "Commandes de gestion", to: "/docs/user-guide/library#management-commands" },
        { label: "Les nouvelles photos, automatiquement", to: "/docs/user-guide/auto-scan" },
      ],
    },
    {
      said: "Mon partage de photos est précieux. Je préfère le monter en lecture seule.",
      title: "La lecture seule marche, avec des limites connues",
      body: (
        <p>
          LibrePhotos indexe une bibliothèque en lecture seule. La réécriture des métadonnées, les imports et la
          suppression de fichiers demandent un accès en écriture. Une écriture de métadonnées qui échoue garde la
          modification dans LibrePhotos et le signale ; les imports et les suppressions échouent aujourd’hui avec des
          erreurs moins claires.
        </p>
      ),
      links: [
        {
          label: "Pourquoi le dossier d’analyse n’est pas en lecture seule",
          to: "/docs/user-guide/faq#why-is-the-scan-directory-not-mounted-read-only",
        },
      ],
    },
  ],
  dayLead: "D’un fichier Compose vide à la première bibliothèque cherchable.",
  day: [
    {
      when: "Installation",
      title: "Lancer un conteneur",
      body: (
        <p>
          Vous ajoutez le service du conteneur unique à votre fichier Compose, montez le partage de photos sur{" "}
          <code>/data</code> et le lancez. La configuration initiale demande ce que vous voulez faire, votre nom et un mot
          de passe, et le dossier qui contient vos photos.
        </p>
      ),
    },
    {
      when: "Avant l’analyse",
      title: "Couper ce dont vous n’avez pas besoin",
      body: (
        <p>
          Vous laissez les légendes désactivées sur cette petite machine, réglez les <strong>Fonds de carte</strong> sur
          OpenStreetMap et gardez ExifTool pour les noms de lieux.
        </p>
      ),
    },
    {
      when: "Première analyse",
      title: "Suivre les tâches",
      body: (
        <p>
          L’analyse, la reconnaissance faciale et les autres tâches montrent leur progression dans{" "}
          <strong>Mes tâches</strong>, et l’administration liste les services et leur état.
        </p>
      ),
    },
    {
      when: "Connexion",
      title: "Confier la connexion à votre fournisseur d’identité",
      body: <p>Vous enregistrez LibrePhotos auprès de votre fournisseur OpenID Connect et activez l’authentification unique dans les paramètres du site.</p>,
    },
    {
      when: "Nuit",
      title: "Sauvegarder et planifier",
      body: (
        <p>
          Une analyse quotidienne récupère les nouveaux fichiers, et une tâche cron lance la commande de sauvegarde de la
          base de données avant votre sauvegarde habituelle de l’hôte.
        </p>
      ),
    },
  ],
  gapsLead: "Ce qu’un auto-hébergeur pourrait attendre d’un serveur photo et que LibrePhotos ne fait pas aujourd’hui.",
  gaps: [
    {
      title: "Pas d’authentification à deux facteurs",
      body: "LibrePhotos lui-même n’a pas de second facteur ; placez-le devant avec votre fournisseur d’authentification unique.",
    },
    {
      title: "Pas de clés d’API personnelles",
      body: "Les clients de l’API se connectent avec un nom d’utilisateur et un mot de passe et reçoivent des jetons JWT de courte durée.",
    },
    {
      title: "Pas de stockage objet",
      body: "Les photos sont lues depuis des chemins locaux ; il n’y a pas de backend S3.",
    },
    {
      title: "Demande un CPU avec AVX",
      body: "Les processeurs plus anciens et les machines virtuelles qui cachent le drapeau AVX ne peuvent pas faire tourner les modèles.",
    },
    {
      title: "Un modèle qui ne se désactive pas",
      body: "OpenCLIP (environ 600 Mo) est toujours téléchargé et son service continue de tourner, car il sert la recherche sémantique et les photos similaires.",
    },
    {
      title: "Pas de quotas de stockage",
      body: "Il n’y a pas de limite à ce que chaque utilisateur stocke.",
    },
  ],
  start: {
    lead: (
      <>
        <p>
          Le guide d’installation recommande l’installation en conteneur unique pour la plupart des gens. Il faut une
          machine x86 ou ARM64, et le guide recommande 4 Go de mémoire.
        </p>
        <p>
          Pour Kubernetes, utilisez les <Link href={K8S_URL}>manifestes dans deploy/k8s</Link>.
        </p>
      </>
    ),
    actions: [
      { label: "Installation en conteneur unique", to: "/docs/installation/unified-deployment", filled: true },
      { label: "Toutes les façons d’installer", to: "/docs/installation" },
      { label: "Variables d’environnement", to: "/docs/installation/environment-variables" },
    ],
    note: (
      <>
        Vous voulez mettre à jour plus tard ? Lisez d’abord{" "}
        <Link to="/docs/installation/upgrading">Mettre à jour</Link>.
      </>
    ),
  },
  faq: [
    {
      q: "LibrePhotos envoie-t-il de la télémétrie ?",
      a: (
        <p>
          Un comptage, que vous pouvez couper : la vérification quotidienne des versions envoie un identifiant de serveur
          aléatoire, la version et le type d’installation à stats.librephotos.app, qui ne garde aucune adresse IP et ne
          publie que des totaux. Désactivez <strong>Compter ce serveur</strong> dans les paramètres du site, ou réglez{" "}
          <code>UPDATE_CHECK_COUNT=false</code> ; voir{" "}
          <Link to="/docs/installation/environment-variables#update-check-count">Compter ce serveur</Link>. ONNX
          Runtime, qui fait tourner les modèles, envoie des données d’utilisation à Microsoft à partir de sa version
          1.29 ; LibrePhotos coupe cela par défaut depuis la 1.6.0 avec <code>ORT_DISABLE_TELEMETRY</code>. Voir{" "}
          <Link to="/docs/installation/environment-variables#onnx-runtime-telemetry">Télémétrie d’ONNX Runtime</Link>.
        </p>
      ),
    },
    {
      q: "Fonctionne-t-il sans aucun accès à internet ?",
      a: (
        <p>
          Oui. Téléchargez les modèles une fois et placez-les à la main, gardez ExifTool pour les noms de lieux, réglez les{" "}
          <strong>Fonds de carte</strong> sur <strong>Aucun</strong> et coupez la vérification des versions. La page{" "}
          <Link to="/docs/user-guide/offline-setup">Utilisation hors ligne</Link> liste les étapes.
        </p>
      ),
    },
    {
      q: "SQLite ou PostgreSQL ?",
      a: (
        <p>
          Les deux marchent. Le conteneur unique peut garder SQLite à l’intérieur, ce qui convient à une seule machine ;
          PostgreSQL convient à un serveur de base de données existant ou à la configuration multi-conteneurs.
          Sauvegardez SQLite avec la commande <code>backup_database</code>, PostgreSQL avec <code>pg_dump</code>.
        </p>
      ),
    },
    {
      q: "Puis-je le faire tourner sous Windows sans Docker ?",
      a: (
        <p>
          Oui, avec <Link to="/docs/installation/windows-standalone">LibrePhotos pour Windows</Link> : un dossier avec le
          serveur, l’application web et les modèles, et SQLite comme base de données. Il est pensé pour la bibliothèque
          d’une personne sur son propre PC.
        </p>
      ),
    },
    {
      q: "Y a-t-il une version payante ?",
      a: <p>Non. LibrePhotos est sous licence MIT, sans version payante et sans clé de licence.</p>,
    },
  ],
};

export default USE_CASE;
