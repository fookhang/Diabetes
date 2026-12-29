import re
from datetime import date
from pathlib import Path
import sys
from typing import Literal


BACKEND = Path(__file__).resolve().parent

if __name__ == "__main__" and not __package__:
    environment = BACKEND / ".venv"
    python = environment / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    if python.is_file() and Path(sys.prefix).resolve() != environment:
        import subprocess

        try:
            raise SystemExit(subprocess.call([str(python), str(Path(__file__).resolve()), *sys.argv[1:]]))
        except KeyboardInterrupt:
            raise SystemExit(130)
    sys.path.insert(0, str(BACKEND.parent))
    __package__ = "backend"

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .articles import article_detail, diabetes_types, list_articles
from .assistants import AdminAssistantInput, UserAssistantInput, admin_assistant, user_assistant, assistant_turn
from .card_analysis import CardAnalysisInput, CheckinInput, card_analysis, monthly_checkins, save_checkin
from .data_manage import data_manage
from .database_workflow import database_workflow
from .doctor_chat import doctor_chat, doctor_turn
from .chat_stream import stream_response
from .health_news import HealthNewsInput, health_news
from .life_plan import LifePlanInput, PlanItem, generate_life_plan, read_life_plan, save_life_plan
from .personal_summary import personal_summary
from .risk_assessment import RiskInput, RiskOutput, assess_risk, save_risk_profile


FRONTEND = BACKEND.parent / "Assistant"
LOCAL_ORIGIN = r"http://(?:localhost|127\.0\.0\.1)(?::[0-9]+)?"
load_dotenv(BACKEND / ".env", encoding="utf-8-sig")
load_dotenv(BACKEND / ".env.example", encoding="utf-8-sig")

