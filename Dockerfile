FROM node:18-alpine

WORKDIR /app

# Install dependencies first (caching)
COPY package*.json ./
RUN npm install --production

# Copy source code
COPY . .

# Environment Defaults
ENV PORT=8787
ENV NODE_ENV=production

# Create persistence directory
RUN mkdir -p /app/jarbas_memory

EXPOSE 8787

CMD ["node", "src/index.js"]
