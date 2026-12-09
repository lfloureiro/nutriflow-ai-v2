# Windows local deploy: Uvicorn launcher and child PID (2026-12-03)

## Observed configuration

- Local checkout: `D:\Python\nutriflow-ai-v2`.
- API: `127.0.0.1:8000`, `/api/health` responds with `status: ok`, `application: NutriFlow AI`, `environment: development`.
- Frontend: `127.0.0.1:5173`, Vite endpoint responds successfully.
- Windows `Get-NetTCPConnection -State Listen` may return no API rows, while `netstat -ano -p TCP` reports an API listener with owner PID 0. Neither result authorizes killing another process.
- Confirmed API startup on 2026-12-03: tracked venv launcher PID 356220, direct Python/Uvicorn child PID 351496. These are example PIDs, not persistent identifiers.
- Confirmed frontend Vite PID 354564 matched the tracked state and the actual socket owner.
- All health checks succeeded at repository commit `8cd9c5fa1b131d18395cfa82e445060304402796`.

## Corrective action

`deploy.ps1` now discovers a **direct child** of a tracked, trusted Uvicorn launcher before stopping the managed API. The child must:
1. Be named `python.exe` and be a child of the *current tracked* launcher.
2. Have the exact NutriFlow venv Python path and the `uvicorn app.main:app` entrypoint in its command line.
3. Match the expected loopback host and API port.
4. Have been created at or after the launch time (allowing a 2-second timestamp tolerance).
5. Be unique, and not conflict with any nonzero IPv4 socket owner Windows reports.

Before termination, the child's live creation time is checked again. The verified child is stopped first, then the original launcher (if still running and still identified by its recorded start time). The port must subsequently become reliably free before launching a replacement. If identity cannot be established, the deploy aborts instead of stopping an arbitrary process.

This is a Windows process-management fix only; no application schema, recipe, family, or meal-plan data is changed by the code fix.

## Safe validation on the Windows workstation

First update the local checkout **before running the deploy command**: a running PowerShell script cannot use new functions it downloads halfway through execution.

```powershell
cd D:\Python\nutriflow-ai-v2
git status --short
git pull --ff-only origin codex/ux-drawer-next-batch-20261119
.\deploy.ps1 -VerifyApiCandidateOnly
.\deploy.ps1 -Diagnose
```

If these read-only checks pass, run `.\deploy.cmd`. The real deploy performs its usual dependency/migration/update checks and may restart services; it is **not** a read-only test. Do not use `Stop-Process` against PID 0, generic Python/Node processes, or all processes bound to the port.

After deployment:
```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-WebRequest http://127.0.0.1:5173/@vite/client -UseBasicParsing
.\deploy.ps1 -Diagnose
```

## Remaining verification

- Execute the actual process-tree restart on Windows PowerShell 5.1 and inspect the result.
- Verify repeated deployments remain idempotent and preserve family data.
- The pure `-VerifyApiCandidateOnly` smoke path does not by itself prove the live Windows child-termination path.
- Keep PR #76 as draft until CI and user acceptance are complete.

## Weekly planning HTTP 500 while managed API logs are frozen

At 2026-12-03 14:17:58 local time the managed `api.err.log` stopped after Alembic startup lines, yet `/api/health` continued to respond. That is **not** proof the logged Python process serves HTTP: another Uvicorn process or a disconnected log stream is possible. The 2026-12-03 deploy of this revision reported `files changed: 0` and did not restart either service; the launcher/child shutdown fix has **not** yet been exercised in a live restart.

Read-only triage on PowerShell 5.1:

```powershell
cd D:\Python\nutriflow-ai-v2
git pull --ff-only origin codex/ux-drawer-next-batch-20261119
.\tools\diagnose-local-api.ps1
```

This checks both health paths, records local launcher/child relationships, gathers port observations, and queries PostgreSQL client wait metadata and advisory lock states without logging SQL queries or family contents. Do **not** forcibly stop processes or run `deploy.cmd -ForceRestart` until the active listener is identified and the log discrepancy explained.

