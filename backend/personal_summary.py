from .database_workflow import database_workflow


def personal_summary(user_id, today):
    day = today.isoformat()
    sql = f"""
        SELECT (
            SELECT COUNT(*) FROM (
                SELECT completion_status, ROW_NUMBER() OVER (
                    PARTITION BY punch_type ORDER BY punch_time DESC, rowid DESC
                ) AS position
                FROM punch_in
                WHERE user_id = {user_id}
                    AND substr(punch_time, 1, 10) = '{day}'
                    AND punch_type IN ('饮食', '运动')
            )
            WHERE position = 1 AND completion_status IN ('已达成', '超额完成', '已完成')
        ) AS completed_plans, (
            SELECT COUNT(*) FROM life_advice WHERE user_id = {user_id}
        ) AS saved_advice, (
            SELECT COUNT(*) FROM (
                SELECT punch_day,
                    MAX(punch_day) OVER () AS latest_day,
                    ROW_NUMBER() OVER (ORDER BY punch_day DESC) AS position
                FROM (
                    SELECT DISTINCT substr(punch_time, 1, 10) AS punch_day
                    FROM punch_in
                    WHERE user_id = {user_id}
                        AND substr(punch_time, 1, 10) <= '{day}'
                        AND date(substr(punch_time, 1, 10)) IS NOT NULL
                )
            )
            WHERE latest_day IN ('{day}', date('{day}', '-1 day'))
                AND julianday(latest_day) - julianday(punch_day) = position - 1
        ) AS streak_days
    """.strip()
    result = database_workflow(sql)["result"]
    if len(result) != 1 or not all(
        isinstance(result[0].get(field), int)
        for field in ("completed_plans", "saved_advice", "streak_days")
    ):
        raise RuntimeError("数据库未返回个人中心统计")
    return result[0]
