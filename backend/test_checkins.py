"""Exercise the existing SQLite executor contract without touching application data."""
import sqlite3
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from pydantic import ValidationError

from backend.card_analysis import CheckinInput, monthly_checkins, recent_checkins, save_checkin
from backend.personal_summary import personal_summary


class CheckinTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE punch_in (id INTEGER PRIMARY KEY, user_id INTEGER, punch_time TEXT,
               punch_type TEXT, completion_status TEXT, message TEXT);
            CREATE TABLE life_advice (user_id INTEGER);
        """)
        for module in ("card_analysis", "personal_summary"):
            mock = patch(f"backend.{module}.database_workflow", self.execute)
            mock.start()
            self.addCleanup(mock.stop)
        self.today = date.today()

    def execute(self, sql):
        cursor = self.db.execute(sql)
        if cursor.description:
            return {"result": [dict(row) for row in cursor.fetchall()]}
        return {"result": [{"result": cursor.rowcount}]}

    def record(self, user=1, kind="饮食", status="已完成", message=""):
        return save_checkin(CheckinInput(userId=user, day=self.today, kind=kind,
                                         status=status, message=message))

    def rows(self, user=1):
        return monthly_checkins(user, self.today.strftime("%Y-%m"))

    def test_retry_and_edit(self):
        self.record()
        self.record()
        self.record(user=2)
        self.record(kind="运动")
        saved = self.record(status="部分完成", message=" John's 午餐 ")
        self.assertEqual(len(self.rows()), 2)
        self.assertIn(saved, self.rows())
        self.assertEqual(saved["message"], "John's 午餐")
        self.assertEqual(self.rows(2)[0]["completion_status"], "已完成")
        self.assertEqual(personal_summary(1, self.today)["completed_plans"], 1)
        self.record(kind="运动", status="未完成")
        self.assertEqual(personal_summary(1, self.today)["completed_plans"], 0)

    def test_old_timestamp(self):
        original = str(self.today) + ' 07:40:00'
        self.db.execute("INSERT INTO punch_in VALUES(9,1,?,'饮食','已达成','')", (original,))
        self.record(status="未完成")
        self.assertEqual(len(self.rows()), 1)
        self.assertEqual(self.rows()[0]["punch_time"], original)
        self.assertEqual(self.rows()[0]["completion_status"], "未完成")

    def test_week_includes_today_and_six_previous_days(self):
        for offset in range(8):
            stamp = str(self.today - timedelta(days=offset)) + " 10:00:00"
            self.db.execute("INSERT INTO punch_in VALUES(NULL,1,?,'饮食','已达成','')", (stamp,))
        self.db.execute("INSERT INTO punch_in VALUES(NULL,1,?,'饮食','部分完成','')",
                        (str(self.today) + " 18:00:00",))
        rows = recent_checkins(1, self.today)["result"]
        self.assertEqual(len(rows), 7)
        self.assertEqual(rows[0]["completion_status"], "部分完成")
        self.assertEqual(rows[-1]["punch_time"][:10], str(self.today - timedelta(days=6)))

    def test_reject_invalid(self):
        with self.assertRaises(ValidationError):
            self.record(status="取消")
        with self.assertRaises(ValueError):
            save_checkin(CheckinInput(userId=1, day=self.today-timedelta(days=1),
                                      kind="饮食", status="未完成"))
        with patch("backend.card_analysis.database_workflow", return_value={"result":[{"result":0}]}):
            with self.assertRaises(RuntimeError):
                self.record()
        self.assertEqual(self.rows(), [])


if __name__ == "__main__":
    unittest.main()
