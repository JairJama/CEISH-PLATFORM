FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY --from=oven/bun:1.4.5-debian /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
# Prisma 5.x necesita OpenSSL para seleccionar y cargar el query engine
# compatible con Debian Bookworm (libssl.so.3).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && bun install --frozen-lockfile

COPY prisma ./prisma
RUN bun run prisma:generate

COPY . .
RUN bun run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app
COPY --from=oven/bun:1.4.5-debian /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* \
  && bun install --frozen-lockfile --production
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=build /app/dist ./dist
COPY --from=build /app/annex-templates ./annex-templates

EXPOSE 3000
CMD ["node", "dist/main"]
