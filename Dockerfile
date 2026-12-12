FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/src SCUT_READ_ONLY=1 SCUT_DB_PATH=/tmp/scut-demo.db
WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt && python -m pip check
COPY --chmod=755 src/ src/
COPY --chmod=755 frontend/ frontend/
COPY --chmod=444 data/processed/scut_insight.db /app/frozen.db
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8000')+'/api/health',timeout=4).close()"
CMD ["sh", "-ec", "cp /app/frozen.db /tmp/scut-demo.db && chmod 600 /tmp/scut-demo.db && exec python -m uvicorn scut_insight.app:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
