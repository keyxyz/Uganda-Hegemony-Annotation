import requests

from config import KEYS, MODELS

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
SYSTEM_PROMPT = "Answer in no more than 150 words in English."

# The OpenRouter key was historically stored as OPENAI_API_KEY; accept either name.
_OPENROUTER_API_KEY = KEYS.get("OPENROUTER_API_KEY") or KEYS.get("OPENAI_API_KEY")

# Models that accept OpenRouter's reasoning toggle.
_REASONING_MODELS = {"gptoss", "deepseek"}


def generate_output(model_key: str, prompt: str) -> str:
    """Generate a response from one of the configured models via OpenRouter."""
    _label, model_id = MODELS[model_key]
    payload = {
        "model": model_id,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
    }
    if model_key in _REASONING_MODELS:
        payload["reasoning"] = {"enabled": True}

    response = requests.post(
        url=OPENROUTER_URL,
        headers={
            "Authorization": f"Bearer {_OPENROUTER_API_KEY}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=180,
    )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"]
