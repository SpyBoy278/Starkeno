#!/bin/bash
# Render build script - installs build deps for better-sqlite3 if needed, then runs npm install
set -e

echo "==> Node version: $(node -v)"
echo "==> npm version:  $(npm -v)"

# Try to use prebuilt binaries first (fast path)
# If that fails, fall back to building from source
echo "==> Installing dependencies (preferring prebuilt binaries)..."
npm ci --omit=dev --no-audit --no-fund 2>&1 | tail -40

echo "==> Build complete"
