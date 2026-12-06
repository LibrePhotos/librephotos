import functools

from constance import settings as constance_settings
from constance.backends.database import DatabaseBackend
from constance.codecs import dumps


class SiteSettingsBackend(DatabaseBackend):
    def get(self, key: str) -> object:
        value: object = super().get(key)
        if value is not None:
            return value
        default = constance_settings.CONFIG[key][0]
        row = self._model(key=self.add_prefix(key), value=dumps(default))
        self._model._default_manager.bulk_create([row], ignore_conflicts=True)
        stored: object = super().get(key)
        return stored

    def replace(self, key: str, expected: object, value: object) -> bool:
        changed = self._model._default_manager.filter(
            key=self.add_prefix(key), value=dumps(expected)
        ).update(value=dumps(value))
        return changed > 0


@functools.cache
def _site_settings() -> SiteSettingsBackend:
    return SiteSettingsBackend()


def replace_setting(key: str, expected: object, value: object) -> bool:
    return _site_settings().replace(key, expected, value)
