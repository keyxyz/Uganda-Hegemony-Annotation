"""Model calls via Groq's OpenAI-compatible chat API. Models and the system prompt are configured in the database."""

import requests

import config
from services import catalog

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
TIMEOUT_SECONDS = 180


class ModelError(Exception):
    pass


def generate(model: dict, prompt: str) -> str:
    if not config.GROQ_API_KEY:
        raise ModelError("GROQ_API_KEY is not set on the server.")

    messages = []
    system_prompt = catalog.settings()["system_prompt"].strip()
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})

    try:
        response = requests.post(
            GROQ_URL,
            headers={"Authorization": f"Bearer {config.GROQ_API_KEY}"},
            json={**model["params"], "model": model["provider_model"], "messages": messages},
            timeout=TIMEOUT_SECONDS,
        )
    except requests.RequestException as e:
        raise ModelError(f"Couldn't reach the model provider: {e}")
    if not response.ok:
        # Surface Groq's message (e.g. a 429 rate limit) instead of a bare status code.
        raise ModelError(f"Model provider error {response.status_code}: {response.text[:500]}")
    try:
        return response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError):
        raise ModelError("The model provider returned an unexpected response.")
