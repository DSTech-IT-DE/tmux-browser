FROM ubuntu:26.04
RUN apt-get update && apt-get install -y --no-install-recommends nginx openssl python3 tmux ttyd && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY bridge.py nginx.conf index.html app.js style.css /app/
CMD ["python3", "/app/bridge.py"]
