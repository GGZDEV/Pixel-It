# Pixel Plan — production image: built front-end served by `vite preview`,
# which also hosts the /api plugin (plans, settings, Home Assistant publication).
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PIXEL_DATA_DIR=/data
COPY package.json package-lock.json ./
# devDependencies (vite) are required at runtime: preview server + card build on "Publier".
RUN npm ci --include=dev && npm cache clean --force
COPY . .
# Worktrees may be checked out with mode 600: make sources readable by the "node" user.
RUN chmod -R a+rX /app && npm run build \
 && mkdir -p /app/seed && cp -r plans /app/seed/plans \
 && mkdir -p /data && chown -R node:node /data /app
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint-pixel.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint-pixel.sh
USER node
EXPOSE 5190
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/docker-entrypoint-pixel.sh"]
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "5190", "--strictPort"]
