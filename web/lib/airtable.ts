/**
 * Airtable API 클라이언트 (Next.js Edge Functions용)
 * API 키는 절대 클라이언트에 노출하지 않음
 */

/**
 * Airtable 수식(formula)에 삽입할 문자열을 이스케이프합니다.
 * 작은따옴표를 이스케이프하여 수식 인젝션을 방지합니다.
 */
export function escapeAirtableString(value: string): string {
  return value.replace(/'/g, "\\'");
}

const AIRTABLE_API_KEY = process.env.AIRTABLE_API_KEY!;
const AIRTABLE_BASE_ID = process.env.AIRTABLE_BASE_ID!;
const BASE_URL = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}`;

interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
  createdTime?: string;
}

interface AirtableResponse {
  records: AirtableRecord[];
  offset?: string;
}

interface FetchOptions {
  filter?: string;
  pageSize?: number;
  offset?: string;
  sort?: string;
  sortDir?: "asc" | "desc";
  fields?: string[];
}

function buildHeaders() {
  return {
    Authorization: `Bearer ${AIRTABLE_API_KEY}`,
    "Content-Type": "application/json",
  };
}

export async function fetchAirtable(
  table: string,
  options: FetchOptions = {}
): Promise<AirtableResponse> {
  const url = new URL(`${BASE_URL}/${encodeURIComponent(table)}`);

  if (options.filter) url.searchParams.set("filterByFormula", options.filter);
  if (options.pageSize) url.searchParams.set("pageSize", String(options.pageSize));
  if (options.offset) url.searchParams.set("offset", options.offset);
  if (options.sort) {
    url.searchParams.set("sort[0][field]", options.sort);
    url.searchParams.set("sort[0][direction]", options.sortDir || "asc");
  }
  if (options.fields) {
    options.fields.forEach((f, i) => url.searchParams.set(`fields[${i}]`, f));
  }

  const res = await fetch(url.toString(), { headers: buildHeaders(), cache: "no-store" });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Airtable fetch error: ${err}`);
  }
  return res.json();
}

export async function fetchRecords(
  table: string,
  filter: string
): Promise<AirtableRecord[]> {
  const data = await fetchAirtable(table, { filter });
  return data.records;
}

export async function updateAirtable(
  table: string,
  recordId: string,
  fields: Record<string, unknown>
): Promise<AirtableRecord> {
  const url = `${BASE_URL}/${encodeURIComponent(table)}/${recordId}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: buildHeaders(),
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Airtable update error: ${await res.text()}`);
  return res.json();
}

export async function createAirtable(
  table: string,
  fields: Record<string, unknown>
): Promise<AirtableRecord> {
  const url = `${BASE_URL}/${encodeURIComponent(table)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: buildHeaders(),
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`Airtable create error: ${await res.text()}`);
  return res.json();
}

export async function deleteAirtable(
  table: string,
  recordId: string
): Promise<{ deleted: boolean; id: string }> {
  const url = `${BASE_URL}/${encodeURIComponent(table)}/${recordId}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: buildHeaders(),
  });
  if (!res.ok) throw new Error(`Airtable delete error: ${await res.text()}`);
  return res.json();
}
