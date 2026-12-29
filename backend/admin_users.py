"""Read-only, single-account lookups for the internal management screen."""
from datetime import date

from .card_analysis import recent_checkins
from .managed_records import CHINESE_COLUMNS, manage_records


SECTIONS = ("基本信息", "健康档案", "生活计划", "近七天打卡", "已存建议")
_PROFILE = {
    "sex": "性别", "age": "年龄（岁）", "height": "身高（cm）", "weight": "体重（kg）",
    "waistline": "腰围（cm）", "systolicPressure": "收缩压（mmHg）",
    "familyHistory": "家族病史", "isPregnancy": "妊娠期", "disease": "患病情况", "message": "风险提示",
}


def _user_id(value):
    uid = str(value)
    if not uid.isascii() or not uid.isdecimal() or len(uid) > 19 or not 0 < int(uid) < 2**63:
        raise ValueError("用户编号应为正整数。")
    return int(uid)


def _account_filters(filters):
    if not isinstance(filters, dict) or not filters or not filters.keys() <= {"username", "user_id"}:
        raise ValueError("请提供用户名或用户编号，不能省略其他筛选条件。")
    checked = dict(filters)
    if "username" in checked:
        name = checked["username"]
        if not isinstance(name, str) or not name.strip() or len(name) > 128:
            raise ValueError("请提供有效的用户名。")
    if "user_id" in checked:
        checked["user_id"] = _user_id(checked["user_id"])
    return checked


def _details(uid, section, fields):
    if section == "健康档案":
        columns = fields or list(_PROFILE)
        rows = manage_records("select", "user_risk_info", filters={"userId": uid},
                              columns=columns, limit=1)
        return [{_PROFILE[key]: row.get(key) for key in columns} for row in rows]
    if section == "生活计划":
        rows = manage_records("select", "life_plans", filters={"user_id": uid},
                              columns=["type", "order", "time", "title", "content"], limit=100)
        rows.sort(key=lambda item: (item["type"] != "饮食", int(item["order"])))
        return [{"类别": r["type"], "执行时间": r["time"], "标题": r["title"], "内容": r["content"]}
                for r in rows]
    if section == "近七天打卡":
        rows = recent_checkins(uid, date.today())["result"]
        return [{"日期": r["punch_time"][:10], "类别": r["punch_type"],
                 "完成状态": r["completion_status"], "备注": r["message"]} for r in rows]
    if section == "已存建议":
        rows = manage_records("select", "life_advice", filters={"user_id": uid},
                              columns=["title", "tags", "content"], limit=100)
        return [{CHINESE_COLUMNS[k]: row[k] for k in ("title", "tags", "content")} for row in rows]
    raise ValueError("不支持该查询类别")


def lookup_user(filters, section, fields=None):
    filters = _account_filters(filters)
    if section not in SECTIONS:
        raise ValueError("不支持该查询类别")
    basic = ("user_id", "username", "avatar_url")
    if fields is not None:
        allowed = {"基本信息": basic, "健康档案": _PROFILE}.get(section, ())
        if not isinstance(fields, list) or not fields or any(
            not isinstance(key, str) or key not in allowed for key in fields
        ):
            raise ValueError("查询字段与资料类别不匹配。")
    users = manage_records("select", "users", filters=filters, columns=list(basic), limit=2)
    result = {"status": "查询成功", "data": [], "section": section}
    if not users:
        return {**result, "message": "未找到该账号，请核对用户名或用户编号。"}
    if len(users) != 1:
        return {**result, "status": "待补充", "message": "用户名对应多个账号，请改用用户编号。"}
    user = users[0]
    uid = _user_id(user["user_id"])
    if section == "基本信息":
        data = [{CHINESE_COLUMNS[k]: user[k] for k in (fields or basic)}]
    else:
        data = _details(uid, section, fields)
    message = f"查到 {len(data)} 条记录" if data else f"该用户暂无{section}记录"
    if len(data) == 100:
        message = "本次最多显示 100 条记录"
    return {**result, "message": message, "data": data, "accountId": str(uid),
            "accountName": user["username"], "sections": list(SECTIONS)}
