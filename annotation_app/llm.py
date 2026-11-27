import requests

from config import KEYS, MODELS

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
SYSTEM_PROMPT = "Answer in no more than 150 words in English."

_GROQ_API_KEY = KEYS.get("GROQ_API_KEY")

# Per-model reasoning settings (see https://console.groq.com/docs/reasoning).
# Both models still reason; these only keep the reasoning text out of the answer.
_MODEL_PARAMS = {
    # gpt-oss returns reasoning in a separate `reasoning` field by default; don't send it at all.
    "gptoss": {"include_reasoning": False},
    # Qwen's default "raw" format puts <think>...</think> inside the answer; hide it.
    "qwen": {"reasoning_format": "hidden"},
}


def generate_output(model_key: str, prompt: str) -> str:
    """Generate a response from one of the configured models via Groq."""
    if not _GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not set (accounts/apikeys.json or environment).")

    _label, model_id = MODELS[model_key]
    payload = {
        "model": model_id,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        **_MODEL_PARAMS.get(model_key, {}),
    }

    response = requests.post(
        url=GROQ_URL,
        headers={
            "Authorization": f"Bearer {_GROQ_API_KEY}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=180,
    )
    if not response.ok:
        # Surface Groq's error message (e.g. 429 rate limit) instead of a bare status code.
        raise RuntimeError(f"Groq API error {response.status_code}: {response.text[:500]}")
    return response.json()["choices"][0]["message"]["content"]
