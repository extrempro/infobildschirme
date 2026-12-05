# Image für Server und Worker (gleicher Code, anderer Befehl).
# Bau aus dem Repository-Wurzelverzeichnis: docker build -f deploy/Dockerfile .

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/server/package.json apps/server/
COPY packages/design-tokens/package.json packages/design-tokens/
RUN pnpm install --frozen-lockfile --filter @infobildschirme/server... --filter @infobildschirme/design-tokens
COPY tsconfig.base.json ./
COPY packages/design-tokens packages/design-tokens
COPY apps/server apps/server
RUN pnpm --filter @infobildschirme/design-tokens build \
 && pnpm --filter @infobildschirme/server build \
 && pnpm --filter @infobildschirme/server deploy --prod --legacy /out \
 && rm -rf /out/build && cp -r apps/server/build /out/build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=root:root /out/package.json ./package.json
COPY --from=build --chown=root:root /out/node_modules ./node_modules
COPY --from=build --chown=root:root /out/build ./build
COPY --from=build --chown=root:root /out/src ./src
COPY --from=build --chown=root:root /out/migrations ./migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "build"]
