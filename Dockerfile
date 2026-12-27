# Built in /srv/pennywise on purpose. Built in /app, as hosts like to do, the pages came out without
# the main stylesheet. Our own app folder is probably why (docs/DECISIONS.md, 9). npm run check looks for it.
FROM node:24-slim
WORKDIR /srv/pennywise
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# read when it is built, not when it starts
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_CHAT_URL
# practice or real. It does not start when this and the server's own setting differ
ARG NEXT_PUBLIC_MONEY
# the live site never goes up in the wrong letters: no fonts, no build
RUN npm run fonts && npm run build
ENV NODE_ENV=production
# exec, so the server itself hears the host say stop
CMD ["sh", "-c", "exec node node_modules/next/dist/bin/next start -p ${PORT:-5210}"]
