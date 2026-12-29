import os
import re

from .database_workflow import database_workflow
from .http_client import post_json
from .knowledge import retrieve_knowledge


SQL_PROMPT = (
    "你是一个SQL专家，可以根据用户说的自然语言转为SQL语句，输出格式仅限输出SQL语句。\n"
    "输出格式为：<sql>Select * from title</sql>\n"
    "数据库可参考：\n"
)
def retrieve_context(intention):
    # The YAML's JavaScript node truncates by UTF-16 code units.
    query = intention.encode("utf-16-le")[:100].decode("utf-16-le", errors="ignore")
    return "".join(record["segment"]["content"] + "\n"
                   for record in retrieve_knowledge(query, "DIFY_DATASET_ID"))


def generate_sql(intention, context):
    model_url = os.environ["MODEL_BASE_URL"].rstrip("/")
    model_name = os.environ["MODEL_NAME"]
    if not (model_url and model_name):
        raise RuntimeError("请配置模型地址和模型名")
    response = post_json(f"{model_url}/chat/completions", {
        "model": model_name,
        "temperature": 0.7,
        "messages": [
            {"role": "system", "content": SQL_PROMPT + context},
            {"role": "user", "content": intention},
        ],
    }, os.getenv("MODEL_API_KEY"))
    content = response["choices"][0]["message"]["content"]
    if not isinstance(content, str):
        raise RuntimeError("模型未返回 SQL 文本")
    content = re.sub(r"<(details|think)\b[^>]*>.*?</\1>", "", content, flags=re.I | re.S)
    match = re.search(r"<sql>(.*?)</sql>", content, flags=re.I | re.S)
    sql = match.group(1).replace("\\n", "").strip() if match else ""
    if not sql:
        raise RuntimeError("模型响应中缺少 <sql> 标签内的 SQL")
    return sql


def data_manage(intention):
    """Generate SQL from an intention, then execute it via database_workflow."""
    if not isinstance(intention, str) or not intention.strip() or len(intention) > 60000:
        raise ValueError("intention 必须为 1 至 60000 字符")
    sql = generate_sql(intention, retrieve_context(intention))
    return {"sql": sql, **database_workflow(sql)}
