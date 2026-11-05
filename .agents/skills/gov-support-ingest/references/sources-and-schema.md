# Sources and schema

## Official feeds

| Source key | Provider | Default endpoint | Authentication |
|---|---|---|---|
| `bokjiro` | 복지로 | `https://www.bokjiro.go.kr/openapi/rest/welfareServices` | `GOV_API_KEY` as `authKey` |
| `gov24` | 보조금24 | `https://api.odcloud.kr/api/gov24/v3/serviceList` | `GOV_API_KEY` as `serviceKey` |
| `youth` | 온통청년 | `https://www.youthcenter.go.kr/opi/youthPlcyList.do` | Separately issued `YOUTH_POLICY_API_KEY` |
| `bizinfo` | 기업마당 | `https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do` | Separately issued `BIZINFO_API_KEY` |
| `kstartup` | K-Startup | `https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation` | `GOV_API_KEY` as `serviceKey` |

Every endpoint can be overridden with `<SOURCE>_API_URL`. Use this only after confirming an official API change.

## `programs` mapping

Existing public fields remain the web application's compatibility layer:

`name`, `category`, `target`, `amount`, `apply_method`, `deadline`, `url`, `content_html`, `status`, `registered_at`, `collected_at`, `region`, `district`, `source`, `slug`.

Migration 005 adds:

| Column | Meaning |
|---|---|
| `source_id` | Stable identifier supplied by the source; generated from URL and name only when absent |
| `summary` | Plain-language official summary |
| `provider_name` | Government body responsible for the program |
| `managing_agency` | Organization operating or accepting applications |
| `contact` | Official inquiry channel |
| `benefit_type` | Source-provided support type |
| `eligibility_text` | Combined official target and selection criteria text |
| `application_start` / `application_end` | Machine-filterable application dates |
| `source_updated_at` | Source's last modification date |

The unique index on `(source, source_id)` is required for idempotent upserts. PostgreSQL allows existing legacy rows to retain null `source_id` values.

## Maintenance

When a provider changes its field names, add aliases to `ALIASES` in `pipeline/scripts/source_ingest.py` and add a representative normalization test first. When a provider changes only its host or path, prefer an environment URL override until the new endpoint is confirmed stable.
