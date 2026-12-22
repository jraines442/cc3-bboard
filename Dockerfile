FROM node:22-alpine

WORKDIR /workspace

COPY package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/database/package.json packages/database/package.json
RUN npm install

COPY . .

EXPOSE 3000 5173
CMD ["npm", "run", "dev"]
