"""
Resend 이메일 발송 클라이언트
"""
import requests
import os


def send_email(to: str, subject: str, html: str) -> dict:
    """Resend API를 통해 이메일 발송"""
    res = requests.post(
        "https://api.resend.com/emails",
        headers={
            "Authorization": f"Bearer {os.environ['RESEND_API_KEY']}",
            "Content-Type": "application/json",
        },
        json={
            "from": "복지알리미 <noreply@bokji-alimi.com>",
            "to": [to],
            "subject": subject,
            "html": html,
        },
    )
    if not res.ok:
        raise Exception(f"이메일 발송 실패: {res.text}")
    return res.json()
