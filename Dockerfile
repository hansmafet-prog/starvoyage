FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
COPY package.json ./
COPY server.js ./
COPY index.html ./
COPY src ./src
COPY vendor ./vendor
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1
CMD ["node", "server.js"]