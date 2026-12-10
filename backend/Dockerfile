FROM python:3.11-slim AS wheels
WORKDIR /build
RUN python -m pip install --no-cache-dir pip==26.3 setuptools==84.2.1
COPY backend/requirements-prod.txt ./
RUN python -m pip wheel --no-cache-dir --wheel-dir /wheels -r requirements-prod.txt

FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
RUN groupadd --system talkbuddy && useradd --system --gid talkbuddy --home-dir /app talkbuddy
RUN python -m pip install --no-cache-dir pip==26.3 setuptools==84.2.1
COPY --from=wheels /wheels /wheels
COPY backend/requirements-prod.txt /tmp/requirements-prod.txt
RUN python -m pip install --no-cache-dir --no-index --find-links=/wheels -r /tmp/requirements-prod.txt \
    && rm -rf /wheels /tmp/requirements-prod.txt
COPY --chown=talkbuddy:talkbuddy backend/app /app/backend/app
COPY --chown=talkbuddy:talkbuddy backend/alembic /app/backend/alembic
COPY --chown=talkbuddy:talkbuddy backend/alembic.ini /app/backend/alembic.ini
COPY --chown=talkbuddy:talkbuddy shared /app/shared
USER talkbuddy
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--ws", "websockets", "--ws-max-size", "1048576", "--ws-max-queue", "4", "--proxy-headers", "--forwarded-allow-ips", "*", "--no-access-log"]
