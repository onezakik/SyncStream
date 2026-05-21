FROM node:18-alpine

WORKDIR /app

# Копируем package.json
COPY package*.json ./

# Используем npm install (не требует package-lock.json)
RUN npm install --only=production

# Копируем остальные файлы
COPY . .

EXPOSE 3001

CMD ["node", "server.js"]