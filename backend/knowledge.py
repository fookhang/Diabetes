import os
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from .http_client import post_json


def retrieve_knowledge(query, dataset_setting, top_k=4):
    base_url = os.environ["DIFY_KNOWLEDGE_BASE_URL"].rstrip("/")
    api_key = os.environ["DIFY_DATASET_API_KEY"]
    dataset_ids = [value.strip() for value in os.environ.get(dataset_setting, "").split(",") if value.strip()]
    if not (base_url and api_key and dataset_ids):
        raise RuntimeError(f"请配置 Dify 知识库地址、API Key 和 {dataset_setting}")

    payload = {
        "query": query,
        "retrieval_model": {
            "search_method": "semantic_search",
            "reranking_enable": False,
            "top_k": top_k,
            "score_threshold_enabled": False,
        },
    }

    def retrieve(dataset_id):
        endpoint = f"{base_url}/datasets/{quote(dataset_id, safe='')}/retrieve"
        return post_json(endpoint, payload, api_key)["records"]

    if len(dataset_ids) == 1:
        records = retrieve(dataset_ids[0])
    else:
        with ThreadPoolExecutor(max_workers=len(dataset_ids)) as executor:
            records = [record for batch in executor.map(retrieve, dataset_ids) for record in batch]
    return sorted(records, key=lambda record: record.get("score") or 0, reverse=True)[:top_k]
