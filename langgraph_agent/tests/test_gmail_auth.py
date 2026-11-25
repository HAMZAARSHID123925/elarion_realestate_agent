"""
Sanity test for Gmail IMAP and SMTP authentication with an App Password.

Login only -- nothing is read beyond the INBOX message count and nothing is sent.
It talks to the real Gmail account, so it is opt-in:

    RUN_GMAIL_AUTH_TEST=1 pytest tests/test_gmail_auth.py -v

(Previously this was a module-level script that crashed pytest collection with
an AssertionError whenever GMAIL_APP_PASSWORD was not set.)
"""
import imaplib
import os
import smtplib

import pytest
from dotenv import load_dotenv

env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
load_dotenv(env_path)

GMAIL_USER = os.getenv("GMAIL_USER", "").strip()
GMAIL_APP_PASSWORD = os.getenv("GMAIL_APP_PASSWORD", "").replace(" ", "").strip()

pytestmark = [
    pytest.mark.skipif(os.getenv("RUN_GMAIL_AUTH_TEST") != "1",
                       reason="opt-in: set RUN_GMAIL_AUTH_TEST=1 to log in to the real Gmail account"),
    pytest.mark.skipif(not (GMAIL_USER and GMAIL_APP_PASSWORD),
                       reason="GMAIL_USER / GMAIL_APP_PASSWORD not set"),
]


def test_imap_login():
    imap = imaplib.IMAP4_SSL("imap.gmail.com", 993)
    try:
        imap.login(GMAIL_USER, GMAIL_APP_PASSWORD)
        status, _ = imap.select("INBOX", readonly=True)
        assert status == "OK"
    finally:
        try:
            imap.logout()
        except Exception:
            pass


def test_smtp_login():
    smtp = smtplib.SMTP("smtp.gmail.com", 587, timeout=15)
    try:
        smtp.ehlo()
        smtp.starttls()
        smtp.ehlo()
        code, _ = smtp.login(GMAIL_USER, GMAIL_APP_PASSWORD)
        assert code == 235  # authentication successful
    finally:
        try:
            smtp.quit()
        except Exception:
            pass
