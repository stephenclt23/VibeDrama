# Docker Deployment Guide

Run **CineDraft Studio (劇影工坊)** in production using Docker or Docker Compose.

## Quick Start (Docker Compose)

1. Optional: copy `.env.example` to `.env` to configure `PORT` (defaults to `3002`), `GEMINI_API_KEY`, and `CUSTOM_AI_API_TOKEN` (optional Bearer token for OpenAI-compatible or authenticated Ollama endpoints):

   ```bash
   cp .env.example .env
   ```

2. Build and start the container:

   ```bash
   docker compose up --build -d
   ```

3. Open `http://localhost:3002` (or your configured `PORT`) in your browser.

To stop the container:

```bash
docker compose down
```

## Standalone Docker

```bash
docker build -t cinedraft-studio .
docker run -d \
  --name cinedraft-studio \
  -p 3002:3002 \
  -v ./data:/app/data \
  --add-host=host.docker.internal:host-gateway \
  -e PORT=3002 \
  -e GEMINI_API_KEY="your_api_key_here" \
  -e CUSTOM_AI_API_TOKEN="your_custom_ai_token_here" \
  -e APP_URL="http://localhost:3002" \
  cinedraft-studio
```

## Connecting to Host ComfyUI / Ollama

Because the app runs inside a container, `localhost` refers to the container itself. Use `host.docker.internal` in **Settings** and **ComfyUI** inside the app:

- **ComfyUI**: `http://host.docker.internal:8188`
- **Ollama (OpenAI-compatible)**: `http://host.docker.internal:11434/v1`

Ensure ComfyUI (`--listen 0.0.0.0`) or Ollama (`OLLAMA_HOST=0.0.0.0`) accepts connections from the Docker bridge network on the host machine.

## Data Persistence

`docker-compose.yml` mounts `./data` on the host to `/app/data` in the container. On Linux hosts, ensure `./data` is writable by the container's `node` user (`uid 1000`, e.g., `mkdir -p data && chown 1000:1000 data`).

Currently, projects, generated assets, saved ComfyUI workflows, agent overrides, and theme preferences are stored in the browser (`IndexedDB` and `localStorage`), so container rebuilds or restarts do not erase client data. No secrets are baked into the image.
