# syntax=docker/dockerfile:1
# Base image pinned by digest (node:22-alpine); Dependabot's docker ecosystem keeps it current.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
# tsc -b builds shared → server (and type-checks tests), then Vite builds the client.
RUN npm run build

FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
# client/package.json is copied only so npm ci matches the lockfile; no client packages are installed.
COPY client/package.json client/
RUN npm ci --omit=dev --workspace server --workspace shared --include-workspace-root=false \
  && npm cache clean --force
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
# Numeric, so orchestrators that require runAsNonRoot can verify it (uid 1000 is the node user in the official node:alpine image used here).
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/api/v1/health"]
CMD ["node", "server/dist/main.js"]
