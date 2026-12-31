# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY scripts/create-admin.ts scripts/migrate.ts scripts/postgres-backup.ts scripts/reset-admin-mfa.ts scripts/seed.ts scripts/seed-credit-catalog.ts scripts/backfill-phone-identity.ts ./scripts/
COPY scripts/docker-entrypoint.sh ./scripts/
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN apk add --no-cache postgresql16-client \
    && mkdir -p /var/backups/soma /data/case-packages \
    && chown node:node /var/backups/soma /data/case-packages
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY migrations ./migrations
COPY seeds ./seeds
COPY admin ./admin
COPY scripts/docker-entrypoint.sh ./scripts/
RUN chmod -R a+rX /app

USER node
EXPOSE 8088

CMD ["sh", "scripts/docker-entrypoint.sh"]
