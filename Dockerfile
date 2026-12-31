FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 libgl1 libegl1 libgles2 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src/ ./src/
COPY models/ ./models/
COPY data/ ./data/
COPY run_server.py .

# Fail fast during build if MediaPipe HandLandmarker cannot load native GL/EGL libs
RUN python -c "from src.sign.signframe_pipeline import HandTracker; ht = HandTracker(); assert ht.landmarker is not None, 'MediaPipe HandLandmarker failed to initialize'"

ENV PORT=8000
EXPOSE 8000

CMD ["sh", "-c", "python run_server.py --host 0.0.0.0 --port ${PORT:-8000}"]
