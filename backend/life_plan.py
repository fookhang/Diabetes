import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from .database_workflow import database_workflow, sql_literal
from .http_client import post_json


class LifePlanInput(BaseModel):
    userInfo: str = Field(min_length=1, examples=["年龄：45 岁；身高：170 cm；体重：70 kg"])
    habit: str = Field(min_length=1, examples=["三餐规律，工作日久坐，周末散步"])
    suggestion: str = Field(examples=["保留早餐时间，安排低强度运动"])
    userId: int = Field(gt=0, le=2**63 - 1, examples=[1])


class PlanContent(BaseModel):
    time: str = Field(min_length=1)
    title: str = Field(min_length=1)
    content: str = Field(min_length=1)


class PlanItem(PlanContent):
    order: int
    type: Literal["饮食", "运动"]
    userId: int


_replace_lock = Lock()


def read_life_plan(user_id, today):
    day = today.isoformat()
    sql = f"""
        SELECT (
            SELECT json_group_array(json_object('type', type, 'order', "order",
                'time', time, 'title', title, 'content', content))
            FROM (
                SELECT type, "order", time, title, content FROM life_plans
                WHERE user_id = {user_id} ORDER BY "order", id
            )
        ) AS plans, (
            SELECT json_group_array(punch_type) FROM (
                SELECT DISTINCT punch_type FROM punch_in
                WHERE user_id = {user_id} AND substr(punch_time, 1, 10) = '{day}'
                    AND punch_type IN ('饮食', '运动')
            )
        ) AS checked_types
    """.strip()
    rows = database_workflow(sql)["result"]
    if len(rows) != 1 or not {"plans", "checked_types"} <= rows[0].keys():
        raise RuntimeError("数据库未返回生活方案或打卡状态")
    return {key: json.loads(rows[0][key]) for key in ("plans", "checked_types")}


def extract_plan(text, plan_type, user_id):
    text = re.sub(r"<think\b[^>]*>.*?</think>", "", text or "", flags=re.I | re.S)
    text = re.split(r"</think>", text, flags=re.I)[-1]
    start, end = text.find("["), text.rfind("]")
    if start == -1 or end <= start:
        raise RuntimeError(f"{plan_type}模型没有返回 JSON 列表")
    payload = text[start:end + 1]
    try:
        rows = json.loads(payload)
    except json.JSONDecodeError:
        try:
            rows = json.loads(payload.translate(str.maketrans("“”", '""')))
        except json.JSONDecodeError as error:
            raise RuntimeError(f"{plan_type}模型返回的 JSON 无法解析") from error
    if not rows or (plan_type == "饮食" and len(rows) != 4):
        raise RuntimeError(f"{plan_type}方案条数不符合要求")
    try:
        return [
            PlanItem(**PlanContent.model_validate(row).model_dump(), order=index, type=plan_type, userId=user_id)
            for index, row in enumerate(rows, start=1)
        ]
    except ValidationError as error:
        raise RuntimeError(f"{plan_type}方案的执行时间、标题或内容格式不对") from error


def generate_life_plan(profile):
    model_url = os.environ["MODEL_BASE_URL"].rstrip("/")
    model_name = os.environ["MODEL_NAME"]
    if not (model_url and model_name):
        raise RuntimeError("请配置模型地址和模型名")
    user_prompt = (
        f"用户信息:{profile.userInfo}\n"
        f"用户生活习惯:{profile.habit}\n"
        f"生活习惯方案建议：{profile.suggestion}"
    )

    def generate(plan_type):
        response = post_json(f"{model_url}/chat/completions", {
            "model": model_name,
            "temperature": 0.7,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPTS[plan_type]},
                {"role": "user", "content": user_prompt},
            ],
        }, os.getenv("MODEL_API_KEY"), timeout=60)
        content = response["choices"][0]["message"]["content"]
        return extract_plan(content, plan_type, profile.userId)

    with ThreadPoolExecutor(max_workers=2) as executor:
        diet, exercise = executor.map(generate, ("饮食", "运动"))
    return diet + exercise


def insert_statement(rows, *, restore=False):
    columns = ('user_id', 'type', '"order"', 'time', 'title', 'content')
    if restore:
        columns = ('id', *columns)
    values = ", ".join(
        "(" + ", ".join(sql_literal(row[column.strip('"')]) for column in columns) + ")"
        for row in rows
    )
    sql = f"INSERT INTO life_plans ({', '.join(columns)}) VALUES {values}"
    if len(sql) > 4096:
        raise RuntimeError("生活方案超出数据库执行器的单次写入长度")
    return sql


def changed_rows(sql):
    result = database_workflow(sql)["result"]
    if len(result) != 1 or not isinstance(result[0].get("result"), int):
        raise RuntimeError("数据库未确认生活方案写入")
    return result[0]["result"]


def save_life_plan(profile):
    plan = generate_life_plan(profile)
    rows = [
        {"user_id": item.userId, **item.model_dump(exclude={"userId"})}
        for item in plan
    ]
    insert = insert_statement(rows)
    select = f'SELECT id, user_id, type, "order", time, title, content FROM life_plans WHERE user_id = {profile.userId} ORDER BY id'

    with _replace_lock:
        previous = database_workflow(select)["result"]
        restore = insert_statement(previous, restore=True) if previous else None
        try:
            if changed_rows(f"DELETE FROM life_plans WHERE user_id = {profile.userId}") != len(previous):
                raise RuntimeError("旧生活方案发生变化")
            if changed_rows(insert) != len(rows):
                raise RuntimeError("数据库未确认完整写入新方案")
        except (OSError, RuntimeError, ValueError):
            current = database_workflow(select)["result"]
            if [{key: row[key] for key in rows[0]} for row in current] == rows:
                # The insert completed before the executor connection failed.
                return plan
            if not current and restore:
                if changed_rows(restore) != len(previous):
                    raise RuntimeError("新方案写入失败，旧方案未完整恢复")
            raise
    return plan


# System prompt strings copied verbatim from the LLM nodes in 方案定制.yml.
SYSTEM_PROMPTS = {
    '饮食': (
        '你是一个糖尿病生活指导师，可以根据用户信息，用户当前的生活习惯给出饮食方面的生活方案，包括早餐、午餐、晚餐、加餐，输出四条方案。需要注意用户必须的生活习惯，尽量不与用户建议产生冲突。\n'
        '直接输出最终结果,不要输出任何思考过程，不要有<think>部分。\n'
        '输出内容为列表形式包括执行时间，标题，内容，输出格式严格遵守JSON格式，除JSON数据外不要输出任何其他内容，例如:\n'
        'JSON:\n'
        '[\n'
        '{“time”:“7:30-8:00”,“title”:“早餐建议”:”content”:”一杯牛奶、两片全麦面包和一个苹果。”}\n'
        ']'
    ),
    '运动': (
        '你是一个糖尿病生活指导师，可以根据用户信息，用户当前的生活习惯给出运动方面的生活方案，包括早晚运动和周末运动，在制定运动时需要考虑用户的身体情况及限制。尽量不要与用户给出的方案建议进行冲突。\n'
        '直接输出最终结果,不要输出任何思考过程，不要有<think>部分。\n'
        '输出内容为列表形式包括执行时间，标题，内容，输出格式为JSON格式，除JSON数据外不要输出任何其他内容，例如:\n'
        'JSON:\n'
        '[\n'
        '{“time”:“7:00-7:30“,”title”:“晨练运动”:“content”:“三十分钟的慢跑，一周三次”}\n'
        ']'
    ),
}
