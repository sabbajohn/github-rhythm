FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4173 HOST=0.0.0.0
COPY --chown=node:node ./server.mjs ./profile-calendar.mjs ./public-calendar-source.mjs ./
COPY --chown=node:node ./lib/ ./lib/
COPY --chown=node:node ./experimental/github-app/ ./experimental/github-app/
COPY --chown=node:node ./public/ ./public/
COPY --chown=node:node ./package.json ./
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz',{signal:AbortSignal.timeout(2500)}).then(r=>{if(!r.ok)process.exit(1)},()=>process.exit(1))"
CMD ["node","server.mjs"]
