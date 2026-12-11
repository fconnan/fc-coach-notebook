FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY scripts ./scripts
RUN npm ci
COPY . .
RUN npm run build
ENV HOST=0.0.0.0
ENV PORT=3000
ENV BODY_SIZE_LIMIT=32M
ENV FC_DATA_DIR=/data
EXPOSE 3000
CMD ["node", "build"]
