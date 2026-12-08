from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
from io import StringIO
import json
import os
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import deploy


SHA = "a" * 40
PREVIOUS_SHA = "b" * 40
DEPLOYMENT_ID = "dpl_test123"
PREVIOUS_DEPLOYMENT_ID = "dpl_previous123"
API_ORIGIN = "https://example.onrender.com"
WEB_ORIGIN = "https://example.vercel.app"
BRANCH = "feat/preview"

ENVIRONMENT = {
    "GITHUB_REPOSITORY": "example/store",
    "GITHUB_REPOSITORY_ID": "789",
    "GH_TOKEN": "test-github-token",
    "RENDER_DEPLOY_HOOK_URL": "https://api.render.com/deploy/srv-example?key=test-render-token",
    "RENDER_API_ORIGIN": API_ORIGIN,
    "PRODUCTION_WEB_ORIGIN": WEB_ORIGIN,
    "VERCEL_TOKEN": "test-vercel-token",
    "VERCEL_TEAM_ID": "team_example",
    "VERCEL_PROJECT_ID": "prj_example",
    "VERCEL_PROJECT_NAME": "store",
}


def vercel_deployment(*, sha=SHA, branch=BRANCH, deployment_id=DEPLOYMENT_ID, target=None, state="READY"):
    return {
        "id": deployment_id,
        "projectId": "prj_example",
        "target": target,
        "readyState": state,
        "url": "store-branch-example.vercel.app",
        "gitSource": {"type": "github", "repoId": 789, "ref": branch, "sha": sha},
    }


def pull_request(*, same_repo=True, sha=SHA, base="main", state="open"):
    return {
        "number": 44,
        "state": state,
        "base": {"ref": base, "repo": {"id": 789}},
        "head": {"ref": BRANCH, "sha": sha, "repo": {"id": 789 if same_repo else 112}},
    }


def ready_production_list():
    return {"deployments": [vercel_deployment(branch="main", target="production")]}


def workflow_event(*, event="push", branch="main", conclusion="success", repo_id=789):
    return {
        "action": "completed",
        "repository": {"id": 789},
        "workflow_run": {
            "name": "CI",
            "event": event,
            "conclusion": conclusion,
            "head_branch": branch,
            "head_sha": SHA,
            "head_repository": {"id": repo_id},
            "pull_requests": [],
        },
    }


