import unittest

import yaml
from django.test import SimpleTestCase

from api.tests.infra.deploy_files import DEPLOY_DIR, repository_present

K8S_DIR = DEPLOY_DIR / "k8s"


def _container(manifest: str, name: str) -> dict:
    documents = yaml.safe_load_all((K8S_DIR / manifest).read_text(encoding="utf-8"))
    deployment = next(d for d in documents if d and d.get("kind") == "Deployment")
    (container,) = [
        c
        for c in deployment["spec"]["template"]["spec"]["containers"]
        if c["name"] == name
    ]
    return container


def _env_keys(path: str) -> set[str]:
    lines = (K8S_DIR / path).read_text(encoding="utf-8").splitlines()
    return {
        line.split("=", 1)[0]
        for line in lines
        if line and not line.startswith("#") and "=" in line
    }


def _generated_config_maps() -> dict[str, list[str]]:
    kustomization = yaml.safe_load(
        (K8S_DIR / "kustomization.yaml").read_text(encoding="utf-8")
    )
    return {g["name"]: g["envs"] for g in kustomization["configMapGenerator"]}


@unittest.skipUnless(repository_present(), "needs the repository checkout (deploy/)")
class K8sDatabaseNameTest(SimpleTestCase):
    def test_postgres_and_the_backend_read_one_database_name(self):
        postgres = _container("db.yaml", "postgres")
        (database,) = [e for e in postgres["env"] if e["name"] == "POSTGRES_DB"]
        reference = database["valueFrom"]["configMapKeyRef"]
        self.assertEqual("DB_NAME", reference["key"])

        backend = _container("backend.yaml", "backend")
        backend_maps = [
            source["configMapRef"]["name"]
            for source in backend["envFrom"]
            if "configMapRef" in source
        ]
        self.assertIn(reference["name"], backend_maps)

    def test_backend_settings_live_apart_from_the_database_name(self):
        postgres = _container("db.yaml", "postgres")
        (database,) = [e for e in postgres["env"] if e["name"] == "POSTGRES_DB"]
        name = database["valueFrom"]["configMapKeyRef"]["name"]
        maps = _generated_config_maps()

        self.assertNotEqual("backend", name)
        self.assertEqual({"DB_NAME"}, set().union(*map(_env_keys, maps[name])))
        self.assertNotIn("DB_NAME", set().union(*map(_env_keys, maps["backend"])))

    def test_the_probes_check_the_configured_user_and_database(self):
        postgres = _container("db.yaml", "postgres")
        for probe in ("startupProbe", "livenessProbe", "readinessProbe"):
            with self.subTest(probe=probe):
                command = " ".join(postgres[probe]["exec"]["command"])
                self.assertIn('-U "$POSTGRES_USER"', command)
                self.assertIn('-d "$POSTGRES_DB"', command)
