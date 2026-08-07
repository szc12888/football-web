FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci
COPY backend backend
RUN npm run build --workspace backend

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci --omit=dev
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/backend/bootstrap.js ./backend/bootstrap.js
COPY --from=build /app/backend/package.json ./backend/package.json
RUN mkdir -p /app/backend/data && chown -R node:node /app
USER node
WORKDIR /app/backend
EXPOSE 7001
CMD ["node", "bootstrap.js"]
