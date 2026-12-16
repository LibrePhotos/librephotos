#!/bin/bash
# Setup script for running Django tests outside of the Docker container.
# Run this once before running tests for the first time on a new machine.
#
# Usage:
#   bash scripts/setup_test_env.sh
#
# After running this script, run tests with:
#   DJANGO_SETTINGS_MODULE=librephotos.settings.test_sqlite python manage.py test api.tests

set -e

# Determine how to run privileged commands
SUDO=""
if command -v perl >/dev/null 2>&1; then
    echo "==> perl is already installed, skipping system packages."
elif [ "$(id -u)" -ne 0 ]; then
    if command -v sudo >/dev/null 2>&1; then
        SUDO="sudo"
    else
        echo "WARNING: Not running as root and sudo is not available." >&2
        echo "         Skipping system package installation." >&2
        echo "         Please install these packages manually as root:" >&2
        echo "           perl" >&2
    fi
fi

if ! command -v perl >/dev/null 2>&1 && { [ -n "$SUDO" ] || [ "$(id -u)" -eq 0 ]; }; then
    echo "==> Installing system dependencies..."
    $SUDO apt-get update -qq
    # perl for the ExifTool wheel; everything else comes from pip.
    $SUDO apt-get install -y --no-install-recommends perl
fi

echo "==> Installing Python dependencies..."
# Install inside an active virtualenv if one is available; otherwise fall back
# to --user to avoid modifying the system Python installation.
if [ -n "${VIRTUAL_ENV:-}" ]; then
    pip install --no-cache-dir -r requirements.txt -r requirements.dev.txt
    pip install --no-cache-dir --no-deps -r requirements.nodeps.txt
else
    echo "  (No virtualenv active — using --user install to avoid modifying system Python)"
    pip install --no-cache-dir --user -r requirements.txt -r requirements.dev.txt
    pip install --no-cache-dir --user --no-deps -r requirements.nodeps.txt
fi

echo "==> Creating test runtime directories..."
mkdir -p /tmp/librephotos/logs /tmp/librephotos/protected_media /tmp/librephotos/data

echo ""
echo "Setup complete!"
echo ""
echo "Run tests with:"
echo "  BASE_LOGS=/tmp/librephotos/logs BASE_DATA=/tmp/librephotos SECRET_KEY=test-secret-key DJANGO_SETTINGS_MODULE=librephotos.settings.test_sqlite python manage.py test api.tests"
echo ""
echo "Run a single test module:"
echo "  BASE_LOGS=/tmp/librephotos/logs BASE_DATA=/tmp/librephotos SECRET_KEY=test-secret-key DJANGO_SETTINGS_MODULE=librephotos.settings.test_sqlite python manage.py test api.tests.metadata.test_photo_metadata"
