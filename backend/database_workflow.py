"""Python implementation of database_workflow.yml."""

import os
import socket
import time
from urllib.error import URLError

from .http_client import post_json


def sql_literal(value):
    if value is None:
        return "NULL"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


def database_workflow(sql):
    if not isinstance(sql, str) or not sql.strip() or len(sql) > 4096:
        raise ValueError("SQL 必须为 1 至 4096 字符")

    url = os.environ["SQL_EXECUTOR_URL"]
    for attempt in range(4):
        try:
            response = post_json(url, {"sql": sql})
        except URLError as error:
            # Retry only if the executor could not have received the statement.
            if attempt == 3 or not isinstance(error.reason, (ConnectionRefusedError, socket.gaierror)):
                raise
            time.sleep(0.1)
        else:
            result = response.get("result") if isinstance(response, dict) else None
            if not isinstance(result, list):
                raise RuntimeError("SQL 执行器未返回 result 数组")
            return {"result": result}