To obtain the actual HTTP 500 cause, use Chrome DevTools -> Network -> Fetch/XHR -> reproduce the weekly generation -> select the `weekly-planning/proposals` POST -> **Response**. A development server with `APP_DEBUG=true` may include an exception traceback directly in that body. Share only the exception type and relevant stack frames after removing any private family/nutrition data and secrets. If the response is only `Internal Server Error`, the backend must be instrumented after determining which Python process is actually serving requests.

## Deployment revision drift fix (2026-12-03)

Confirmed: operator manually pulled PR head `d758c06` but `.nutriflow-local/deployment.json` still said `8cd9c5f`; the next `deploy.cmd` previously compared only checkout HEAD before/after its own `git pull`, found zero changes and skipped both services. This could leave an older API and frontend alive while reporting success. As of commit `7c9af25` the comparison base is the last tracked deployed revision, not just HEAD before pull. Only an ancestor of the new HEAD can be used as base; a diverged state triggers a safe error. Final successful health verification now saves the current revision even if no services restart.

This explains why the previous deployment did not exercise the verified Python child shutdown path, but it does **not** by itself diagnose the weekly planning HTTP 500. Check the browser Network response traceback before assuming a schema, catalogue, or planner failure. A subsequent deployment will detect the intervening `deploy.ps1` changes and may restart both services; keep a copy of the last error response first.

## Live deploy failure after verified child shutdown (2026-12-03)

Windows PowerShell 5.1 run at SHA `38eca668`: `StopManaged` identified trusted launcher PID 356220 and verified child PID 351496, printed `Stopping verified Uvicorn child PID 351496 of managed launcher PID 356220`, then threw `You cannot call a method on a null-valued expression`. Direct API health stopped responding, while frontend stayed online. The deployment state remained on `8cd9c5f`. The process-child shutdown thus worked, but the deploy aborted before starting a replacement.

Likely race: the launcher exits on child shutdown while the script accesses its `StartTime`. Commits `4d1eaed` and `acb5d7c` use a fresh CIM process query during shutdown and treat a vanished/null process start time as absent state. The live fix remains **unverified** until the user reruns a normal `deploy.cmd`; no automatic code claims a successful restart.

Recovery: `git pull --ff-only origin codex/ux-drawer-next-batch-20261119`, `.\\deploy.ps1 -VerifyApiCandidateOnly`, then `.\\deploy.cmd` (which can apply local additive migrations; no `-ForceRestart` needed). Confirm `/api/health`, frontend, log timestamps, and `deployment.json`. If a further exception occurs, capture its line and `ScriptStackTrace` without killing unrelated processes. Weekly proposal HTTP 500 is a separate unresolved issue.

## Weekly planner 500: incompatible ranking-key layouts

Actual traceback captured through Chrome DevTools Network -> `weekly-planning/proposals` -> Response on 2026-12-03:

```text
apps/api/app/services/shared_weekly_search.py:271
    next_beam.sort(key=_ranking_key)
TypeError: '<' not supported between instances of 'tuple' and 'int'
```

Root cause: `_ranking_key` previously switched between a long categorized-recipe key and a shorter uncategorized-recipe key *per plan*. In the same beam, some plans contain classified categories or proteins and others do not, so comparison can reach a selection-key tuple on one side and an integer on the other. The candidate hint key had a comparable mixed-schema problem. This is separate from the Windows deploy/process issue and does not indicate invalid family records or a PostgreSQL problem.

The weekly search now determines **one key format per full eligible search space**, then uses it for candidate hints, intermediate beam ranking, and final ranking. The exact-search path also uses that fixed format. Mandatory Plan-Fit and nutritional rules remain in `_evaluate_choices`, unchanged.

Regression tests: `apps/api/tests/test_shared_weekly_search.py` now tests categorized vs uncategorized candidates in exact and bounded searches, with zero scores to make the prior mixed-key comparison reproducible and multiple beam stages. Tests must be executed in the user's environment or CI; adding them does not establish that they passed. Suggested focused check (before deployment): `.\\.venv\\Scripts\\python.exe -m pytest apps/api/tests/test_shared_weekly_search.py apps/api/tests/test_shared_weekly_multi_slot_planning.py -q`. Then run `.\\deploy.cmd` normally and confirm the same weekly proposal request succeeds. Never treat a healthy `/api/health` alone as sufficient proof of planner recovery.
