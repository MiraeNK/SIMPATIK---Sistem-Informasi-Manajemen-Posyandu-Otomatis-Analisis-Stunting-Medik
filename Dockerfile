# Multi-stage build SIMPATIK Posyandu (Web SPA + REST API Node.js 24)
# Build:  docker compose up -d --build

FROM node:24-alpine AS client-build
WORKDIR /src/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
COPY server/db/data/who-lms.json /src/server/db/data/who-lms.json
ARG VITE_ALAMAT_PUBLIK=""
ENV VITE_ALAMAT_PUBLIK=${VITE_ALAMAT_PUBLIK}
RUN npm run build

# Demo statis berdata anonim (target `demo`, dipakai docker-compose.demo.yml).
FROM client-build AS demo-build
RUN npm run demo:build

FROM nginx:1.28-alpine AS demo
COPY --from=demo-build /src/client/dist-demo /usr/share/nginx/html

FROM node:24-alpine AS server-deps
WORKDIR /src/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime
WORKDIR /app

COPY --from=server-deps /src/server/node_modules ./server/node_modules
COPY server/package.json server/package-lock.json ./server/
COPY server/src ./server/src
COPY server/db ./server/db
COPY server/sop ./server/sop
COPY --from=client-build /src/client/dist ./client/dist
COPY docker/entrypoint.sh /app/docker/entrypoint.sh

RUN chmod +x /app/docker/entrypoint.sh \
    && mkdir -p /data/rilis-apk \
    && chown -R node:node /app /data

USER node

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321 \
    WEB_DIST=/app/client/dist \
    RILIS_APK_DIR=/data/rilis-apk \
    TRUST_PROXY=1 \
    COOKIE_SECURE=auto \
    AUTO_MIGRATE=true \
    AUTO_SEED_LMS=true

EXPOSE 4321

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4321)+'/api/v1/kesehatan').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/app/docker/entrypoint.sh"]
