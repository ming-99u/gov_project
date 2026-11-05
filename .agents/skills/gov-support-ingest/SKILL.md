---
name: gov-support-ingest
description: Use when collecting, previewing, refreshing, or inserting Korean government support-program data from 복지로, 보조금24, 온통청년, 기업마당, or K-Startup for this project.
---

# 정부 지원사업 수집

Use the project's deterministic collector to turn five official feeds into the `programs` schema. Keep collection separate from blog generation, embeddings, publishing, and notifications.

## Workflow

1. Work from the repository root and read [references/sources-and-schema.md](references/sources-and-schema.md) when changing a source mapping or database field.
2. Confirm `pipeline/sql/migrations/005_program_sources.sql` has been applied before the first save. If database access is available, inspect the columns; otherwise tell the user exactly which migration remains.
3. Ensure `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and all three API keys are available: `GOV_API_KEY`, `YOUTH_POLICY_API_KEY`, and `BIZINFO_API_KEY`. Never print secret values.
4. Preview first:

   ```bash
   cd pipeline
   .venv/bin/python -m scripts.source_ingest --pages 1 --output /tmp/gov-programs-preview.json
   ```

5. Review the preview for missing names, invalid official URLs, implausible regions or dates, and duplicate `source + source_id` pairs. Report counts per source and any source failures.
6. Save only when the user has asked to insert or update data:

   ```bash
   cd pipeline
   .venv/bin/python -m scripts.source_ingest --pages 1 --save
   ```

The command defaults to all five sources and a dry run. Select sources with repeated flags such as `--source bokjiro --source youth`. Increase `--pages` only when historical coverage is requested.

## Data rules

- Keep new and refreshed rows as `draft`.
- Use official source pages and APIs. Do not replace missing official content with guesses.
- Treat `source + source_id` as identity. The collector upserts, so reruns refresh records without multiplying them.
- Preserve the current public fields. Store additional provider metadata in the columns added by migration 005.
- A failed source must not block previews from the other sources, but the command must exit unsuccessfully and name every failure.
- Never invoke `02_generate.py`, `03_publish.py`, `04_notify.py`, or `05_embed.py` as part of collection unless the user separately asks for that action.

## Verification

Run:

```bash
cd pipeline
.venv/bin/pytest tests/test_source_ingest.py -q
.venv/bin/ruff check scripts/source_ingest.py tests/test_source_ingest.py
```

After a save, query only the inserted metadata needed to verify source counts and identity uniqueness. Do not dump row contents containing personal or secret data.
