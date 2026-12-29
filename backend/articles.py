from .database_workflow import database_workflow


PREVIEW_SIZE = 3


def list_articles(expanded):
    limit = "" if expanded else f" LIMIT {PREVIEW_SIZE + 1}"
    rows = database_workflow(
        "SELECT article_id, title, substr(content, 1, 20) AS summary, "
        "length(content) > 20 AS has_excerpt, views FROM articles "
        f"ORDER BY publish_time DESC, article_id DESC{limit}"
    )["result"]
    if rows and "article_id" not in rows[0]:
        raise RuntimeError("数据库未返回科普文章")
    return {"articles": rows if expanded else rows[:PREVIEW_SIZE], "has_more": len(rows) > PREVIEW_SIZE}


def article_detail(article_id):
    if type(article_id) is not int or article_id <= 0:
        raise ValueError("无效的文章编号")
    rows = database_workflow(
        f"SELECT article_id, title, author, publish_time, content, category "
        f"FROM articles WHERE article_id = {article_id} LIMIT 1"
    )["result"]
    if not rows or "article_id" not in rows[0]:
        raise ValueError("找不到这篇文章")
    return rows[0]


def diabetes_types():
    rows = database_workflow(
        "SELECT type_id, type_name, img, pathogenesis, manifestation, treatment "
        "FROM diabetes_types ORDER BY type_id"
    )["result"]
    if not rows or "type_id" not in rows[0]:
        raise RuntimeError("暂时无法获取糖尿病类型")
    return rows
