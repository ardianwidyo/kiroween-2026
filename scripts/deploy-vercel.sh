#!/usr/bin/env bash
# Assemble a Vercel project in .deploy-vercel/ (web app built, API as one FastAPI function).
# Usage: scripts/deploy-vercel.sh        then:  cd .deploy-vercel && npx vercel deploy --prod
# Set DATABASE_URL (a Neon/Postgres address) in the Vercel project's environment variables,
# otherwise published pipes live in a temporary SQLite file and vanish between cold starts.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/.deploy-vercel"

(cd "$root/apps/web" && npm ci && npm run build)

rm -rf "$out"
mkdir -p "$out/apps" "$out/packages"
cp -r "$root/apps/api" "$out/apps/api"
mkdir -p "$out/apps/web"
cp -r "$root/apps/web/dist" "$out/apps/web/dist"
cp -r "$root/packages/pipe-schema" "$out/packages/pipe-schema"
find "$out" \( -name tests -o -name __pycache__ -o -name .pytest_cache \) -type d -prune -exec rm -rf {} +
rm -f "$out/apps/api/pyproject.toml"

cat > "$out/requirements.txt" <<'EOF'
fastapi
pydantic>=2
httpx
feedparser
python-dateutil
google-re2
jsonschema
slowapi
anthropic[bedrock]>=2.10.0
sqlalchemy[asyncio]>=2.1.9
aiosqlite>=0.22.1
psycopg[binary]>=3.3.9
EOF

cat > "$out/vercel.json" <<'EOF'
{
  "functions": { "app.py": { "maxDuration": 60, "includeFiles": "{apps,packages}/**" } }
}
EOF

# Serverless hosts may not run the ASGI lifespan, which this app needs (HTTP client, publish
# store). This wrapper starts it on the first request and ignores the platform's lifespan.
cat > "$out/app.py" <<'EOF'
import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "apps" / "api"))
os.environ.setdefault("PHANTOM_MEDIUM_PROVIDER", "off")
os.environ.setdefault("PHANTOM_DB_PATH", "/tmp/phantom.db")

from server.main import app as inner  # noqa: E402


class StartOnFirstRequest:
    def __init__(self, wrapped):
        self.wrapped = wrapped
        self.lock = asyncio.Lock()
        self.started = False

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            while True:
                message = await receive()
                if message["type"] == "lifespan.startup":
                    await send({"type": "lifespan.startup.complete"})
                else:
                    await send({"type": "lifespan.shutdown.complete"})
                    return
        if not self.started:
            async with self.lock:
                if not self.started:
                    self.context = self.wrapped.router.lifespan_context(self.wrapped)
                    await self.context.__aenter__()
                    self.started = True
        await self.wrapped(scope, receive, send)


app = StartOnFirstRequest(inner)
EOF
echo "Ready: cd .deploy-vercel && npx vercel deploy --prod"
