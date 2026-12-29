"""Read OpenAI-compatible SSE and expose only visible replies to clients."""
import json
import os
import re
from contextlib import closing
from urllib.error import HTTPError
from urllib.request import urlopen

from fastapi.responses import StreamingResponse

from .http_client import json_request
from .workflow_model import request_text


def upstream(messages):
    url = os.environ["MODEL_BASE_URL"].rstrip("/") + "/chat/completions"
    payload = {"model": os.environ["MODEL_NAME"], "messages": messages, "stream": True}
    request = json_request(url, payload, os.getenv("MODEL_API_KEY"))
    try:
        response = urlopen(request, timeout=60)
    except HTTPError as exc:
        # Only retry a rejected format, never replay a partially executed workflow.
        if exc.code not in (400, 422):
            raise
        exc.close()
        yield request_text(messages)
        return
    with response:
        if "application/json" in response.headers.get("Content-Type", "").lower():
            yield json.load(response)["choices"][0]["message"]["content"]
            return
        for line in response:
            if not line.startswith(b"data:"):
                continue
            data = line[5:].strip()
            if data == b"[DONE]":
                return
            if not data:
                continue
            event = json.loads(data)
            if event.get("error"):
                raise RuntimeError("模型请求失败")
            choices = event.get("choices")
            if not choices:
                continue
            choice = choices[0]
            delta = choice.get("delta") or choice.get("message") or {}
            content = delta.get("content")
            if isinstance(content, str) and content:
                yield content
            if choice.get("finish_reason"):
                if choice["finish_reason"] != "stop":
                    raise RuntimeError("模型输出未完成")
                return
    raise RuntimeError("模型连接中断")


_TAG = re.compile(r"<(/?)(think|details)\b[^>]*>", re.I)
_PREFIX = re.compile(r"^</?(?:think|details)\b", re.I)


def visible(chunks):
    """Hold split tag boundaries, suppress reasoning and nested details."""
    pending = ""
    level = 0
    for chunk in chunks:
        pending += chunk
        while pending:
            pos = pending.find("<")
            if pos != 0:
                text, pending = (pending, "") if pos < 0 else (pending[:pos], pending[pos:])
                if not level:
                    yield text
                continue
            match = _TAG.match(pending)
            if match:
                level = max(0, level + (-1 if match[1] else 1))
                pending = pending[match.end():]
            elif ">" not in pending and (len(pending) < 10 or _PREFIX.match(pending)):
                break
            else:
                if not level:
                    yield "<"
                pending = pending[1:]
    if not level and pending and not _PREFIX.match(pending):
        yield pending


_ANSWER = re.compile(r'^\s*(?:\x60{3}(?:json)?\s*)?\{\s*"answer"\s*:\s*"', re.I)
_ESCAPE = re.compile(r'\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})')


class AnswerDecoder:
    """Incrementally read the first answer string, never tool fields or arguments."""
    def __init__(self):
        self.buffer = ""
        self.started = False
        self.finished = False

    def feed(self, chunk):
        if self.finished:
            return ""
        self.buffer += chunk
        if not self.started:
            match = _ANSWER.match(self.buffer)
            if not match:
                if len(self.buffer) > 128:
                    self.finished = True
                return ""
            self.buffer = self.buffer[match.end():]
            self.started = True
        pos = 0
        while pos < len(self.buffer):
            if self.buffer[pos] == '"':
                self.finished = True
                break
            if self.buffer[pos] != "\\":
                pos += 1
                continue
            escape = _ESCAPE.match(self.buffer, pos)
            if not escape:
                break
            if escape.group().startswith("\\u") and 0xD800 <= int(escape.group()[2:], 16) <= 0xDBFF:
                # Wait for the low surrogate when an emoji spans several packets.
                pair = _ESCAPE.match(self.buffer, escape.end())
                if not pair:
                    break
                pos = pair.end()
            else:
                pos = escape.end()
        value, self.buffer = self.buffer[:pos], self.buffer[pos:]
        if not value:
            return ""
        return json.loads('"' + value + '"')


def stream_text(messages, *, structured=False):
    text = []
    decoder = AnswerDecoder() if structured else None
    with closing(upstream(messages)) as chunks:
        for piece in visible(chunks):
            text.append(piece)
            visible_piece = decoder.feed(piece) if decoder else piece
            if visible_piece:
                yield visible_piece
    final = "".join(text).strip()
    if not final:
        raise RuntimeError("未收到回复")
    return final


def complete(generator):
    """Non-streaming API uses the same final tool and metadata handling."""
    try:
        next(generator)
    except StopIteration as done:
        return done.value
    raise RuntimeError("非流式请求返回了增量数据")


def lines(generator):
    def line(data):
        return json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"

    with closing(generator):
        try:
            yield line({"type": "start"})
            while True:
                try:
                    delta = next(generator)
                except StopIteration as done:
                    yield line({"type": "done", **done.value})
                    return
                yield line({"type": "delta", "text": delta})
        except Exception:
            # Avoid sending internal prompts, credentials or tool errors to the client.
            yield line({"type": "error", "message": "本次回复未完成，请稍后再试。"})


def stream_response(generator):
    return StreamingResponse(lines(generator), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"})
