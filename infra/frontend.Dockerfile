FROM node:24-alpine AS build
WORKDIR /app
ARG BACKEND_INTERNAL_URL=http://backend:7001
ENV BACKEND_INTERNAL_URL=$BACKEND_INTERNAL_URL
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci
COPY frontend frontend
RUN npm run build --workspace frontend

FROM node:24-alpine AS runtime
ARG BACKEND_INTERNAL_URL=http://backend:7001
ENV NODE_ENV=production
ENV BACKEND_INTERNAL_URL=$BACKEND_INTERNAL_URL
WORKDIR /app
COPY --from=build /app/frontend/.next/standalone/package.json ./
COPY --from=build /app/frontend/.next/standalone/node_modules ./node_modules
COPY --from=build /app/frontend/.next/standalone/frontend ./frontend
COPY --from=build /app/frontend/.next/static ./frontend/.next/static
RUN chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node", "frontend/server.js"]
