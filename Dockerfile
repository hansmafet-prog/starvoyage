FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4174
COPY package.json ./
COPY server-next.js ./
COPY app-next ./app-next
COPY src ./src
COPY scripts ./scripts
COPY vendor ./vendor
RUN addgroup -S app && adduser -S app -G app && mkdir -p /var/lib/zhiya && chown -R app:app /app /var/lib/zhiya
USER app
VOLUME ["/var/lib/zhiya"]
EXPOSE 4174
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1
CMD ["node", "server-next.js"]