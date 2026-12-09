# syntax=docker/dockerfile:1

FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS dependencies
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends g++ make python3 \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json .npmrc ./
COPY patches ./patches
RUN npm ci --include=dev

FROM dependencies AS test
ENV CI=true
COPY . .
CMD ["npm", "test", "--", "--watchAll=false"]

FROM dependencies AS browser-test
RUN npx playwright install --with-deps chromium
ENV CI=true
COPY . .
CMD ["npm", "test", "--", "--watchAll=false"]

FROM dependencies AS build
ENV NODE_ENV=production
ENV GENERATE_SOURCEMAP=false
COPY . .
RUN npm run test:runtime-config && npm run build

FROM node:22.23.5-trixie-slim@sha256:f0960f8dc047f358e3fb428f36ccba21732194fa5f0cac849f401e63e62fb9e6 AS production
WORKDIR /app
ENV NODE_ENV=production
ENV REQUIRE_RUNTIME_CONFIG=true
# Refresh OS security packages for each release revision instead of reusing an older apt layer.
ARG IMAGE_REVISION=local
RUN apt-get update \
  && apt-get install -y --no-install-recommends --only-upgrade \
    apt libapt-pkg7.0 \
    libc6 libc-bin libssl3t64 openssl-provider-legacy perl-base gzip libpcre2-8-0 libsqlite3-0 zlib1g \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /opt/yarn-* \
  && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/corepack
ENV IMAGE_REVISION=$IMAGE_REVISION
COPY --from=build /app/build ./build
COPY --from=build /app/server.built.js ./server.built.js
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then(r => { if (r.status !== 204) process.exit(1) }).catch(() => process.exit(1))"]
CMD ["node", "server.built.js"]
