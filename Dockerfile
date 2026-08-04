# Build stage. The dev install needs a native toolchain: better-sqlite3 ships
# no musl prebuilds, so it compiles from source on alpine. `npm ci` also fires
# the prepare hook, which vendors Scalar into static/vendor/ — that runs
# before the source COPY, which is fine (the script mkdirs its target and the
# later COPY merges directories; .dockerignore keeps the context's gitignored
# static/vendor out of the way). vite build then bakes static/ into
# build/client, so the runtime stage needs no static/ at all.
FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Prune in place instead of a second install: keeps the compiled
# better-sqlite3 binary, and no lifecycle hooks re-run.
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# package.json must ship: build/index.js is ESM and resolves as such only
# under its "type": "module". drizzle/ must ship: the app applies pending
# migrations from it at boot. migrate.mjs is the manual variant of the same.
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts/migrate.mjs ./scripts/migrate.mjs
# Owned by the unprivileged user before first use, so a named volume mounted
# at /data inherits writable ownership.
RUN mkdir -p /data && chown node:node /data
USER node
ENV DATABASE_URL=/data/hashboard.db
# Attachment bytes share the database's volume, so one backup of /data captures
# both — a snapshot holding rows whose files live elsewhere restores to a set of
# broken download links.
ENV ATTACHMENTS_DIR=/data/attachments
# adapter-node's default body cap is 512K, which every upload larger than a
# small screenshot exceeds; the real per-actor limit is MAX_UPLOAD_MB, enforced
# in the service where it can differ for anonymous visitors.
ENV BODY_SIZE_LIMIT=32M
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
	CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/v1/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "build/index.js"]
