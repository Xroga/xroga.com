# syntax = docker/dockerfile:1

ARG NODE_VERSION=22.21.1
FROM node:${NODE_VERSION}-slim AS base

LABEL fly_launch_runtime="Node.js"

WORKDIR /app

ENV NODE_ENV="production"
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

FROM base AS build

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y build-essential node-gyp pkg-config python-is-python3

COPY package.json package-lock.json ./
COPY scripts/cline-git-compat.mjs ./scripts/cline-git-compat.mjs
COPY scripts/security-dependency-patches.mjs ./scripts/security-dependency-patches.mjs
COPY vendor/cline ./vendor/cline

RUN npm ci --include=dev

COPY . .

RUN npm run build

RUN test -f dist/index.js || (echo "ERROR: dist/index.js missing — production deploys run from the repo root with: fly deploy . --config fly.api.toml -a xroga-api" && exit 1)

RUN npm prune --omit=dev

FROM base

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y ffmpeg tesseract-ocr pandoc libimage-exiftool-perl && \
    rm -rf /var/lib/apt/lists/*

COPY --from=build /app /app

EXPOSE 8080

# The default heap limit on a 1 GiB machine is about 650 MB; several builds at once passed it and the process died with every
# build in it (2026-12-31).
CMD [ "node", "--max-old-space-size=768", "dist/index.js" ]
