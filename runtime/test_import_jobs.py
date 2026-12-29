"""D5 持久结果、幂等重放、安全单项重试，使用真实隔离 SQLite。"""
import hashlib
import threading
import unittest
from contextlib import closing
from unittest.mock import patch
from urllib.parse import urlencode
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient

import test_import
from import_jobs import ImportJobs
from import_job_routes import add_import_job_routes
from library_store import LibraryError


class JobTests(unittest.TestCase):
    def setUp(self):
        test_import.ImportTests.setUp(self)
        self.jobs = ImportJobs(self.store, self.service)
        add_import_job_routes(self.app, self.jobs, "read-test", "write-test", "http://127.0.0.1:5173")
        self.identifier = str(uuid4())

    def tearDown(self):
        self.jobs.close()
        test_import.ImportTests.tearDown(self)

    def post(self, identifier=None, name="中文 重试.md", body=b"# Knowledge\n\nknowledge retry tests", policy="version", headers=None):
        return self.client.post("/v1/workbench/imports/jobs?" + urlencode({"filename": name, "policy": policy}),
                                content=body, headers={**self.headers, "X-Knowledge-Request": identifier or self.identifier, **(headers or {})})

    def retry(self, attempt=1):
        return self.client.post(f"/v1/workbench/imports/jobs/{self.identifier}/retry?attempt={attempt}", headers=self.headers)

    def test_request_replay_is_durable_and_does_not_call_import_again(self):
        with patch.object(self.service, "import_file", wraps=self.service.import_file) as importer:
            first = self.post().json()
            self.assertEqual(first["status"], "completed")
            self.jobs.close()
            self.jobs = ImportJobs(self.store, self.service)
            repeat = self.jobs.create(self.identifier, "中文 重试.md", "version", b"# Knowledge\n\nknowledge retry tests")
            self.assertEqual(first, repeat)
            self.assertEqual(importer.call_count, 1)
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 1)

    def test_same_request_different_content_or_policy_is_rejected(self):
        self.post()
        self.assertEqual(self.post(body=b"different").status_code, 409)
        self.assertEqual(self.post(policy="skip").status_code, 409)
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 1)

    def test_skip_keeps_original_file_and_versions(self):
        first = self.post().json()
        target = next(self.service.directory.glob("*/*.md"))
        original = target.read_bytes()
        skipped = self.post(identifier=str(uuid4()), body=b"different", policy="skip").json()
        self.assertEqual(skipped["status"], "skipped")
        self.assertEqual(skipped["result"]["document"]["id"], first["result"]["document"]["id"])
        self.assertEqual(target.read_bytes(), original)
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 1)

    def test_version_policy_preserves_upstream_identity(self):
        first = self.post().json()
        changed = self.post(identifier=str(uuid4()), body=b"knowledge another version").json()
        self.assertNotEqual(first["result"]["document"]["id"], changed["result"]["document"]["id"])
        self.assertEqual(first["result"]["document"]["sourceId"], changed["result"]["document"]["sourceId"])

    def test_skip_uses_current_head_after_old_version_is_restored(self):
        first = self.post().json()
        self.post(identifier=str(uuid4()), body=b"knowledge newer version")
        self.post(identifier=str(uuid4()))
        skipped = self.post(identifier=str(uuid4()), policy="skip", body=b"another file").json()
        self.assertEqual(skipped["result"]["document"]["id"], first["result"]["document"]["id"])
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 2)

    def test_retry_only_failed_item_and_repeated_attempt_never_writes_again(self):
        self.service.lock.acquire()
        try:
            failed = self.post().json()
        finally:
            self.service.lock.release()
        self.assertEqual(failed["status"], "failed")
        self.assertEqual(failed["error"], "import_busy")
        self.assertTrue(failed["retryable"])
        with patch.object(self.service, "import_file", wraps=self.service.import_file) as importer:
            recovered = self.retry().json()
            repeated = self.retry().json()
            self.assertEqual(recovered, repeated)
            self.assertEqual(recovered["attempts"], 2)
            self.assertEqual(importer.call_count, 1)
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 1)

    def test_invalid_encoding_has_reason_and_no_core_write(self):
        before = hashlib.sha256(self.database.read_bytes()).hexdigest()
        job = self.post(body=b"\xff").json()
        self.assertEqual(job["status"], "failed")
        self.assertEqual(job["error"], "import_encoding_invalid")
        self.assertFalse(job["retryable"])
        self.assertEqual(self.retry().status_code, 409)
        self.assertEqual(before, hashlib.sha256(self.database.read_bytes()).hexdigest())

    def test_postwrite_failure_cannot_be_retried(self):
        original = self.service.import_file
        def uncertain(*args):
            original(*args)
            raise LibraryError("library_read_failed")
        with patch.object(self.service, "import_file", side_effect=uncertain):
            job = self.post().json()
        self.assertEqual(job["status"], "unconfirmed")
        self.assertFalse(job["retryable"])
        self.assertEqual(self.retry().status_code, 409)
        self.assertEqual(self.store.page("documents", 20, 0)["total"], 1)

    def test_interrupted_processing_becomes_unconfirmed_after_restart(self):
        self.post()
        with closing(self.jobs.connect(write=True)) as db, db:
            db.execute("UPDATE jobs SET status='processing',result=NULL WHERE id=?", (self.identifier,))
        self.jobs.close(); self.jobs = ImportJobs(self.store, self.service)
        self.assertEqual(self.jobs.get(self.identifier)["status"], "unconfirmed")
        with self.assertRaises(LibraryError): self.jobs.retry(self.identifier, 1)

    def test_readonly_history_survives_without_new_writer(self):
        self.post(); self.jobs.close()
        readonly = ImportJobs(self.store, None)
        before = self.jobs.path.read_bytes()
        self.assertEqual(readonly.page()["total"], 1)
        self.assertEqual(readonly.get(self.identifier)["status"], "completed")
        self.assertEqual(before, self.jobs.path.read_bytes())
        with self.assertRaises(LibraryError): readonly.retry(self.identifier, 1)

    def test_processing_is_observable_and_conflicting_payload_rejected(self):
        started, finish = threading.Event(), threading.Event()
        original = self.service.import_file
        def slow(*args):
            started.set(); finish.wait(5); return original(*args)
        outcome = []
        with patch.object(self.service, "import_file", side_effect=slow):
            thread = threading.Thread(target=lambda: outcome.append(self.post().json()))
            thread.start()
            try:
                self.assertTrue(started.wait(5))
                self.assertEqual(self.jobs.get(self.identifier)["status"], "processing")
                self.assertEqual(self.post().json()["status"], "processing")
                self.assertEqual(self.post(body=b"changed").status_code, 409)
            finally:
                finish.set(); thread.join(10)
        self.assertEqual(outcome[0]["status"], "completed")

    def test_only_one_write_host_can_own_task_journal(self):
        with self.assertRaises(LibraryError): ImportJobs(self.store, self.service)
        self.assertEqual(self.post().status_code, 200)

    def test_api_auth_and_query_body_boundaries(self):
        self.assertEqual(self.client.get("/v1/workbench/imports/jobs").status_code, 401)
        self.assertEqual(self.client.get("/v1/workbench/imports/jobs?database=x", headers={"Authorization": "Bearer read-test"}).status_code, 400)
        self.assertEqual(self.post(headers={"Authorization": "Bearer read-test"}).status_code, 401)
        self.assertEqual(self.post(headers={"Origin": "https://evil.example"}).status_code, 403)
        self.assertEqual(self.post(headers={"X-Knowledge-Library": "wrong"}).status_code, 409)
        self.assertEqual(self.post(identifier="bad").status_code, 400)
        self.assertEqual(self.post(policy="delete").status_code, 400)
        self.assertEqual(self.client.post(f"/v1/workbench/imports/jobs/{self.identifier}/retry?attempt=1", content=b"x", headers=self.headers).status_code, 400)


if __name__ == "__main__": unittest.main()
