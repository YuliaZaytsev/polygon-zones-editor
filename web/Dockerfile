FROM node:22.22.0-bookworm-slim AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY shared/config.json /app/shared/
COPY web/angular.json web/tsconfig.json web/tsconfig.app.json ./
COPY web/public/ public/
COPY web/src/ src/
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30.0-alpine
COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist/polygon-zones-web/browser/ /usr/share/nginx/html/
