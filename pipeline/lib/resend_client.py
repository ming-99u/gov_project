# lib/resend_client.py
import os
import requests


def send_email(to: str, subject: str, html: str) -> dict:
    """Resend API로 이메일 발송.

    환경변수:
      RESEND_API_KEY - Resend API 키
      RESEND_FROM    - 발신자 (예: "복지알리미 <noreply@example.com>")
    """
    res = requests.post(
        "https://api.resend.com/emails",
        headers={
            "Authorization": f"Bearer {os.environ['RESEND_API_KEY']}",
            "Content-Type": "application/json",
        },
        json={
            "from": os.environ["RESEND_FROM"],
            "to": [to],
            "subject": subject,
            "html": html,
        },
    )
    res.raise_for_status()
    return res.json()
