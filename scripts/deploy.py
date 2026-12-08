"""Deploy trusted CI revisions without putting provider responses in Actions logs."""

import argparse
from datetime import datetime, timezone
from http.client import HTTPException
import json
import os
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


SHA = re.compile(r"[0-9a-f]{40}")
DEPLOYMENT_ID = re.compile(r"dpl_[A-Za-z0-9]+")
RFC3339 = re.compile(r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})")
PREVIEW_URL = re.compile(r"[a-z0-9][a-z0-9-]*\.vercel\.app")
PREVIEW_MARKER = "<!-- eneba-vercel-preview -->"
PREVIEW_RECORD = re.compile(r"<!-- deployed: (dpl_[A-Za-z0-9]+) ([0-9a-f]{40}) -->")
IGNORED_MESSAGES = {
    'The Deployment has been canceled as a result of running the command defined in the "Ignored Build Step" setting.',
    "The Deployment has been canceled because this project was not affected",
}
POLL_INTERVAL = 5


class DeployError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(method, url, *, token=None, body=None):
    headers = {"Accept": "application/json", "User-Agent": "eneba-deployment"}
    if method == "GET":
        headers["Cache-Control"] = "no-cache"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    data = json.dumps(body).encode() if body is not None else None
    try:
        with build_opener(NoRedirect()).open(
            Request(url, data=data, method=method, headers=headers), timeout=12
        ) as response:
            payload = response.read(2_000_001)
            result = None
            if len(payload) <= 2_000_000:
                try:
                    result = json.loads(payload)
                except (ValueError, UnicodeError):
                    pass
            return response.status, result
    except HTTPError as error:
        error.close()
        return error.code, None
    except (OSError, URLError, ValueError, HTTPException):
        return 0, None


def require_env(name):
    value = os.environ.get(name)
    if not value:
        raise DeployError(f"{name} is required.")
    return value


def origin(value):
    parts = urlsplit(value)
    if (
        parts.scheme != "https"
        or not parts.hostname
        or not re.fullmatch(r"[a-zA-Z0-9.-]+", parts.netloc)
        or parts.path not in ("", "/")
        or parts.query
        or parts.fragment
    ):
        raise DeployError("A configured deployment origin is invalid.")
    return f"https://{parts.netloc}"


def hook_url(value, sha):
    parts = urlsplit(value)
    query = parse_qs(parts.query, keep_blank_values=True)
    if (
        parts.scheme != "https"
        or parts.netloc != "api.render.com"
        or not re.fullmatch(r"/deploy/srv-[a-zA-Z0-9]+", parts.path)
        or parts.fragment
        or set(query) != {"key"}
        or len(query["key"]) != 1
        or not query["key"][0]
    ):
        raise DeployError("Render deploy hook configuration is invalid.")
    return urlunsplit(parts._replace(query=urlencode({"key": query["key"][0], "ref": sha})))


def wait_for(check, description, timeout):
    deadline = time.monotonic() + timeout
    while True:
        result = check()
        if result is not None:
            return result
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise DeployError(f"Timed out waiting for {description}.")
        time.sleep(min(POLL_INTERVAL, remaining))


def started_at(value):
    match = RFC3339.fullmatch(value) if isinstance(value, str) else None
    if not match:
        return None
    base, fraction, offset = match.groups()
    # Go supplies nanoseconds. Normalize to Python's microsecond resolution.
    micros = (fraction or "").ljust(6, "0")[:6]
    try:
        return datetime.fromisoformat(f"{base}.{micros}{offset.replace('Z', '+00:00')}")
    except ValueError:
        return None


def render_health(api_origin, sha=None, triggered_at=None):
    status, health = request("GET", f"{api_origin}/healthz")
    if status != 200 or not isinstance(health, dict) or health.get("status") != "ok":
        return None
    if sha is not None:
        started = started_at(health.get("startedAt"))
        if health.get("sha") != sha or started is None or started < triggered_at:
            return None
    return health


def web_health(web_origin, sha, deployment_id):
    status, health = request("GET", f"{web_origin}/api/healthz")
    if (
        status == 200 and isinstance(health, dict) and health.get("status") == "ok"
        and health.get("sha") == sha and health.get("deploymentId") == deployment_id
    ):
        return health
    return None


