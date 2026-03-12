FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MEMORY_DATA_DIR=/app/data

WORKDIR /app

COPY requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY agent.py server.py dashboard.py LICENSE README.md README.zh-CN.md .env.example ./
COPY docs ./docs

EXPOSE 8888

CMD ["python", "server.py", "--port", "8888", "--data-dir", "/app/data", "--auth-db", "/app/data/auth.db"]
