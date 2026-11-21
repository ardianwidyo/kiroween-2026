# Phantom Pipes: the built web app and the API in one image (Hugging Face Space or Render).

FROM node:22-slim AS web
WORKDIR /repo
COPY packages packages
COPY apps/web apps/web
RUN cd apps/web && npm ci && npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY apps/api apps/api
RUN uv sync --frozen --no-dev
COPY --from=web /repo/apps/web/dist apps/web/dist

# No AI credentials on a public demo: the example séances still work from their saved answers.
ENV PHANTOM_MEDIUM_PROVIDER=off
CMD ["sh", "-c", "/app/.venv/bin/fastapi run apps/api/server/main.py --host 0.0.0.0 --port ${PORT:-7860}"]
