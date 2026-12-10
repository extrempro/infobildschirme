# Image für Server, Worker und Gateway (gleicher Code, anderer Befehl).
# Bau aus dem Repository-Wurzelverzeichnis: docker build -f deploy/Dockerfile .

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/server/package.json apps/server/
COPY apps/player-web/package.json apps/player-web/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/schedule/package.json packages/schedule/
COPY packages/manifest/package.json packages/manifest/
RUN pnpm install --frozen-lockfile --filter @infobildschirme/server... --filter @infobildschirme/player-web... --filter @infobildschirme/design-tokens
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/server apps/server
# Player-Oberfläche für die Vorschau der Zeitreise (Spec 9.1), dieselbe wie auf den Playern
COPY apps/player-web apps/player-web
# build: SvelteKit-Server und gebündelte Dienste (Worker, Gateway, CA-Werkzeug) in build-dienste/
RUN pnpm --filter @infobildschirme/player-web build \
 && pnpm --filter @infobildschirme/server build \
 && pnpm --filter @infobildschirme/server deploy --prod --legacy /out \
 && rm -rf /out/build /out/build-dienste \
 && cp -r apps/server/build /out/build \
 && cp -r apps/server/build-dienste /out/build-dienste

FROM node:24-bookworm-slim AS runtime
# ffmpeg für den Worker (Videos prüfen und umrechnen, Spec 7.1)
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
# BODY_SIZE_LIMIT: Uploads streamen mit eigenen Grenzen; alle anderen Anfragen begrenzt der
# Server selbst auf 1 MiB.
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 \
    MIGRATIONS_PFAD=/app/migrations \
    BODY_SIZE_LIMIT=Infinity \
    PLAYER_WEB_PFAD=/app/player-web
WORKDIR /app
COPY --from=build --chown=root:root /out/package.json ./package.json
COPY --from=build --chown=root:root /out/node_modules ./node_modules
COPY --from=build --chown=root:root /out/build ./build
COPY --from=build --chown=root:root /out/build-dienste ./build-dienste
COPY --from=build --chown=root:root /out/migrations ./migrations
COPY --from=build --chown=root:root /repo/apps/player-web/dist ./player-web
# Mountpunkte für Medien und Zertifikate; ein neues Volume übernimmt den Eigentümer.
RUN mkdir -p /data/medien /data/zertifikate \
 && chown node:node /data/medien /data/zertifikate \
 && chmod 700 /data/zertifikate
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "build"]
