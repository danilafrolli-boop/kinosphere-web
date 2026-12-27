FROM python:3.12-slim

WORKDIR /app

# Копируем и устанавливаем зависимости с зафиксированными версиями
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Копируем исходный код приложения
COPY . .

# Переменные окружения по умолчанию (переопределяются при запуске)
ENV DB_NAME=kinosphere.db \
    SECRET_PEPPER=kinosphere_docker_secret \
    DEMO_USER_EMAIL=demo@kinosphere.ru \
    DEMO_USER_PASSWORD=DemoUser2026 \
    PORT=8000

EXPOSE 8000

# Запуск Uvicorn с поддержкой переменной окружения PORT от хостинга
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
