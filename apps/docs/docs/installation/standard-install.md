---
title: "Standard Docker setup"
description: "Traditional multi-container deployment with nginx proxy."
sidebar_position: 11
---

:::info For administrators
This page is about Docker. To use LibrePhotos on your own computer, install [LibrePhotos for Windows](windows-standalone.md), [for Mac](macos.md) or [for Linux](linux.md) instead.
:::

## Docker Compose {#docker-compose}

We recommend you use docker compose as this matches the demo and development environment the most.

### Compatibility {#compatibility}

You need an x86 or ARM64 processor, and it is recommended to have 4GBs of RAM. Due to limited memory & processing power, ARM64 will not be as fast.

### Size {#size}

You will need at least 10 GB of HDD Space for the docker images, thumbnails, database and machine learning models.

### 🚀 Installation {#-installation}

Clone the repo: `git clone https://github.com/LibrePhotos/librephotos.git`

Navigate to the deploy/compose folder: `cd librephotos/deploy/compose`

Copy the template variable file (containing options such as the location of your photos): `cp librephotos.env .env`

:::info

It is important that you rename it to .env. Otherwise docker compose cannot find your variables.

:::

Open `.env` in your favorite text editor and make the required changes. E.g., using nano: `nano .env`

Do not forget to create the directories you specified in the `.env` file if they do not exist.

:::warning PostgreSQL v18+ Volume Mount Change
If you are using Postgres v18+, you must mount your database volume to `/var/lib/postgresql` instead of `/var/lib/postgresql/data`. See the [environment variables reference](environment-variables.md#postgresql-v18-volume-mount-change) for details.
:::

Start LibrePhotos with `docker compose up -d`

You should have LibrePhotos accessible after a few minutes of boot-up on [localhost:3000](http://localhost:3000)

## Next Steps {#next-steps}

Open LibrePhotos in your browser. It asks three questions: what you would like to do, your name and a password, and the folder with your photos. The first account is the admin, so do this right after the installation. Uploads, sign-ups and everything else are in the **Admin area**.

For more details, see the [first steps guide](../user-guide/first-steps.md).

### Updating {#updating}

To update LibrePhotos when using Docker Compose, first refresh your checkout so you also pick up changes to `docker-compose.yml`, then update the running containers. From the `librephotos/deploy/compose` folder that was created when you installed LibrePhotos, run:

```sh
git pull            # updates docker-compose.yml and the other tracked files
docker compose down
docker compose pull # only refreshes the container images
docker compose up -d
```

While the backend updates the database, the web app says "LibrePhotos is updating", and `docker compose ps` shows the backend as `starting` until it serves (`healthy`). If the update fails, the backend stays up as `unhealthy` and the web app says why; see ["LibrePhotos is updating"](upgrading.md#updating-screen). <Since version="1.4.0" /> Up to 1.3.0 the backend had no healthcheck, and a failed update restarted it in a loop.

:::caution Coming from 2025w44 or older?

Releases after 1.1.0 cannot upgrade a database from before 2026w10 directly. Go through 1.1.0 first, as described in [Upgrading from a release older than 2026w10](upgrading.md#old-releases).

:::

:::note Coming from 1.2.1 or older?

Run the thumbnail cleanup once after the update, so older thumbnails stop carrying the photo's GPS position. See [After upgrading from 1.2.1 or older](upgrading.md#strip-thumbnail-metadata).

:::

:::note

`docker compose pull` only downloads newer container images. `docker-compose.yml` is a tracked file in the repository and gains new settings over time. Recent versions, for example, added the lines that pass `workerConcurrency` and `frontendBaseUrl` from your `.env` through to the backend, and changed the database volume path for Postgres v18+. If your `docker-compose.yml` predates those changes, setting the matching variables in `.env` has no effect until you `git pull`.

Your `.env` is not tracked by git, so `git pull` will not touch your settings. After updating, compare it against the shipped `librephotos.env` to pick up any newly documented variables.

If you edited `docker-compose.yml` yourself — for instance to pass a GPU to the backend or to set resource limits, as described in the [environment variables reference](environment-variables.md) — `git pull` may refuse to update or report a conflict. Run `git stash` before the pull and `git stash pop` afterwards, then re-apply your changes on top of the updated file.

:::
