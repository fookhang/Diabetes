import asyncio
import io
import json
import os
import unittest
from unittest.mock import patch

from .app import app
from .articles import article_detail, diabetes_types
from .chat_stream import AnswerDecoder, visible, upstream
from .health_news import HealthNewsInput, health_news


class MockStream(io.BytesIO):
    headers = {"Content-Type": "text/event-stream"}

    def __init__(self, fragments, done=True):
        content = "".join("data: " + json.dumps({"choices": [{"delta": {"content": item}}]},
                                                 ensure_ascii=False) + "\n\n" for item in fragments)
        super().__init__((content + ("data: [DONE]\n\n" if done else "")).encode())


async def submit(path, stream=True):
    body = json.dumps({"query": "示例问题", "userId": 12}).encode()
    scope = dict(type="http", asgi={"version": "3.0"}, http_version="1.1",
                 method="POST", scheme="http", path=path, raw_path=path.encode(),
                 query_string=b"stream=true" if stream else b"", root_path="",
                 headers=[(b"content-type", b"application/json")],
                 client=("127.0.0.1", 51000), server=("127.0.0.1", 8788))
    sent = False
    events = []

    async def receive():
        nonlocal sent
        if sent:
            await asyncio.Event().wait()
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        if message["type"] == "http.response.start":
            assert message["status"] == 200
        elif message.get("body"):
            events.append(json.loads(message["body"]))

    await app(scope, receive, send)
    return events


@patch.dict(os.environ, MODEL_BASE_URL="https://example.invalid", MODEL_NAME="test")
class MobileReadingTests(unittest.TestCase):
    def test_chunk_boundaries(self):
        value = '一句话。\\ 测试"引号"。\n新段落🧭'
        raw = json.dumps({"answer": value, "other": "hidden"})
        decoder = AnswerDecoder()
        self.assertEqual(''.join(decoder.feed(c) for c in raw), value)
        self.assertEqual(AnswerDecoder().feed('{"tool":"x","arguments":{"answer":"bad"}}'), '')
        self.assertEqual(''.join(visible(iter('<think>不显示</think>一<details open>隐藏</details>二'))), '一二')

    def test_assistant_tools_and_metadata(self):
        def tool(name, args, profile, uid, preview):
            profile["age"] = 43
            return {"private": "not in reply"}

        responses = [MockStream(['{"tool":"execute_SQL","arguments":{}}']),
                     MockStream(['{"ans', 'wer":"你好', '。\\n', '下一行。"}'])]
        with patch('backend.assistants.retrieve_knowledge', return_value=[]), \
             patch('backend.assistants.user_tool', side_effect=tool) as called, \
             patch('backend.chat_stream.urlopen', side_effect=responses) as upstream_call:
            events = asyncio.run(submit('/api/assistant'))
            self.assertTrue(json.loads(upstream_call.call_args.args[0].data)['stream'])
        self.assertEqual(called.call_count, 1)
        self.assertEqual([e['text'] for e in events if e['type']=='delta'], ['你好','。\n','下一行。'])
        self.assertEqual(events[-1], {"type":"done","answer":"你好。\n下一行。","profile_updates":{"age":43}})

    def test_doctor_streams_and_failure(self):
        with patch('backend.doctor_chat.retrieve_knowledge', return_value=[]):
            for name in ['zhao-xiaofeng','sun-yaqin','zhou-wei']:
                with patch('backend.chat_stream.urlopen', return_value=MockStream(['<thi','nk>隐藏</think>','一','二'])):
                    events=asyncio.run(submit('/api/doctors/'+name))
                    self.assertEqual([e.get('text') for e in events],[None,'一','二',None])
                    self.assertEqual(events[-1]['answer'], '一二')
            with patch('backend.chat_stream.urlopen',return_value=MockStream(['未完成'],done=False)):
                events=asyncio.run(submit('/api/doctors/zhou-wei'))
                self.assertEqual(events[-1]['type'],'error')
            with patch('backend.doctor_chat.request_text',return_value="旧客户端"):
                self.assertEqual(asyncio.run(submit('/api/doctors/zhou-wei',False))[0]['answer'],'旧客户端')

    def test_fallback_response(self):
        reply=io.BytesIO(b'{"choices":[{"message":{"content":"ok"}}]}')
        reply.headers={"Content-Type":"application/json; charset=utf-8"}
        with patch('backend.chat_stream.urlopen',return_value=reply):
            self.assertEqual(list(upstream([])),['ok'])

    def test_read_queries(self):
        with patch('backend.articles.database_workflow',side_effect=[
                {"result":[{"article_id":7,"content":"test"}]},
                {"result":[{"type_id":1}]}]) as db:
            self.assertEqual(article_detail(7)['content'],'test')
            self.assertEqual(diabetes_types()[0]['type_id'],1)
            with self.assertRaises(ValueError):
                article_detail(-1)
            self.assertEqual(db.call_count,2)
            self.assertIn("WHERE article_id = 7 LIMIT 1",db.call_args_list[0].args[0])

    def test_structured_and_legacy_articles(self):
        new={"title":"示例","tags":[],"intro":"开头。","sections":[
            {"heading":"第一节","paragraphs":["段一。","段二。"]},{"heading":"第二节","paragraphs":["段三。"]}]}
        old={"title":"旧文章","tags":[],"content":"正文"}
        with patch('backend.health_news.retrieve_knowledge',return_value=[]), \
             patch('backend.health_news.request_text',side_effect=[json.dumps(new),json.dumps(old)]):
            payload=HealthNewsInput(type='详情', title='示例')
            self.assertEqual(health_news(payload)['content']['content'],
                             '开头。\n\n### 第一节\n\n段一。\n\n段二。\n\n### 第二节\n\n段三。')
            self.assertEqual(health_news(payload)['content'],old)
