import json
import os
import re

from .http_client import post_json


def request_text(messages, **params):
    url = os.environ["MODEL_BASE_URL"].rstrip("/")
    name = os.environ["MODEL_NAME"]
    if not (url and name):
        raise RuntimeError("请配置模型地址和模型名")
    response = post_json(f"{url}/chat/completions", {
        "model": name, "messages": messages, **params,
    }, os.getenv("MODEL_API_KEY"), timeout=60)
    text = response["choices"][0]["message"]["content"]
    if not isinstance(text, str) or not text.strip():
        raise RuntimeError("模型未返回文本")
    text = re.sub(r"<(think|details)\b[^>]*>.*?</\1>", "", text, flags=re.I | re.S)
    return re.split(r"</think>", text, flags=re.I)[-1].strip()


def decode_object(text):
    start = text.find("{")
    if start != -1:
        decoder = json.JSONDecoder()
        for candidate in (text[start:], text[start:].translate(str.maketrans("“”", '""'))):
            try:
                obj, _ = decoder.raw_decode(candidate)
                return obj
            except json.JSONDecodeError:
                continue
    raise RuntimeError("模型未返回有效的 JSON 对象")


def render_messages(templates, values):
    return [
        {"role": role, "content": re.sub(
            r"{{#([^#]+)#}}", lambda match: values[match[1]], template
        )}
        for role, template in templates
    ]
