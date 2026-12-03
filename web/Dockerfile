FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
RUN groupadd --gid 10001 nerva \
    && useradd --uid 10001 --gid nerva --no-create-home nerva \
    && mkdir -p /var/lib/nerva/artifacts \
    && chown -R nerva:nerva /var/lib/nerva \
    && chmod 700 /var/lib/nerva /var/lib/nerva/artifacts
COPY --from=build --chown=nerva:nerva /app/.next/standalone ./
COPY --from=build --chown=nerva:nerva /app/.next/static ./.next/static
COPY --chown=nerva:nerva scripts/doctor-production.mjs ./scripts/doctor-production.mjs
USER 10001:10001
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD node scripts/doctor-production.mjs --check-storage --check-health --base-url http://127.0.0.1:3000
CMD ["sh", "-c", "node scripts/doctor-production.mjs --check-storage && exec node server.js"]
