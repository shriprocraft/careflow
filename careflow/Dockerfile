FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./

FROM base AS build
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && rm -rf .next/cache

FROM base AS runtime
ENV NODE_ENV=production BIND_HOST=0.0.0.0 PORT=3000
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/next.config.mjs /app/tsconfig.json ./
COPY --from=build /app/src/generated ./src/generated
COPY --from=build /app/src/server ./src/server
COPY --from=build /app/scripts/server.ts /app/scripts/admin.ts ./scripts/
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=8s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","--import","tsx","scripts/server.ts"]
