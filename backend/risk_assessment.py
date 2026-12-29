import json
import os
import re

from pydantic import AliasChoices, BaseModel, Field

from .database_workflow import database_workflow, sql_literal
from .http_client import post_json

PROFILE_FIELDS = {
    "userid": "用户ID",
    "sex": "性别",
    "age": "年龄",
    "height": "身高",
    "weight": "体重",
    "familyhistory": "家族病史",
    "waistline": "腰围",
    "systolicPressure": "收缩压",
    "isPregnancy": "是否处于妊娠期",
    "disease": "是否患病",
}
# Each model prompt includes the profile from the submitted form.
RISK_MESSAGES = """你是一个糖尿病专家，可以通过以下条件评估用户患糖尿病的风险。

| 评估指标 | 范围与分值 |
| --- | --- |
| 年龄（岁） | 20～24：0；25～34：4；35～39：8；40～44：11；45～49：12；50～54：13；55～59：15；60～64：16；65～74：18 |
| BMI（kg/m²） | <22.0：0；22.0～23.9：1；24.0～29.9：3；≥30.0：5 |
| 男性腰围（cm） | <75.0：0；75.0～79.9：3；80.0～84.9：5；85.0～89.9：7；90.0～94.9：8；≥95.0：10 |
| 女性腰围（cm） | <70.0：0；70.0～74.9：3；75.0～79.9：5；80.0～84.9：7；85.0～89.9：8；≥90.0：10 |
| 收缩压（mmHg） | <110：0；110～119：1；120～129：3；130～139：6；140～149：7；150～159：8；≥160：10 |
| 糖尿病家族史 | 无：0；有（父母、同胞、子女）：6 |
| 性别 | 女性：0；男性：2 |

- 总分 ≥25 分：提示糖尿病高危风险，需进一步检测空腹血糖、餐后 2 小时血糖或糖化血红蛋白（HbA1c）以明确诊断。
- 总分 <25 分：风险较低，但建议定期体检并保持健康生活方式。

请评估用户是高风险还是低风险，并给出建议。直接输出最终结果，不输出思考过程。请在“低风险”和“高风险”中选择一项，并使用中文引号。
输出格式：[【低风险】“建议内容”] 或 [【高风险】“建议内容”]

用户档案：{profile}"""

TYPE_MESSAGES = """您是一个糖尿病专家，可以根据用户的身体各项数据评估其最可能面临哪类糖尿病风险。
请用清晰简洁的语言描述评估结果，避免使用专业术语，便于用户理解。

示例输入：
年龄：35 岁，性别：女，身高：160 cm，体重：70 kg，家族糖尿病史：父亲患有三型糖尿病，腰围：110 cm，收缩压：120 mmHg。

示例输出：
【2 型糖尿病】“建议您饮食调整、运动、口服降糖药，必要时注射胰岛素。”

用户档案：{profile}"""


class RiskInput(BaseModel):
    userid: int = Field(gt=0, le=2**63 - 1, validation_alias=AliasChoices("userid", "userId"), examples=[1])
    age: float = Field(gt=0, allow_inf_nan=False, examples=[55])
    sex: str = Field(min_length=1, max_length=256, examples=["女"])
    height: float = Field(gt=0, allow_inf_nan=False, examples=[170])
    weight: float = Field(gt=0, allow_inf_nan=False, examples=[75])
    familyhistory: str = Field(
        min_length=1, max_length=255, validation_alias=AliasChoices("familyhistory", "familyHistory"), examples=["糖尿病"]
    )
    waistline: float | None = Field(default=None, ge=0, allow_inf_nan=False, examples=[90])
    systolicPressure: float | None = Field(default=None, ge=0, allow_inf_nan=False, examples=[135])
    isPregnancy: str | None = Field(default=None, max_length=48, examples=["否"])
    disease: str = Field(min_length=1, max_length=48, examples=["否"])


class RiskOutput(BaseModel):
    ret: str | None
    disease: str


def run_model(template, user_profile, **completion_params):
    url = os.environ["MODEL_BASE_URL"].rstrip("/")
    name = os.environ["MODEL_NAME"]
    if not (url and name):
        raise RuntimeError("请配置模型地址和模型名")
    response = post_json(f"{url}/chat/completions", {
        "model": name,
        "messages": [{"role": "system", "content": template.format(profile=user_profile)}],
        **completion_params,
    }, os.getenv("MODEL_API_KEY"), timeout=60)
    return response["choices"][0]["message"]["content"] or ""


def extract_content(text):
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.I)
    lower = text.lower()
    if "<think>" not in lower and "</think>" in lower:
        text = text[lower.rindex("</think>") + len("</think>"):]
    start = text.find("【")
    if start == -1:
        return ""
    result = text[start:].rstrip()
    if text[:start].rstrip().endswith("[") and result.endswith("]"):
        result = result[:-1].rstrip()
    return result.replace('"', '“').replace("'", "’")


def assess_risk(profile):
    result = None
    if profile.disease == "否":
        inputs = profile.model_dump()
        user_profile = json.dumps({label: inputs[field] for field, label in PROFILE_FIELDS.items()}, ensure_ascii=False)
        result = extract_content(run_model(RISK_MESSAGES, user_profile))
        if "【高风险】" in result:
            type_result = extract_content(run_model(TYPE_MESSAGES, user_profile, temperature=0.6))
            # The merge node selects arg2 (the first risk result) when populated.
            result = result or type_result
    return {"ret": result, "disease": profile.disease}


def save_risk_profile(profile):
    assessment = assess_risk(profile)
    values = {
        "userId": profile.userid,
        "age": profile.age,
        "sex": profile.sex,
        "height": profile.height,
        "weight": profile.weight,
        "familyHistory": profile.familyhistory,
        "waistline": profile.waistline,
        "systolicPressure": profile.systolicPressure,
        "isPregnancy": profile.isPregnancy,
        "message": assessment["ret"] or "",
        "disease": profile.disease,
    }
    literals = ", ".join(sql_literal(value) for value in values.values())
    sql = f"INSERT OR REPLACE INTO user_risk_info ({', '.join(values)}) VALUES ({literals})"
    if database_workflow(sql)["result"] != [{"result": 1}]:
        raise RuntimeError("数据库未确认健康档案写入")
    return assessment
