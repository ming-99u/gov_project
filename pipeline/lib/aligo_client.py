# lib/aligo_client.py
import os
import requests


def send_sms(to: str, message: str) -> dict:
    """알리고 API로 SMS 발송 (최대 90바이트)"""
    res = requests.post(
        "https://apis.aligo.in/send/",
        data={
            "key": os.environ["ALIGO_API_KEY"],
            "user_id": os.environ["ALIGO_USER_ID"],
            "sender": os.environ["ALIGO_SENDER"],
            "receiver": to,
            "msg": message[:90],
            "msg_type": "SMS",
            "title": "",
        },
    )
    res.raise_for_status()
    result = res.json()
    if result.get("result_code") != "1":
        raise RuntimeError(f"알리고 SMS 발송 실패: {result.get('message', '')}")
    return result