class GitHub:
    def __init__(self):
        self.repo = require_env("GITHUB_REPOSITORY")
        self.repo_id = require_env("GITHUB_REPOSITORY_ID")
        self.token = require_env("GH_TOKEN")

    def call(self, path, *, method="GET", body=None):
        status, response = request(
            method, f"https://api.github.com/repos/{self.repo}{path}", token=self.token, body=body
        )
        if status not in (200, 201) or response is None:
            raise DeployError(f"GitHub repository request failed (HTTP {status}).")
        return response

    def current_main(self, sha):
        branch = self.call("/git/ref/heads/main")
        return branch["object"]["sha"] == sha

    def current_pr(self, number, branch, sha):
        pr = self.call(f"/pulls/{number}")
        return self.eligible_pr(pr, branch, sha)

    def eligible_pr(self, pr, branch, sha):
        return (
            pr["state"] == "open" and pr["base"]["ref"] == "main"
            and str(pr["base"]["repo"]["id"]) == self.repo_id
            and str((pr["head"]["repo"] or {}).get("id")) == self.repo_id
            and pr["head"]["ref"] == branch and pr["head"]["sha"] == sha
        )

    def resolve_pr(self, branch, sha):
        owner = self.repo.split("/")[0]
        query = urlencode({"state": "open", "base": "main", "head": f"{owner}:{branch}"})
        matches = [pr["number"] for pr in self.call(f"/pulls?{query}") if self.eligible_pr(pr, branch, sha)]
        if len(matches) == 1:
            return matches[0]
        return None

    def preview_comment(self, number):
        for page in range(1, 21):
            comments = self.call(f"/issues/{number}/comments?per_page=100&page={page}")
            for comment in comments:
                if (
                    (comment.get("user") or {}).get("login") == "github-actions[bot]"
                    and comment["body"].startswith(PREVIEW_MARKER)
                ):
                    return comment
            if len(comments) < 100:
                return None
        raise DeployError("Could not locate the preview comment within the comment limit.")

    def save_preview_comment(self, number, comment, body):
        if comment:
            self.call(f"/issues/comments/{int(comment['id'])}", method="PATCH", body={"body": body})
        else:
            self.call(f"/issues/{number}/comments", method="POST", body={"body": body})


