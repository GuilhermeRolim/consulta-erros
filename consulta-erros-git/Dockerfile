FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev
COPY . .
# Tudo que precisa ser guardado fica em /data (monte aqui um disco/volume permanente).
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DADOS=/data TZ=America/Sao_Paulo EXIGIR_HTTPS=1
EXPOSE 3000
CMD ["node", "server.js"]
