"""Counter deltas and conservative latency bucket bounds; no per-user labels."""
def summarize(key, current, previous):
    if previous and current.get("startedAt") != previous.get("startedAt"):
        previous = None
    counters = current.get("counters", current)
    before = (previous or {}).get("counters", previous or {})
    def delta(name):
        if not before:
            return None
        value = counters.get(name, 0) - before.get(name, 0)
        return value if value >= 0 else None
    if key == "api_metrics":
        count, failures = delta("requests_total"), delta("server_errors_total")
        failures = failures or 0
        p95 = None
        over = False
        if count:
            for bound in [50, 100, 250, 500, 1000, 5000]:
                number = delta("request_duration_ms_bucket_le_" + str(bound))
                if number is not None and number >= count * .95:
                    p95 = bound
                    break
            over = p95 is None
        rate = failures / count if count else None
        return dict(requests=count, failures=failures, errorRate=rate, p95UpperMs=p95,
                    overloaded=bool(count and (over or p95 > 500)),
                    failed=bool(count and (over or p95 > 500 or rate > .01)))
    count = delta("durable_acks_total")
    elapsed = delta("ack_duration_us_total")
    failures = sum(delta(name) or 0 for name in ["persistence_failures_total", "queue_rejected_total", "history_failures_total"])
    mean = round(elapsed / count / 1000, 2) if count and elapsed is not None else None
    return dict(acknowledged=count, failures=failures, meanAckMs=mean,
                failed=bool(failures or (mean is not None and mean > 500)))
