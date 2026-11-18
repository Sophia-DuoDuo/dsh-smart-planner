## Summary

Adds `dsh-smart-planner`, a task planner bundle for DeepSeek Harness.

- Five views: tasks, daily plan, capacity board, project board, review log.
- Buffer days, deadline capacity, evening/weekly/monthly review.
- Creates or reuses a pinned fixed chat named `智能任务规划助手`; sends one welcome request on first creation (one model call).
- A pale-blue fish before every conversation title opens today’s tasks (checkable) and opens the fixed chat on double-click.
- Local data at `~/.dsh/smart-planner/data.json`; no third-party telemetry.

## Marketplace requirements

- `package.json` declares `dsh.bundle.patch` (`cordis.patch.yml`), not only `dsh.client`.
- Real working code; no placeholders.
- Public repository with the `dsh-plugin` topic; repository older than 1 day.
- npm package: `dsh-smart-planner` (or GitHub install).
- Catalog icon is a GitHub-hosted raster PNG.

## Verification

- `pnpm pack` file list includes runtime, patch, locales, icon, README, LICENSE.
- Host/client syntax checks pass.
- Tested on DSH `0.2.2-rc.3`.
