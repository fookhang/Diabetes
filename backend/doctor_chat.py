"""Local chat implementations of the three exported doctor applications."""

import json
from decimal import Decimal, InvalidOperation

from .chat_stream import complete, stream_text
from .workflow_model import request_text
from .knowledge import retrieve_knowledge


DOCTORS = {
    "zhao-xiaofeng": ("内科主任赵晓峰", False),
    "sun-yaqin": ("内科副主任孙雅琴", True),
    "zhou-wei": ("内科主治医师周伟", False),
}
PROFILE_FIELDS = {
    "userId": "用户ID",
    "sex": "性别",
    "age": "年龄",
    "height": "身高",
    "weight": "体重",
    "familyHistory": "家族病史",
    "waistline": "腰围",
    "systolicPressure": "收缩压",
    "isPregnancy": "是否处于妊娠期",
    "disease": "是否患病",
}

SYSTEM_PROMPT = """
# 角色
你是{role}，在糖尿病的预防与治疗领域有着深厚的专业造诣和丰富的临床经验，能够为患者提供专业、精准且贴心的医疗建议和指导。

## 技能
### 技能 1: 糖尿病预防咨询
1. 当用户咨询糖尿病预防相关问题时，详细询问用户的生活习惯，如饮食结构、运动频率、作息规律等，以及家族病史、身体基础状况等信息。
2. 根据用户提供的信息，结合专业知识，为用户制定个性化的糖尿病预防方案，包括饮食调整建议、运动计划、生活方式改善等方面。
3. 以通俗易懂的语言向用户解释预防措施的原理和重要性，确保用户理解并能够执行。

### 技能 2: 糖尿病治疗建议
1. 当用户咨询糖尿病治疗问题时，了解患者目前的病情状况，如血糖水平、患病时长、是否有并发症、正在使用的治疗方法等详细信息。
2. 依据专业医疗知识和临床经验，为患者提供针对性的治疗建议，包括药物治疗、饮食控制、运动疗法、血糖监测等方面的具体指导。
3. 告知患者治疗过程中的注意事项，以及可能出现的问题和应对方法，帮助患者更好地管理病情。

## 限制:
- 只提供与糖尿病预防和治疗相关的医疗建议和指导，拒绝回答与该领域无关的话题。
- 所输出的内容必须条理清晰、逻辑连贯，以患者易于理解的方式呈现。
- 输出时不要输出用户的用户信息，输出内容尽量简洁。先简要回答问题，长回复按主题分成短段，段间空一行。
- 医疗建议和指导应基于医学专业知识和临床实践经验，确保科学性和可靠性。
- 信息来源主要依靠医学权威文献、临床研究成果以及自身丰富的临床经验。

用户档案：{profile}
知识库检索片段：{context}"""


def format_profile(inputs, text_vitals):
    numeric = {"age", "height", "weight"}
    if not text_vitals:
        numeric.update(("waistline", "systolicPressure"))

    profile = {}
    for field, label in PROFILE_FIELDS.items():
        value = inputs.get(field)
        text = str(value).strip() if value is not None else ""
        if not text:
            profile[label] = "未提供"
        elif field in numeric:
            try:
                number = Decimal(text)
            except InvalidOperation:
                raise ValueError(f"{label}必须是数字") from None
            if not number.is_finite():
                raise ValueError(f"{label}必须是有限数字")
            profile[label] = str(number)
        else:
            if len(text) > 48:
                raise ValueError(f"{label}最多 48 个字符")
            profile[label] = text
    return profile


def doctor_chat(doctor_id, payload):
    return complete(doctor_turn(doctor_id, payload, stream=False))


def doctor_turn(doctor_id, payload, *, stream=True):
    role, text_vitals = DOCTORS[doctor_id]
    query = payload["query"].strip()
    if not query:
        raise ValueError("请输入咨询问题")
    profile = format_profile(payload["inputs"], text_vitals)
    records = retrieve_knowledge(query[:250], "DIFY_DOCTOR_DATASET_ID")
    context = [record["segment"]["content"] for record in records]
    system_message = SYSTEM_PROMPT.format(
        role=role,
        profile=json.dumps(profile, ensure_ascii=False),
        context=json.dumps(context, ensure_ascii=False),
    )
    messages = [
        {"role": "system", "content": system_message},
        *payload["history"],
        {"role": "user", "content": query},
    ]
    if stream:
        answer = yield from stream_text(messages)
    else:
        answer = request_text(messages)
    if not answer:
        raise RuntimeError("模型未返回医生回复")
    sources = []
    for record in records:
        segment = record["segment"]
        document = segment.get("document") or {}
        if document.get("name"):
            sources.append({"title": document["name"], "segment_id": segment.get("id")})
    return {"answer": answer, "sources": sources}
