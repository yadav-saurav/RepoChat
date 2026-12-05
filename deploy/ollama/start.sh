#!/bin/sh
set -eu

ollama serve &
ollama_pid=$!
trap 'kill "$ollama_pid" 2>/dev/null || true' TERM INT

until ollama list >/dev/null 2>&1; do
  sleep 2
done

ollama pull "${OLLAMA_EMBEDDING_MODEL:-nomic-embed-text}"
ollama pull "${OLLAMA_CHAT_MODEL:-qwen2.5-coder:0.5b}"

wait "$ollama_pid"
