# syntax=docker/dockerfile:1
# Production image. Targets: `runner` (the site) and `tools` (migrations,
# accounts, backup upload). See docs/deploy.md.

# Debian, not Alpine: sharp and Prisma ship glibc builds.
ARG NODE_IMAGE=node:26.15.1-trixie-slim
ARG PNPM_VERSION=12.30.1

FROM ${NODE_IMAGE} AS deps
ARG PNPM_VERSION
WORKDIR /app
# Node 26 ships without corepack.
RUN npm install -g pnpm@${PNPM_VERSION}
# `postinstall` runs `prisma generate`, which needs the schema and config.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Not secrets: they are inlined into the browser bundle (NEXT_PUBLIC_CDN_URL)
# or into the security headers, which next.config.ts fixes at build time.
ARG APP_ORIGIN
ARG NEXT_PUBLIC_CDN_URL
ARG B2_ENDPOINT
RUN test -n "$APP_ORIGIN" && test -n "$NEXT_PUBLIC_CDN_URL" && test -n "$B2_ENDPOINT" \
  || (echo "Build args APP_ORIGIN, NEXT_PUBLIC_CDN_URL and B2_ENDPOINT are required" && exit 1)
# `next build` imports route modules, and src/server/env.ts validates the
# environment on import. These placeholders pass that check during the build
# only: the server reads the real values from its own environment at runtime,
# and no value below is a real credential.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
  SESSION_SECRET=build-time-placeholder-not-a-secret-000 \
  CONTACT_EMAIL=build@example.invalid \
  STORAGE_DRIVER=b2 B2_REGION=build B2_KEY_ID=build B2_APPLICATION_KEY=build \
  B2_PRIVATE_BUCKET=build B2_PUBLIC_BUCKET=build \
  VIDEO_DRIVER=bunny BUNNY_LIBRARY_ID=build BUNNY_API_KEY=build \
  BUNNY_WEBHOOK_SECRET=build BUNNY_TOKEN_KEY=build \
  pnpm build

# One-off commands: `docker compose run --rm tools pnpm …`
FROM build AS tools
ENV NODE_ENV=production

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
  HOSTNAME=0.0.0.0 \
  PORT=3000 \
  NEXT_TELEMETRY_DISABLED=1
# The project has no public/ folder; static assets live in .next/static.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