class DeploymentTest(unittest.TestCase):
    def setUp(self):
        self.addCleanup(patch.stopall)
        patch.dict(os.environ, ENVIRONMENT, clear=True).start()
        self.stdout = StringIO()
        patch("sys.stdout", self.stdout).start()

    def test_ineligible_events_are_rejected_before_provider_calls(self):
        ineligible = [
            ("production", workflow_event(conclusion="failure")),
            ("production", workflow_event(event="pull_request")),
            ("production", workflow_event(event="merge_group")),
            ("production", workflow_event(branch=BRANCH)),
            ("production", workflow_event(repo_id=112)),
            ("preview", workflow_event(event="pull_request", branch=BRANCH, repo_id=112)),
            ("preview", workflow_event(event="pull_request", branch=BRANCH, conclusion="cancelled")),
        ]
        with tempfile.TemporaryDirectory() as work, patch("deploy.request") as request:
            event_path = os.path.join(work, "event.json")
            os.environ["GITHUB_EVENT_PATH"] = event_path
            for command, event in ineligible:
                with self.subTest(command=command, event=event), patch("sys.argv", ["deploy.py", command]):
                    with open(event_path, "w", encoding="utf-8") as event_file:
                        json.dump(event, event_file)
                    self.assertEqual(deploy.main(), 0)
            request.assert_not_called()

    def test_production_waits_for_exact_revision_before_vercel_and_smoke(self):
        with (
            tempfile.TemporaryDirectory() as work, patch("deploy.request") as request,
            patch("deploy.datetime", wraps=datetime) as clock,
        ):
            clock.now.return_value = datetime(2026, 12, 8, 12, 20, tzinfo=timezone.utc)
            output_path = os.path.join(work, "outputs")
            os.environ["GITHUB_OUTPUT"] = output_path
            remote = vercel_deployment(branch="main", target="production")
            request.side_effect = [
                (200, {"object": {"sha": SHA}}),
                (202, None),
                (200, {"status": "ok", "sha": SHA, "startedAt": "2026-12-08T12:20:00.123456789Z"}),
                (200, {"id": DEPLOYMENT_ID, "target": "production"}),
                (200, remote),
                (200, {"status": "ok", "sha": SHA, "deploymentId": DEPLOYMENT_ID}),
            ]
            deploy.deploy_production(SHA)
            calls = request.call_args_list
            self.assertEqual(len(calls), 6)
            self.assertTrue(calls[0].args[1].endswith("/git/ref/heads/main"))
            self.assertEqual(calls[1].args[0], "POST")
            self.assertEqual(parse_qs(urlsplit(calls[1].args[1]).query)["ref"], [SHA])
            self.assertEqual(calls[2].args, ("GET", f"{API_ORIGIN}/healthz"))
            self.assertEqual(calls[3].kwargs["body"]["gitSource"], remote["gitSource"])
            self.assertEqual(calls[3].kwargs["body"]["target"], "production")
            self.assertEqual(parse_qs(urlsplit(calls[3].args[1]).query)["forceNew"], ["1"])
            self.assertEqual(parse_qs(urlsplit(calls[4].args[1]).query)["withGitRepoInfo"], ["true"])
            self.assertEqual(calls[5].args, ("GET", f"{WEB_ORIGIN}/api/healthz"))
            with open(output_path, encoding="utf-8") as output:
                self.assertIn(f"deployed=true\ndeployment_id={DEPLOYMENT_ID}\n", output.read())
            self.assertNotIn("token", self.stdout.getvalue())

    def test_stale_production_trigger_has_no_provider_side_effects(self):
        with patch("deploy.request", return_value=(200, {"object": {"sha": PREVIOUS_SHA}})) as request:
            deploy.deploy_production(SHA)
            request.assert_called_once()
            self.assertIn("no longer the main branch tip", self.stdout.getvalue())

    def test_render_health_rejects_stale_same_sha_and_another_revision(self):
        triggered = datetime(2026, 12, 8, 12, 20, tzinfo=timezone.utc)
        with patch("deploy.request") as request:
            request.side_effect = [
                (200, {"status": "ok", "sha": SHA, "startedAt": "2026-12-08T12:19:00Z"}),
                (200, {"status": "ok", "sha": PREVIOUS_SHA, "startedAt": "2026-12-08T12:21:00Z"}),
                (200, {"status": "ok", "sha": SHA, "startedAt": "2026-12-08T12:20:00.123456789Z"}),
            ]
            self.assertIsNone(deploy.render_health(API_ORIGIN, SHA, triggered))
            self.assertIsNone(deploy.render_health(API_ORIGIN, SHA, triggered))
            self.assertEqual(deploy.render_health(API_ORIGIN, SHA, triggered)["sha"], SHA)

    def test_web_alias_must_serve_the_exact_deployment_id(self):
        with patch("deploy.request", return_value=(200, {
            "status": "ok", "sha": SHA, "deploymentId": PREVIOUS_DEPLOYMENT_ID,
        })):
            self.assertIsNone(deploy.web_health(WEB_ORIGIN, SHA, DEPLOYMENT_ID))

    def test_wait_stops_on_deadline(self):
        with patch("deploy.time.monotonic", side_effect=[100, 103, 105]), patch("deploy.time.sleep") as sleep:
            with self.assertRaisesRegex(deploy.DeployError, "Timed out waiting for health"):
                deploy.wait_for(lambda: None, "health", 5)
            sleep.assert_called_once_with(2)

    def test_foreign_stale_and_retargeted_previews_do_not_call_vercel(self):
        for pr in (pull_request(same_repo=False), pull_request(sha=PREVIOUS_SHA), pull_request(base="dev")):
            with self.subTest(pr=pr), patch("deploy.request", return_value=(200, pr)) as request:
                deploy.deploy_preview(SHA, BRANCH, 44)
                request.assert_called_once()

    def test_resolves_missing_event_pr_and_posts_only_ready_preview(self):
        with patch("deploy.request") as request:
            request.side_effect = [
                (200, [pull_request(same_repo=False), pull_request()]),
                (200, pull_request()),
                (200, ready_production_list()),
                (200, {"id": DEPLOYMENT_ID, "target": None}),
                (200, vercel_deployment()),
                (200, [{"user": {"login": "reviewer"}, "body": deploy.PREVIEW_MARKER}]),
                (200, pull_request()),
                (201, {"id": 55}),
            ]
            deploy.deploy_preview(SHA, BRANCH, None)
            calls = request.call_args_list
            self.assertEqual(parse_qs(urlsplit(calls[0].args[1]).query)["head"], [f"example:{BRANCH}"])
            self.assertEqual(calls[3].kwargs["body"]["gitSource"], vercel_deployment()["gitSource"])
            self.assertNotIn("target", calls[3].kwargs["body"])
            self.assertEqual(calls[7].args[0], "POST")
            self.assertIn("[Open preview](https://store-branch-example.vercel.app)", calls[7].kwargs["body"]["body"])

    def test_preview_cannot_bootstrap_production(self):
        with patch("deploy.request", side_effect=[(200, pull_request()), (200, {"deployments": []})]) as request:
            with self.assertRaisesRegex(deploy.DeployError, "first Vercel production"):
                deploy.deploy_preview(SHA, BRANCH, 44)
            self.assertEqual([call.args[0] for call in request.call_args_list], ["GET", "GET"])

    def test_preview_rechecks_current_pr_before_comment(self):
        with patch("deploy.request") as request:
            request.side_effect = [
                (200, pull_request()),
                (200, ready_production_list()),
                (200, {"id": DEPLOYMENT_ID, "target": None}),
                (200, vercel_deployment()),
                (200, []),
                (200, pull_request(sha=PREVIOUS_SHA)),
            ]
            deploy.deploy_preview(SHA, BRANCH, 44)
            self.assertEqual([call.args[0] for call in request.call_args_list].count("POST"), 1)

    def test_ignored_build_updates_sticky_comment_only_with_verified_previous_preview(self):
        previous = {
            "id": 55, "user": {"login": "github-actions[bot]"},
            "body": f"{deploy.PREVIEW_MARKER}\n<!-- deployed: {PREVIOUS_DEPLOYMENT_ID} {PREVIOUS_SHA} -->",
        }
        skipped = {**vercel_deployment(state="CANCELED"), "buildSkipped": True}
        for branch, visible in ((BRANCH, True), ("other-branch", False)):
            with self.subTest(branch=branch), patch("deploy.request") as request:
                request.side_effect = [
                    (200, pull_request()),
                    (200, ready_production_list()),
                    (200, {"id": DEPLOYMENT_ID, "target": None}),
                    (200, skipped),
                    (200, [previous]),
                    (200, vercel_deployment(sha=PREVIOUS_SHA, deployment_id=PREVIOUS_DEPLOYMENT_ID, branch=branch)),
                    (200, pull_request()),
                    (200, {"id": 55}),
                ]
                deploy.deploy_preview(SHA, BRANCH, 44)
                comment = request.call_args
                self.assertEqual(comment.args[0], "PATCH")
                body = comment.kwargs["body"]["body"]
                self.assertIn(f"skipped the preview build for `{SHA}`", body)
                self.assertEqual("Open the previous preview" in body, visible)

    def test_canceled_build_needs_verified_ignore_outcome(self):
        with patch("deploy.request", return_value=(200, vercel_deployment(state="CANCELED"))):
            with self.assertRaisesRegex(deploy.DeployError, "failed or was canceled"):
                deploy.Vercel("789").wait(DEPLOYMENT_ID, BRANCH, SHA, None)

    def test_vercel_uses_deployment_list_when_details_omit_git_source(self):
        details = vercel_deployment()
        source = details.pop("gitSource")
        with patch("deploy.request", side_effect=[
            (200, details),
            (200, {"deployments": [{"uid": DEPLOYMENT_ID, "gitSource": source}]}),
        ]) as request:
            result = deploy.Vercel("789").wait(DEPLOYMENT_ID, BRANCH, SHA, None)
            self.assertEqual(result["gitSource"], source)
            self.assertEqual(parse_qs(urlsplit(request.call_args.args[1]).query)["sha"], [SHA])

    def test_hook_and_deployment_failures_do_not_print_provider_secrets(self):
        error = StringIO()
        with (
            tempfile.TemporaryDirectory() as work, patch("sys.argv", ["deploy.py", "production"]),
            redirect_stderr(error), redirect_stdout(self.stdout), patch("deploy.request", side_effect=[
                (200, {"object": {"sha": SHA}}),
                (403, {"error": "test-render-token"}),
            ]),
        ):
            event_path = os.path.join(work, "event.json")
            os.environ["GITHUB_EVENT_PATH"] = event_path
            with open(event_path, "w", encoding="utf-8") as event_file:
                json.dump(workflow_event(), event_file)
            self.assertEqual(deploy.main(), 1)
        self.assertIn("HTTP 403", error.getvalue())
        self.assertNotIn("test-render-token", error.getvalue())


if __name__ == "__main__":
    unittest.main()
