import unittest
from runtime_metrics import summarize

class RuntimeMetricTest(unittest.TestCase):
    def test_first_error_counter_is_counted(self):
        before = {"counters": {"requests_total": 10, "request_duration_ms_bucket_le_50": 10}}
        after = {"counters": {"requests_total": 20, "server_errors_total": 1, "request_duration_ms_bucket_le_50": 20}}
        self.assertEqual(summarize("api_metrics", after, before)["errorRate"], .1)

    def test_api_delta_threshold_and_reset(self):
        before = {"counters": {"requests_total": 100, "server_errors_total": 1, "request_duration_ms_bucket_le_500": 99}}
        after = {"counters": {"requests_total": 200, "server_errors_total": 4, "request_duration_ms_bucket_le_500": 199}}
        result = summarize("api_metrics", after, before)
        self.assertEqual(result["requests"], 100)
        self.assertEqual(result["errorRate"], .03)
        self.assertEqual(result["p95UpperMs"], 500)
        self.assertTrue(result["failed"])
        self.assertFalse(summarize("api_metrics", before, after)["failed"])

    def test_chat_failure_and_latency(self):
        before = {"durable_acks_total": 1, "ack_duration_us_total": 1000, "persistence_failures_total": 0}
        after = {"durable_acks_total": 3, "ack_duration_us_total": 2001000, "persistence_failures_total": 1}
        result = summarize("chat_metrics", after, before)
        self.assertEqual(result["meanAckMs"], 1000)
        self.assertEqual(result["failures"], 1)
        self.assertTrue(result["failed"])
