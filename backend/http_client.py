import json
import re
from urllib.request import Request, urlopen


def json_request(url, payload, key=None):
    headers = {"Content-Type": "application/json"}
    if key:
        token = re.sub(r"^Bearer\s+", "", key.strip(), flags=re.IGNORECASE)
        headers["Authorization"] = f"Bearer {token}"
    return Request(url, json.dumps(payload).encode("utf-8"), headers)


def post_json(url, payload, key=None, *, timeout=30):
    request = json_request(url, payload, key)
    with urlopen(request, timeout=timeout) as response:
        try:
            return json.load(response)
        except ValueError as error:
            raise RuntimeError("上游接口未返回有效 JSON") from error
