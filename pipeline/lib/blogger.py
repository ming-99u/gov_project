# lib/blogger.py
import os
import requests


def get_access_token() -> str:
    """Refresh Token으로 Access Token 갱신"""
    res = requests.post(
        "https://oauth2.googleapis.com/token",
        data={
            "grant_type": "refresh_token",
            "refresh_token": os.environ["GOOGLE_REFRESH_TOKEN"],
            "client_id": os.environ["GOOGLE_CLIENT_ID"],
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"],
        },
    )
    res.raise_for_status()
    return res.json()["access_token"]


def publish_post(
    access_token: str,
    title: str,
    html: str,
    labels: list[str] = None,
) -> str:
    """Blogger에 포스트 발행, 발행 URL 반환"""
    blog_id = os.environ["BLOGGER_BLOG_ID"]
    res = requests.post(
        f"https://www.googleapis.com/blogger/v3/blogs/{blog_id}/posts/",
        headers={"Authorization": f"Bearer {access_token}"},
        json={
            "kind": "blogger#post",
            "title": title,
            "content": html,
            "labels": labels or [],
        },
    )
    res.raise_for_status()
    return res.json().get("url", "")