app = FastAPI(title="糖尿病预治智能助手")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=LOCAL_ORIGIN,
    allow_methods=["POST"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def check_browser_origin(request: Request, call_next):
    origin = request.headers.get("origin")
    if (request.method == "POST" and request.url.path.startswith("/api/")
            and origin is not None and not re.fullmatch(LOCAL_ORIGIN, origin)):
        return JSONResponse({"detail": "请求来源不允许"}, status_code=403)
    return await call_next(request)


class DatabaseInput(BaseModel):
    sql: str = Field(min_length=1, max_length=4096, examples=["SELECT 1 AS smoke_test"])


class DataManageInput(BaseModel):
    intention: str = Field(min_length=1, max_length=60000, examples=["获取糖尿病类型"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=20000)


class UserChatInput(UserAssistantInput):
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


class DoctorInput(BaseModel):
    query: str = Field(min_length=1, max_length=10000, examples=["你可以帮我了解哪些糖尿病相关问题？"])
    inputs: dict[str, str | int | float | None] = Field(default_factory=dict)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, error):
    fields = "、".join(str(item["loc"][-1]) for item in error.errors())
    return JSONResponse({"detail": f"请检查请求字段：{fields}"}, status_code=422)


def run_workflow(workflow, *args):
    try:
        return workflow(*args)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except (OSError, RuntimeError, KeyError, TypeError, IndexError, AttributeError) as error:
        raise HTTPException(502, f"工作流执行失败：{error}") from error


@app.post("/api/database_workflow")
@app.post("/api/test/database_workflow", tags=["工作流测试"], summary="输入并执行 SQL")
def run_database_workflow(payload: DatabaseInput):
    return run_workflow(database_workflow, payload.sql)


@app.post("/api/data-management", include_in_schema=False)
@app.post("/api/data_manage")
def run_data_manage(payload: DataManageInput):
    output = run_workflow(data_manage, payload.intention)
    return {"result": output["result"]}


@app.post("/api/test/data_manage", tags=["工作流测试"], summary="自然语言生成 SQL 并执行")
def test_data_manage(payload: DataManageInput):
    return run_workflow(data_manage, payload.intention)


@app.post("/api/doctors/zhao-xiaofeng", tags=["医生咨询"], summary="赵晓峰 AI 咨询")
def consult_zhao(payload: DoctorInput, stream: bool = False):
    if stream:
        return stream_response(doctor_turn("zhao-xiaofeng", payload.model_dump()))
    return run_workflow(doctor_chat, "zhao-xiaofeng", payload.model_dump())


@app.post("/api/doctors/sun-yaqin", tags=["医生咨询"], summary="孙雅琴 AI 咨询")
def consult_sun(payload: DoctorInput, stream: bool = False):
    if stream:
        return stream_response(doctor_turn("sun-yaqin", payload.model_dump()))
    return run_workflow(doctor_chat, "sun-yaqin", payload.model_dump())


@app.post("/api/doctors/zhou-wei", tags=["医生咨询"], summary="周伟 AI 咨询")
def consult_zhou(payload: DoctorInput, stream: bool = False):
    if stream:
        return stream_response(doctor_turn("zhou-wei", payload.model_dump()))
    return run_workflow(doctor_chat, "zhou-wei", payload.model_dump())


@app.post("/api/risk_assessment", summary="评估风险并保存个人信息", response_model=RiskOutput)
def submit_risk_assessment(payload: RiskInput):
    return run_workflow(save_risk_profile, payload)


@app.post("/api/test/risk_assessment", tags=["工作流测试"], summary="评估糖尿病风险（不写入数据库）", response_model=RiskOutput)
def preview_risk_assessment(payload: RiskInput):
    return run_workflow(assess_risk, payload)


@app.post("/api/life_plan", summary="定制并保存饮食和运动方案", response_model=list[PlanItem])
def submit_life_plan(payload: LifePlanInput):
    return run_workflow(save_life_plan, payload)


@app.get("/api/life_plan", summary="读取现有生活方案和当天打卡")
def get_life_plan(today: date, userId: int = Query(gt=0, le=2**63 - 1)):
    return run_workflow(read_life_plan, userId, today)


@app.get("/api/articles", summary="读取首页糖尿病科普文章")
def get_articles(expanded: bool = False):
    return run_workflow(list_articles, expanded)


@app.get("/api/article", summary="按编号读取科普文章")
def get_article(id: int = Query(gt=0, le=2**63 - 1)):
    return run_workflow(article_detail, id)


@app.get("/api/diabetes-types", summary="读取糖尿病类型和详情")
def get_diabetes_types():
    return {"result": run_workflow(diabetes_types)}


@app.post("/api/test/life_plan", tags=["工作流测试"], summary="预览饮食和运动方案", response_model=list[PlanItem])
def preview_life_plan(payload: LifePlanInput):
    return run_workflow(generate_life_plan, payload)


@app.post("/api/health_news", summary="生成健康资讯标签或详情")
@app.post("/api/test/health_news", tags=["工作流测试"], summary="预览健康资讯")
def run_health_news(payload: HealthNewsInput):
    return run_workflow(health_news, payload)


@app.post("/api/card_analysis", summary="分析最近一周的打卡记录")
@app.post("/api/test/card_analysis", tags=["工作流测试"], summary="预览打卡分析")
def run_card_analysis(payload: CardAnalysisInput):
    return run_workflow(card_analysis, payload)


@app.post("/api/checkins", summary="保存或更新今天的打卡")
def submit_checkin(payload: CheckinInput):
    return run_workflow(save_checkin, payload)


@app.get("/api/checkins", summary="按月查看打卡记录")
def list_checkins(
    userId: int = Query(gt=0, le=2**63 - 1),
    month: str = Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$"),
    latestIfEmpty: bool = Query(default=False),
):
    return run_workflow(monthly_checkins, userId, month, latestIfEmpty)


@app.get("/api/personal_summary", summary="读取个人中心统计")
def get_personal_summary(today: date, userId: int = Query(gt=0, le=2**63 - 1)):
    return run_workflow(personal_summary, userId, today)


@app.post("/api/assistant", summary="AI 糖尿病生活助手")
def run_user_assistant(payload: UserChatInput, stream: bool = False):
    if stream:
        return stream_response(assistant_turn(payload, [turn.model_dump() for turn in payload.history]))
    return run_workflow(user_assistant, payload, [turn.model_dump() for turn in payload.history])


@app.post("/api/test/assistant", tags=["工作流测试"], summary="预览 AI 生活助手")
def preview_user_assistant(payload: UserChatInput):
    return run_workflow(user_assistant, payload, [turn.model_dump() for turn in payload.history], True)


@app.post("/api/admin_assistant", summary="AI 智能管理助手")
def run_admin_assistant(payload: AdminAssistantInput):
    return run_workflow(admin_assistant, payload)


@app.post("/api/test/admin_assistant", tags=["工作流测试"], summary="预览 AI 管理助手")
def preview_admin_assistant(payload: AdminAssistantInput):
    return run_workflow(admin_assistant, payload, True)


@app.get("/api/mobile/status", include_in_schema=False)
def mobile_status():
    """Connectivity check without database or model access."""
    return {"app": "diabetes-daily", "protocol": 1, "streaming": True,
            "adminSections": True, "adminIntent": "model"}


@app.get("/", include_in_schema=False)
def login_page():
    return RedirectResponse("/login.html?v=login-progress-2", headers={"Cache-Control": "no-store"})


class FrontendFiles(StaticFiles):
    async def get_response(self, path, scope):
        if any(part.startswith(".") for part in Path(path).parts):
            raise HTTPException(404)
        response = await super().get_response(path, scope)
        if path == "login.html":
            response.headers["Cache-Control"] = "no-store"
        elif Path(path).suffix.lower() in {".html", ".js", ".mjs", ".css"}:
            response.headers["Cache-Control"] = "no-cache, max-age=0, must-revalidate"
        return response


app.mount("/", FrontendFiles(directory=FRONTEND))


def start_local():
    import json
    from urllib.error import URLError
    from urllib.request import ProxyHandler, build_opener

    import uvicorn

    local = build_opener(ProxyHandler({}))
    def status(port):
        try:
            with local.open(f"http://127.0.0.1:{port}/api/mobile/status", timeout=1) as response:
                info = json.load(response)
                return info if isinstance(info, dict) else {}
        except (URLError, OSError, ValueError):
            return {}

    address = "http://127.0.0.1:8788/"
    primary = status(8788)
    if primary.get("app") != "diabetes-daily":
        print(f"Open {address}", flush=True)
        uvicorn.run(app, host="127.0.0.1", port=8788)
        return
    if primary.get("adminSections") and primary.get("adminIntent") == "model":
        print(f"FastAPI is already running. Open {address}")
        return
    raise SystemExit("检测到 8788 端口仍在运行旧版后端。请在原窗口按 Ctrl+C 停止旧服务，再重新启动。")


if __name__ == "__main__":
    start_local()
