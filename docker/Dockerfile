# One image definition for every Relay service; APP selects the entrypoint and the
# "web" target builds the Next.js dashboard instead.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY packages ./packages
COPY apps ./apps
COPY tools ./tools
RUN pnpm install --frozen-lockfile
RUN pnpm -r --if-present build

FROM build AS web
# The dashboard imports the DB/auth seam at build time, so the env schema needs
# values. These are build-only placeholders; real values come from the runtime env.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    REDIS_URL=redis://127.0.0.1:6379 \
    API_KEY_PEPPER=build-only-pepper-placeholder-0000000000 \
    SECRETS_ENCRYPTION_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY= \
    API_PORT=3000 \
    API_METRICS_PORT=9100 \
    RELAY_METRICS_PORT=9101 \
    WORKER_METRICS_PORT=9102
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app /app
ARG APP=api
ENV APP=${APP}
CMD ["sh", "-c", "exec node apps/${APP}/dist/index.js"]

FROM base AS dashboard
ENV NODE_ENV=production
COPY --from=web /app /app
EXPOSE 3001
CMD ["pnpm", "start"]
