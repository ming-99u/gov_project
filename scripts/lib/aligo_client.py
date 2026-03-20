"""
알리고 SMS 발송 클라이언트
"""
import requests
import os


def send_sms(to: str, message: str) -> dict:
    """알리고 API를 통해 SMS 발송"""
    res = requests.post(
        "https://apis.aligo.in/send/",
        data={
            "key": os.environ["ALIGO_API_KEY"],
            "user_id": os.environ["ALIGO_USER_ID"],
            "sender": os.environ["ALIGO_SENDER"],
            "receiver": to,
            "msg": message[:90],
            "msg_type": "SMS",
        },
    )
    result = res.json()
    if str(result.get("result_code")) != "1":
        raise Exception(f"SMS 발송 실패: {result}")
    return result
