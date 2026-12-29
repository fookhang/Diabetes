import json
import sqlite3
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from fastapi import HTTPException

from .app import run_admin_assistant, preview_admin_assistant
from .assistants import AdminAssistantInput


def account_intent(identity, section="基本信息", fields=None):
    filters = {"username": identity} if isinstance(identity, str) else {"user_id": identity}
    operation = {"operation": "select", "table": "users", "filters": filters, "section": section}
    if fields is not None:
        operation["columns"] = fields
    return json.dumps(operation, ensure_ascii=False)


class AdminQueryTests(unittest.TestCase):
    def test_password_is_rejected_before_inference_or_storage(self):
        with patch("backend.assistants.request_text") as model, patch("backend.assistants.manage_records") as db:
            for handler in (run_admin_assistant, preview_admin_assistant):
                for field in ("密码", "密碼", "password", "PWD"):
                    payload = AdminAssistantInput(query=f"查询用户名为admin且{field}为test-only的用户信息")
                    with self.assertRaises(HTTPException) as error:
                        handler(payload)
                    self.assertEqual(error.exception.status_code, 400)
                    self.assertIn("用户名", error.exception.detail)
                    self.assertNotIn("test-only", error.exception.detail)
            model.assert_not_called()
            db.assert_not_called()

    def test_name_is_exact_and_only_public_fields_are_returned(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE users(user_id INTEGER, username TEXT, password TEXT, avatar_url TEXT);
            INSERT INTO users VALUES(1, 'admin', 'unused', NULL), (2, 'admin2', 'unused', NULL);
        """)

        def select(sql):
            return {"result": [dict(row) for row in db.execute(sql)]}

        with patch("backend.managed_records.database_workflow", side_effect=select), \
                patch("backend.assistants.request_text") as model:
            queries = ("查询admin的用户信息", "查询用户名为admin的用户信息",
                       "查看用户名为“admin”的用户信息", "帮我看看admin的资料")
            for index, query in enumerate(queries):
                # A generic single-user SELECT and an explicit section use the same response.
                model.return_value = (account_intent("admin") if index else
                                      '{"operation":"select","table":"users","filters":{"username":"admin"}}')
                result = run_admin_assistant(AdminAssistantInput(query=query))
                self.assertEqual(result["data"], [{"用户编号": 1, "用户名": "admin", "头像": None}])
                self.assertEqual(result["accountId"], "1")
                self.assertEqual(len(result["sections"]), 5)
                self.assertEqual(model.call_args.args[0][-1], {"role": "user", "content": query})
            model.return_value = account_intent("adm")
            missing = run_admin_assistant(AdminAssistantInput(query="查询用户名为adm的用户信息"))
            self.assertFalse(missing["data"])
            self.assertIn("未找到", missing["message"])
            self.assertEqual(model.call_count, len(queries) + 1)

    def test_failed_model_does_not_fall_back_to_keyword_lookup(self):
        with patch("backend.assistants.request_text", side_effect=RuntimeError("模型暂时不可用")), \
                patch("backend.managed_records.database_workflow") as db:
            with self.assertRaises(HTTPException) as error:
                run_admin_assistant(AdminAssistantInput(query="查询用户名为admin的用户信息"))
            self.assertEqual(error.exception.status_code, 502)
            db.assert_not_called()

    def test_section_is_selected_by_model_even_without_keywords(self):
        with patch("backend.assistants.request_text", return_value=account_intent(42, "生活计划")), \
                patch("backend.assistants.lookup_user") as lookup:
            run_admin_assistant(AdminAssistantInput(query="42号今天怎么安排的"))
            lookup.assert_called_once_with({"user_id": 42}, "生活计划", None)

    def test_non_account_operations_still_use_generic_executor(self):
        with patch("backend.assistants.request_text") as model, patch("backend.assistants.manage_records") as db:
            model.return_value = '{"operation":"count","table":"users"}'
            db.return_value = [{"count": 3}]
            result = run_admin_assistant(AdminAssistantInput(query="查询用户数量"))
            db.assert_called_once_with("count", "users")
            self.assertEqual(result["data"], [{"数量": 3}])
            db.reset_mock()
            model.return_value = '{"operation":"delete","table":"articles","filters":{"article_id":4}}'
            result = preview_admin_assistant(AdminAssistantInput(query="删除编号为4的文章"))
            self.assertEqual(result["status"], "预览")
            db.assert_not_called()

    def test_invalid_model_output_does_not_read_or_write(self):
        with patch("backend.assistants.request_text") as model, patch("backend.managed_records.database_workflow") as db:
            for reply in (account_intent("a", "健康档案", ["password"]),
                          account_intent("a", "未知分类"), account_intent(-2),
                          '{"operation":"select","table":"users","section":"健康档案","filters":{}}',
                          '{"operation":"delete","table":"users","section":"基本信息","filters":{"user_id":1}}'):
                model.return_value = reply
                with self.assertRaises(HTTPException):
                    run_admin_assistant(AdminAssistantInput(query="查看用户资料"))
            db.assert_not_called()

    def test_placeholder_never_reaches_client(self):
        with patch("backend.assistants.request_text", return_value='{"message":"需要补充的信息"}'), \
                patch("backend.assistants.manage_records") as db:
            reply = run_admin_assistant(AdminAssistantInput(query="查询一下"))
            self.assertIn("例如", reply["message"])
            db.assert_not_called()


class AdminAccountSections(unittest.TestCase):
    def setUp(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        self.db = db
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE users(user_id INTEGER, username TEXT, avatar_url TEXT);
            INSERT INTO users VALUES(1,'test',NULL),(2,'测试用户',NULL),(3,'empty',NULL);
            CREATE TABLE user_risk_info(userId INTEGER, age, sex, height, weight, familyHistory,
               waistline, systolicPressure, isPregnancy, disease, message);
            INSERT INTO user_risk_info(userId, age, message) VALUES(1,50,'first'),(2,40,'second');
            CREATE TABLE life_plans(user_id INTEGER, type, "order", time, title, content);
            INSERT INTO life_plans VALUES(1,'饮食',2,'12:00','午餐','A'),(1,'饮食',1,'8:00','早餐','B'),
               (2,'饮食',1,'8:00','其他用户','C');
            CREATE TABLE life_advice(user_id INTEGER, title, tags, content);
            INSERT INTO life_advice VALUES(1,'first','a','A'),(2,'second','b','B');
            CREATE TABLE punch_in(user_id INTEGER, punch_time, punch_type, completion_status, message);
        """)

        def read(sql):
            self.assertTrue(sql.lstrip().startswith("SELECT"))
            return {"result": [dict(row) for row in db.execute(sql)]}

        for path in ("backend.managed_records.database_workflow", "backend.card_analysis.database_workflow"):
            mock_db = patch(path, side_effect=read)
            mock_db.start()
            self.addCleanup(mock_db.stop)
        model = patch("backend.assistants.request_text")
        self.model = model.start()
        self.addCleanup(model.stop)

    def query(self, query, identity, section="基本信息", fields=None):
        self.model.reset_mock()
        self.model.return_value = account_intent(identity, section, fields)
        result = run_admin_assistant(AdminAssistantInput(query=query))
        self.model.assert_called_once()
        return result

    def test_user_id_and_name_use_same_account(self):
        info = self.query("查询用户名为测试用户的健康档案", "测试用户", "健康档案")
        self.assertEqual(info["accountId"], "2")
        self.assertEqual(info["data"][0]["风险提示"], "second")
        self.assertEqual(info["data"], self.query("查询用户ID为2的健康资料", 2, "健康档案")["data"])
        for section in info["sections"]:
            self.assertEqual(self.query(f"查询用户编号为 2 的{section}", 2, section)["section"], section)
        plans = self.query("查看用户名为test的生活计划", "test", "生活计划")["data"]
        self.assertEqual([row["标题"] for row in plans], ["早餐", "午餐"])
        advice = self.query("查询用户编号为 2 的已存建议", 2, "已存建议")["data"]
        self.assertEqual([row["标题"] for row in advice], ["second"])

    def test_recent_checkins(self):
        today = date.today()
        for uid, ago, text in [(1,0,"old"), (1,0,"new"), (1,6,"included"), (1,7,"excluded"), (2,0,"other")]:
            self.db.execute("INSERT INTO punch_in VALUES(?,?,'运动','已完成',?)",
                            (uid, (today - timedelta(days=ago)).isoformat(), text))
        rows = self.query("查询用户名为test的近七天打卡记录", "test", "近七天打卡")["data"]
        self.assertEqual([row["备注"] for row in rows], ["new", "included"])

    def test_explicit_fields_and_missing_filter(self):
        self.assertEqual(self.query("查询用户名为测试用户", "测试用户")["accountId"], "2")
        selected = self.query("查询用户名为test的年龄、身高和体重", "test", "健康档案", ["age", "height", "weight"])
        self.assertEqual(selected["data"], [{"年龄（岁）": 50, "身高（cm）": None, "体重（kg）": None}])
        self.assertEqual(self.query("查询用户编号为2的风险提示", 2, "健康档案", ["message"])["data"], [{"风险提示": "second"}])

    def test_missing_and_duplicate_accounts(self):
        self.assertNotIn("accountId", self.query("查询用户名为unknown的健康档案", "unknown", "健康档案"))
        result = self.query("查询用户名为empty的健康档案", "empty", "健康档案")
        self.assertEqual(result["accountId"], "3")
        self.assertEqual(result["data"], [])
        self.db.execute("INSERT INTO users VALUES(4,'test',NULL)")
        duplicate = self.query("查询用户名为test的健康档案", "test", "健康档案")
        self.assertEqual(duplicate["status"], "待补充")
        self.assertEqual(duplicate["data"], [])