class Vercel:
    def __init__(self, repo_id):
        self.repo_id = repo_id
        self.token = require_env("VERCEL_TOKEN")
        self.team = require_env("VERCEL_TEAM_ID")
        self.project = require_env("VERCEL_PROJECT_ID")
        self.name = require_env("VERCEL_PROJECT_NAME")

    def call(self, method, path, *, body=None, **query):
        parameters = urlencode({"teamId": self.team, **query})
        return request(
            method, f"https://api.vercel.com{path}?{parameters}", token=self.token, body=body
        )

    def create(self, branch, sha, target):
        body = {
            "name": self.name,
            "project": self.project,
            "gitSource": {"type": "github", "repoId": int(self.repo_id), "ref": branch, "sha": sha},
        }
        query = {}
        if target == "production":
            body["target"] = target
            # A same-SHA release can pick up rotated or newly configured values.
            query["forceNew"] = "1"
        status, deployment = self.call("POST", "/v13/deployments", body=body, **query)
        if status not in (200, 201) or not isinstance(deployment, dict):
            raise DeployError(f"Vercel deployment creation failed (HTTP {status}).")
        deployment_id = deployment.get("id", "")
        if not DEPLOYMENT_ID.fullmatch(deployment_id):
            raise DeployError("Vercel did not return a valid deployment ID.")
        if deployment.get("target") != target:
            raise DeployError("Vercel created a deployment for an unexpected target.")
        return deployment_id

    def ready_production_exists(self):
        status, data = self.call(
            "GET", "/v7/deployments", projectId=self.project, target="production", state="READY", limit=1
        )
        if status != 200 or not isinstance(data, dict):
            raise DeployError(f"Vercel production preflight failed (HTTP {status}).")
        return any(
            candidate.get("projectId") == self.project and candidate.get("target") == "production"
            and candidate.get("readyState") == "READY"
            and not candidate.get("deleted") and not candidate.get("softDeletedByRetention")
            for candidate in data["deployments"]
        )

    def deployment(self, deployment_id, branch, sha):
        status, deployment = self.call(
            "GET", f"/v13/deployments/{quote(deployment_id, safe='')}", withGitRepoInfo="true"
        )
        if status in (0, 404, 429) or 500 <= status < 600:
            return None
        if status != 200 or not isinstance(deployment, dict):
            raise DeployError(f"Vercel deployment lookup failed (HTTP {status}).")
        if not deployment.get("gitSource") and deployment.get("readyState") in {"READY", "CANCELED"}:
            # The deployment list also supplies Git source metadata for the exact ID.
            status, data = self.call(
                "GET", "/v7/deployments", projectId=self.project, branch=branch, sha=sha, limit=30
            )
            if status in (0, 429) or 500 <= status < 600:
                return None
            if status != 200 or not isinstance(data, dict):
                raise DeployError(f"Vercel Git revision lookup failed (HTTP {status}).")
            for candidate in data["deployments"]:
                if candidate.get("uid") == deployment_id:
                    deployment["gitSource"] = candidate.get("gitSource")
                    break
        return deployment

    def matches(self, deployment, deployment_id, branch, sha, target):
        source = deployment.get("gitSource") or {}
        return (
            deployment.get("id") == deployment_id and deployment.get("projectId") == self.project
            and deployment.get("target") == target and source.get("type") == "github"
            and str(source.get("repoId")) == self.repo_id
            and source.get("ref") == branch and source.get("sha") == sha
        )

    def wait(self, deployment_id, branch, sha, target):
        def check():
            deployment = self.deployment(deployment_id, branch, sha)
            if deployment is None:
                return None
            state = deployment.get("readyState")
            if state == "READY" or (state == "CANCELED" and target is None and ignored_build(deployment)):
                if not self.matches(deployment, deployment_id, branch, sha, target):
                    raise DeployError("Vercel deployment does not match the requested project, target, or Git revision.")
                return deployment
            if state in {"ERROR", "CANCELED", "BLOCKED"}:
                raise DeployError("Vercel deployment failed or was canceled. Inspect the Vercel dashboard.")
            return None

        return wait_for(check, "Vercel deployment readiness", 900)


def ignored_build(deployment):
    return deployment.get("buildSkipped") is True or deployment.get("errorMessage") in IGNORED_MESSAGES


def preview_url(deployment):
    hostname = deployment.get("url")
    if isinstance(hostname, str) and PREVIEW_URL.fullmatch(hostname):
        return f"https://{hostname}"
    raise DeployError("Vercel did not return a valid preview URL.")


def write_outputs(**values):
    with open(require_env("GITHUB_OUTPUT"), "a", encoding="utf-8") as output:
        for name, value in values.items():
            print(f"{name}={value}", file=output)


def eligible_workflow_run(payload, command, repo_id):
    run = payload.get("workflow_run") or {}
    expected_event = "push" if command == "production" else "pull_request"
    branch = run.get("head_branch")
    sha = run.get("head_sha")
    if (
        payload.get("action") != "completed" or run.get("name") != "CI"
        or run.get("conclusion") != "success" or run.get("event") != expected_event
        or str((payload.get("repository") or {}).get("id")) != repo_id
        or str((run.get("head_repository") or {}).get("id")) != repo_id
        or not isinstance(sha, str) or not SHA.fullmatch(sha)
        or not isinstance(branch, str) or not branch
        or (command == "production" and branch != "main")
        or (command == "preview" and branch == "main")
    ):
        return None
    return run


def triggering_pr(run):
    prs = run.get("pull_requests") or []
    if len(prs) == 1:
        return int(prs[0]["number"])
    return None


