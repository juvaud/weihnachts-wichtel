FROM node:22-bookworm-slim AS build
# better-sqlite3 compiles its native module on install; the runtime image needs none of this.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
	&& rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
	PORT=3000 \
	DATABASE_PATH=/data/wichtel.db
# Image uploads; the app itself accepts up to 6 MB per image
ENV BODY_SIZE_LIMIT=8M
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/build build
COPY scripts scripts

RUN mkdir /data && chown node:node /data && chmod +x scripts/entrypoint.sh
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
	CMD node -e "fetch('http://127.0.0.1:3000/login').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
# Starts as root only to fix /data ownership, then runs the app as `node`.
ENTRYPOINT ["/app/scripts/entrypoint.sh"]
CMD ["node", "build"]
