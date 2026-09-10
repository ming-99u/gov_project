"""05_embed.py — programs 테이블 전체 임베딩 동기화

sentence-transformers(paraphrase-multilingual-MiniLM-L12-v2)로 로컬 임베딩 생성 후
Supabase pgvector에 저장. 외부 API 비용 없음.

환경변수:
  SUPABASE_URL, SUPABASE_SERVICE_KEY
"""
import os
import sys

from dotenv import load_dotenv

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
load_dotenv()

from lib import db

BATCH_SIZE = 64  # sentence-transformers 배치 크기


def _build_text(row: dict) -> str:
    parts = []
    if row.get("name"):
        parts.append(f"사업명: {row['name']}")
    if row.get("category"):
        parts.append(f"카테고리: {row['category']}")
    region = " ".join(filter(None, [row.get("region", ""), row.get("district", "")]))
    if region:
        parts.append(f"지역: {region}")
    if row.get("target"):
        parts.append(f"지원대상: {row['target']}")
    if row.get("amount"):
        parts.append(f"지원금액: {row['amount']}")
    if row.get("apply_method"):
        parts.append(f"신청방법: {row['apply_method']}")
    return "\n".join(parts)


def main() -> None:
    print("[05_embed] embedding 없는 programs 레코드 조회 중...")
    rows = db.select(
        "programs",
        filters={"embedding": None},
        columns=["id", "name", "category", "region", "district",
                 "target", "amount", "apply_method"],
    )
    print(f"[05_embed] {len(rows)}건 로드 — 임베딩 모델 로딩...")

    if not rows:
        print("[05_embed] 레코드 없음, 종료")
        return

    # 모델 로딩 (첫 실행 시 ~420MB 다운로드)
    model = db._get_model()
    print("[05_embed] 모델 로드 완료, 임베딩 생성 중...")

    texts = [_build_text(r) for r in rows]
    ids   = [r["id"] for r in rows]

    # 배치 임베딩 생성
    all_embeddings = []
    for i in range(0, len(texts), BATCH_SIZE):
        batch = texts[i : i + BATCH_SIZE]
        vecs  = model.encode(batch, normalize_embeddings=True, show_progress_bar=False)
        all_embeddings.extend(vecs.tolist())
        print(f"  {min(i + BATCH_SIZE, len(texts))}/{len(texts)} 임베딩 완료")

    # Supabase upsert (embedding 컬럼만 업데이트)
    print(f"[05_embed] Supabase pgvector upsert 중... ({len(rows)}건)")
    sb = db._client()
    for i, (rid, emb) in enumerate(zip(ids, all_embeddings)):
        sb.table("programs").update({"embedding": emb}).eq("id", rid).execute()
        if (i + 1) % 50 == 0:
            print(f"  {i + 1}/{len(rows)} upsert 완료")

    print(f"[05_embed] 완료 — {len(rows)}개 벡터 저장")


if __name__ == "__main__":
    main()