def deploy_production(sha):
    github = GitHub()
    if not github.current_main(sha):
        print("Skipping a CI revision that is no longer the main branch tip.")
        return
    api_origin = origin(require_env("RENDER_API_ORIGIN"))
    web_origin = origin(require_env("PRODUCTION_WEB_ORIGIN"))
    url = hook_url(require_env("RENDER_DEPLOY_HOOK_URL"), sha)
    vercel = Vercel(github.repo_id)
    triggered_at = datetime.now(timezone.utc)
    status, _ = request("POST", url)
    if status not in (200, 202):
        raise DeployError(f"Render rejected the deploy hook (HTTP {status}).")
    wait_for(lambda: render_health(api_origin, sha, triggered_at), "the fresh Render revision", 900)
    print("Render health verified for the requested revision.")

    deployment_id = vercel.create("main", sha, "production")
    vercel.wait(deployment_id, "main", sha, "production")
    # READY can precede Vercel assigning the public production alias.
    wait_for(lambda: web_health(web_origin, sha, deployment_id), "the Vercel production alias", 240)
    print("The public production URL serves the requested Vercel deployment.")
    write_outputs(deployed="true", deployment_id=deployment_id, triggered_at=triggered_at.isoformat())


def deploy_preview(sha, branch, number):
    github = GitHub()
    if number is None:
        number = github.resolve_pr(branch, sha)
    if number is None or not github.current_pr(number, branch, sha):
        print("Skipping a closed, foreign, or superseded pull request revision.")
        return
    vercel = Vercel(github.repo_id)
    if not vercel.ready_production_exists():
        raise DeployError("Complete the first Vercel production deployment before enabling previews.")
    deployment_id = vercel.create(branch, sha, None)
    deployment = vercel.wait(deployment_id, branch, sha, None)
    previous = github.preview_comment(number)
    if deployment["readyState"] == "READY":
        body = f"Vercel preview for `{sha}` is ready. [Open preview]({preview_url(deployment)})."
        record = f"<!-- deployed: {deployment_id} {sha} -->"
    else:
        body = f"Vercel skipped the preview build for `{sha}`."
        record = ""
        prior = PREVIEW_RECORD.search(previous["body"]) if previous else None
        if prior:
            prior_id, prior_sha = prior.groups()
            existing = vercel.deployment(prior_id, branch, prior_sha)
            if (
                existing and vercel.matches(existing, prior_id, branch, prior_sha, None)
                and existing.get("readyState") == "READY"
            ):
                body += f" [Open the previous preview]({preview_url(existing)}) for `{prior_sha}`."
                record = prior[0]

    if not github.current_pr(number, branch, sha):
        print("Skipping the preview comment because the pull request changed during the build.")
        return
    github.save_preview_comment(number, previous, f"{PREVIEW_MARKER}\n{body}\n{record}".rstrip())


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("command", choices=("production", "verify-production", "preview", "warmup"))
    args = cli.parse_args()
    try:
        if args.command == "warmup":
            api_origin = origin(require_env("RENDER_API_ORIGIN"))
            wait_for(lambda: render_health(api_origin), "Render health", 85)
            print("Render health verified.")
            return 0

        if args.command in ("production", "preview"):
            with open(require_env("GITHUB_EVENT_PATH"), encoding="utf-8") as event_file:
                payload = json.load(event_file)
            run = eligible_workflow_run(payload, args.command, require_env("GITHUB_REPOSITORY_ID"))
            if run is None:
                print("Skipping an ineligible CI workflow run.")
                return 0
            if args.command == "production":
                deploy_production(run["head_sha"])
            else:
                deploy_preview(run["head_sha"], run["head_branch"], triggering_pr(run))
        else:
            sha = require_env("DEPLOY_SHA")
            deployment_id = require_env("VERCEL_DEPLOYMENT_ID")
            trigger = started_at(require_env("RENDER_TRIGGERED_AT"))
            if not SHA.fullmatch(sha) or not DEPLOYMENT_ID.fullmatch(deployment_id) or trigger is None:
                raise DeployError("Production verification requires a valid SHA, deployment ID, and trigger time.")
            if not (
                render_health(origin(require_env("RENDER_API_ORIGIN")), sha, trigger)
                and web_health(origin(require_env("PRODUCTION_WEB_ORIGIN")), sha, deployment_id)
            ):
                raise DeployError("The production revision changed or became unavailable during smoke tests.")
    except DeployError as error:
        print(str(error), file=sys.stderr)
        return 1
    except (KeyError, TypeError, ValueError, OSError):
        print("Deployment stopped due to invalid configuration or an unexpected response.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
