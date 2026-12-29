from .database_workflow import database_workflow, sql_literal


# Limits model-generated operations to the application's data and known columns.
TABLE_COLUMNS = {
    "users": "user_id username avatar_url",
    "doctor_information": "info_id doctor_name department title introduction image_url",
    "articles": "article_id title cover_url author publish_time content category views",
    "diabetes_types": "type_id type_name img pathogenesis manifestation treatment",
    "article_collections": "collection_id user_id article_id",
    "user_risk_info": "userId age sex height weight familyHistory waistline systolicPressure isPregnancy message disease",
    "life_plans": "id user_id type order time title content",
    "life_advice": "id user_id title tags content",
    "punch_in": "user_id punch_time punch_type completion_status message",
}
CHINESE_COLUMNS = {
    "id": "编号", "user_id": "用户编号", "userId": "用户编号", "username": "用户名", "avatar_url": "头像",
    "info_id": "医生编号", "doctor_name": "医生姓名", "department": "科室", "title": "标题",
    "introduction": "简介", "image_url": "图片", "article_id": "文章编号", "cover_url": "封面",
    "author": "作者", "publish_time": "发布时间", "content": "内容", "category": "分类", "views": "浏览量",
    "type_id": "类型编号", "type_name": "类型名称", "img": "图片", "pathogenesis": "病因",
    "manifestation": "表现", "treatment": "治疗", "collection_id": "收藏编号", "age": "年龄", "sex": "性别",
    "height": "身高", "weight": "体重", "familyHistory": "家族病史", "waistline": "腰围",
    "systolicPressure": "收缩压", "isPregnancy": "妊娠期", "message": "备注", "disease": "患病情况",
    "type": "类型", "order": "顺序", "time": "执行时间", "tags": "标签", "punch_time": "打卡时间",
    "punch_type": "打卡类型", "completion_status": "打卡状态", "count": "数量",
}


def checked_fields(values, columns):
    if not isinstance(values, dict) or any(field not in columns for field in values):
        raise ValueError("字段超出所选数据表的范围")
    if any(value is not None and not isinstance(value, (str, int, float)) for value in values.values()):
        raise ValueError("筛选或写入字段必须是单个值")
    return values


def manage_records(operation, table, *, filters=None, values=None, columns=None, limit=30):
    if table not in TABLE_COLUMNS:
        raise ValueError("未知的数据表")
    allowed = TABLE_COLUMNS[table].split()
    filters = checked_fields({} if filters is None else filters, allowed)
    where = ""
    if filters:
        conditions = [f'"{field}" IS NULL' if value is None else f'"{field}" = {sql_literal(value)}'
                      for field, value in filters.items()]
        where = " WHERE " + " AND ".join(conditions)
    if operation in ("select", "count"):
        selection = allowed if columns is None else columns
        if not isinstance(selection, list) or not selection or any(field not in allowed for field in selection):
            raise ValueError("查询列超出所选数据表的范围")
        columns_sql = ", ".join(f'"{field}"' for field in selection)
        if operation == "count":
            sql = f'SELECT COUNT(*) AS count FROM "{table}"{where}'
        else:
            if type(limit) is not int or not 1 <= limit <= 100:
                raise ValueError("查询条数须在 1 到 100 之间")
            sql = f'SELECT {columns_sql} FROM "{table}"{where} LIMIT {limit}'
    elif operation == "delete":
        if not filters:
            raise ValueError("删除操作需要筛选条件")
        sql = f'DELETE FROM "{table}"{where}'
    elif operation in ("insert", "update"):
        values = checked_fields(values, allowed)
        if not values:
            raise ValueError("需要提供要写入的字段")
        if operation == "insert":
            fields = ", ".join(f'"{field}"' for field in values)
            literals = ", ".join(sql_literal(value) for value in values.values())
            sql = f'INSERT INTO "{table}" ({fields}) VALUES ({literals})'
        else:
            if not filters:
                raise ValueError("更新操作需要筛选条件")
            assignments = ", ".join(f'"{field}" = {sql_literal(value)}' for field, value in values.items())
            sql = f'UPDATE "{table}" SET {assignments}{where}'
    else:
        raise ValueError("未知的数据库操作")
    rows = database_workflow(sql)["result"]
    if rows and isinstance(rows[0].get("result"), str):
        raise RuntimeError("数据库拒绝了该操作")
    return rows
