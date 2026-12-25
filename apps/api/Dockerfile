# Build from repository root: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.6.0 --activate
RUN apk add --no-cache openssl
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec prisma generate
RUN pnpm --filter @folio/api build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=4000
WORKDIR /app
# Poppler is required by the protected-reader worker to render PDF pages.
# libstdc++ is required by native Node modules such as argon2 on Alpine.
RUN apk add --no-cache poppler-utils libstdc++ openssl \
  && addgroup -S folio \
  && adduser -S folio -G folio
# pnpm keeps package payloads in the root virtual store and app-level symlinks
# under apps/api/node_modules. Both are required at runtime.
COPY --from=build --chown=folio:folio /workspace/node_modules ./node_modules
COPY --from=build --chown=folio:folio /workspace/apps/api/node_modules ./apps/api/node_modules
COPY --from=build --chown=folio:folio /workspace/apps/api/dist ./apps/api/dist
COPY --from=build --chown=folio:folio /workspace/prisma ./prisma
COPY --from=build --chown=folio:folio /workspace/scripts ./scripts
COPY --from=build --chown=folio:folio /workspace/package.json ./package.json
USER folio
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
