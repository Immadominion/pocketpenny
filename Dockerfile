# Penny is built in /srv/penny on purpose. Hosts like to use /app, and there this version of Next
# mixes up our /app page with the folder and leaves out the main stylesheet.
FROM node:24-slim
WORKDIR /srv/penny
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# read when Penny is built, not when it starts
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_TEXT_PENNY_URL
RUN npm run build
ENV NODE_ENV=production
# exec, so Penny itself hears the host say stop
CMD ["sh", "-c", "exec node node_modules/next/dist/bin/next start -p ${PORT:-5210}"]
