# ---------- build ----------
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --ignore-scripts
COPY shared shared
COPY server server
COPY web web
RUN cd server && npx prisma generate && cd .. && npm run build

# ---------- runtime ----------
FROM node:22-slim
ENV NODE_ENV=production PORT=8080 NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
# Fetch Prisma's migration engine now, so a new container does not download it on every start
RUN npm ci --omit=dev --ignore-scripts -w server && npm rebuild @prisma/engines && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/src/generated server/src/generated
COPY --from=build /app/web/dist web/dist
COPY server/prisma server/prisma
COPY server/prisma.config.ts server/
COPY server/src server/src
COPY shared shared
COPY docker-entrypoint.sh ./
# Strip Windows line endings, in case the script was saved or checked out with CRLF
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh && chown -R node:node /app
USER node
EXPOSE 8080
ENTRYPOINT ["./docker-entrypoint.sh"]
