# get_google_token.py — 로컬에서 1회만 실행
# 사전 준비: pip install google-auth-oauthlib
# Google Cloud Console에서 client_secret.json 다운로드 후 이 파일과 같은 폴더에 저장

from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/blogger"]

flow = InstalledAppFlow.from_client_secrets_file(
    "client_secret.json",
    SCOPES,
)
creds = flow.run_local_server(port=0)

print()
print("=" * 60)
print("refresh_token:", creds.refresh_token)
print("=" * 60)
print()
print("위 refresh_token을 GitHub Secret GOOGLE_REFRESH_TOKEN에 등록하세요.")
