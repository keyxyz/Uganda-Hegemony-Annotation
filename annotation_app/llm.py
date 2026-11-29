"""
Model calls via Groq's OpenAI-compatible chat API.

Which models exist, their Groq model ids, any extra request parameters (e.g. reasoning
settings) and the system prompt are all configured by admins in the database (catalog.py).
"""

import requests

import catalog
from config import KEYS

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
TIMEOUT_SECONDS = 180

_GROQ_API_KEY = KEYS.get("GROQ_API_KEY")


def generate_output(model_key: str, prompt: str) -> str:
    """Generate a response from a configured, active model."""
    if not _GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY environment variable is not set.")

    model = catalog.get_model(model_key)
    if not model or not model["active"]:
        raise LookupError("This model isn't available.")

    messages = []
    system_prompt = catalog.get_settings()["system_prompt"].strip()
    if system_prompt:
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": prompt})

    payload = {**model["params"], "model": model["provider_model"], "messages": messages}

    response = requests.post(
        url=GROQ_URL,
        headers={
            "Authorization": f"Bearer {_GROQ_API_KEY}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=TIMEOUT_SECONDS,
    )
    if not response.ok:
        # Surface Groq's error message (e.g. 429 rate limit) instead of a bare status code.
        raise RuntimeError(f"Groq API error {response.status_code}: {response.text[:500]}")
    return response.json()["choices"][0]["message"]["content"]
