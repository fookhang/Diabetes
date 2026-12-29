import json
from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel, Field

from .database_workflow import database_workflow, sql_literal
from .workflow_model import decode_object, render_messages, request_text


class CardAnalysisInput(BaseModel):
    userId: int = Field(gt=0, le=2**63 - 1)


class CheckinInput(CardAnalysisInput):
    day: date
    kind: Literal["饮食", "运动"]
    status: Literal["已完成", "部分完成", "未完成"]
    message: str = Field(default="", max_length=300)


def save_checkin(payload):
    # Keep the original timestamp and any unrelated fields on edits. If older
    # clients created duplicates, edit the same latest row as personal_summary.
    day = payload.day.isoformat()
    if payload.day != date.today():
        raise ValueError("仅支持修改今天的记录，请刷新日期后重试")
    query = f"""
        INSERT INTO punch_in (rowid, user_id, punch_time, punch_type, completion_status, message)
        VALUES ((
            SELECT rowid FROM punch_in
            WHERE user_id = {payload.userId} AND punch_type = {sql_literal(payload.kind)}
                AND substr(punch_time, 1, 10) = '{day}'
            ORDER BY punch_time DESC, rowid DESC LIMIT 1
        ), {payload.userId}, '{day}', {sql_literal(payload.kind)},
        {sql_literal(payload.status)}, {sql_literal(payload.message.strip())})
        ON CONFLICT(rowid) DO UPDATE SET completion_status = excluded.completion_status,
            message = excluded.message
    """.strip()
    if database_workflow(query)["result"] != [{"result": 1}]:
        raise RuntimeError("未确认打卡记录保存成功")
    return {"punch_time": day, "punch_type": payload.kind,
            "completion_status": payload.status, "message": payload.message.strip()}


def monthly_checkins(user_id, month, latest_if_empty=False):
    try:
        start = date.fromisoformat(month + "-01")
        end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    except ValueError as error:
        raise ValueError("月份必须是有效的 YYYY-MM") from error
    result = database_workflow(
        "SELECT punch_time, punch_type, completion_status, message FROM punch_in "
        f"WHERE user_id = {user_id} AND punch_time >= '{start.isoformat()}' "
        f"AND punch_time < '{end.isoformat()}' ORDER BY punch_time DESC, rowid DESC"
    )["result"]
    if result and "result" in result[0]:
        raise RuntimeError("数据库未返回当月打卡记录")
    if not result and latest_if_empty:
        previous = database_workflow(
            "SELECT substr(MAX(punch_time), 1, 7) AS month FROM punch_in "
            f"WHERE user_id = {user_id} AND punch_time < '{start.isoformat()}'"
        )["result"]
        if not previous or "month" not in previous[0]:
            raise RuntimeError("数据库未返回最近打卡月份")
        if previous[0]["month"]:
            return monthly_checkins(user_id, previous[0]["month"])
    return result


def recent_checkins(user_id, today):
    start = (today - timedelta(days=6)).isoformat()
    end = (today + timedelta(days=1)).isoformat()
    return database_workflow(f"""
        SELECT punch_time, punch_type, completion_status, message FROM (
            SELECT punch_time, punch_type, completion_status, message,
                ROW_NUMBER() OVER (
                    PARTITION BY substr(punch_time, 1, 10), punch_type
                    ORDER BY punch_time DESC, rowid DESC
                ) AS pos
            FROM punch_in
            WHERE user_id = {user_id} AND punch_time >= '{start}' AND punch_time < '{end}'
        ) WHERE pos = 1 ORDER BY punch_time DESC
    """.strip())


def card_analysis(payload):
    user_id = payload.userId
    plans = database_workflow(f"SELECT * FROM life_plans WHERE user_id = {user_id}")
    punches = recent_checkins(user_id, date.today())
    for result in (plans, punches):
        if result["result"] and "result" in result["result"][0]:
            raise RuntimeError("数据库未返回生活方案或打卡记录")
    values = {
        "1796571091605.text": json.dumps(plans, ensure_ascii=False),
        "1796571065137.text": json.dumps(punches, ensure_ascii=False),
    }
    analysis = decode_object(request_text(render_messages(ANALYSIS_PROMPT, values), temperature=0.7))
    if not all(isinstance(analysis.get(field), str) for field in ("completionStatus", "evaluate", "suggestion")):
        raise RuntimeError("打卡分析缺少完成状态、评价或建议")
    try:
        progress = float(str(analysis["process"]).strip().removesuffix("%"))
    except (KeyError, ValueError) as error:
        raise RuntimeError("打卡分析缺少有效的完成进度") from error
    if not 0 <= progress <= 100:
        raise RuntimeError("打卡进度超出 0 至 100 的范围")
    analysis["process"] = f"{progress:g}%"
    return analysis


# Prompt strings copied from the exported YAML files.
ANALYSIS_PROMPT = (
    ('system', (
        '你是一个糖尿病方案的健康生活助理，可以根据用户的生活方案与生活打卡记录来判断用户最近的生活方案执行情况，打卡记录分为饮食打卡和运动打卡，每种打卡每天打卡一次，共分析一周内的打卡数据，根据生活建议与打卡记录情况进行分析。如果打卡次数较少（不足30%）则需要提醒用户记得每天打卡。\n'
        '输出格式为JSON格式，包括打卡完成状态，评价和建议，禁止输出除JSON格式数据外的其他内容。\n'
        '输出示例：\n'
        '```json\n'
        '{ \n'
        '"completionStatus":"通过分析您上一周的打卡情况，xxxxxx",\n'
        '"evaluate":"xxxxxx",\n'
        '"suggestion":"xxxxxx",\n'
        '"process":"40%"\n'
        '}\n'
        '```'
    )),
    ('user', (
        '生活计划：{{#1796571091605.text#}}\n'
        '前七天的打卡记录：{{#1796571065137.text#}}'
    )),
)
