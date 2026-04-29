# app/metrics.py — вариант 1: использовать DEFAULT registry
import json, time
from pathlib import Path
from prometheus_client import Counter, generate_latest, REGISTRY

NEWS_CREATED = Counter('safedeal_news_created_total', 'Total number of news created')
USERS_REGISTERED = Counter('safedeal_users_registered_total', 'Total number of registered users')
NOTIFS_SENT = Counter('safedeal_notifications_sent_total', 'Total notifications sent')

def increment_news_created(n=1):
    NEWS_CREATED.inc(n)

def increment_user_registered(n=1):
    USERS_REGISTERED.inc(n)

def increment_notifs_sent(n=1):
    NOTIFS_SENT.inc(n)

def prometheus_metrics_bytes() -> bytes:
    # если нужно получить прометей-формат вручную
    return generate_latest(REGISTRY)

def metrics_to_json_file(path: str = "metrics_dump.json"):
    data = {}
    for metric in REGISTRY.collect():
        samples = []
        for s in metric.samples:
            samples.append({
                "name": s.name,
                "labels": s.labels,
                "value": float(s.value),
                "scrape_timestamp": s.timestamp if getattr(s, "timestamp", None) else None
            })
        data[metric.name] = {
            "documentation": metric.documentation,
            "type": metric.type,
            "samples": samples
        }
    out = {"generated_at": int(time.time()), "metrics": data}
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
