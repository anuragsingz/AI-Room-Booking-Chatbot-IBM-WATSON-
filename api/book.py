import json
import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from http.server import BaseHTTPRequestHandler


def send_booking_email(phone: str, date: str, time: str) -> tuple[bool, str]:
    sender = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASSWORD", "").strip()
    receiver = os.environ.get("RECEIVER_EMAIL", "").strip() or sender

    if not sender or not password or not receiver:
        return (
            False,
            "Email webhook not configured (set SMTP_USER, SMTP_PASSWORD, RECEIVER_EMAIL on Vercel).",
        )

    msg = MIMEMultipart()
    msg["From"] = sender
    msg["To"] = receiver
    msg["Subject"] = "Booking request"
    body = (
        f"Hello team,\n"
        f"This is your AI Chatbot. We got a room booking request at {date} {time}. "
        f"Phone number is {phone}.\n\n"
        f"Thanks and Regards,\nyour AI Chatbot."
    )
    msg.attach(MIMEText(body, "plain"))

    with smtplib.SMTP("smtp.gmail.com", 587, timeout=10) as server:
        server.starttls()
        server.login(sender, password)
        server.send_message(msg)
    return True, "Email sent"


class handler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length) or b"{}")
            phone = str(data.get("phone", "")).strip()
            date = str(data.get("date", "")).strip()
            time = str(data.get("time", "")).strip()
            if not phone or not date or not time:
                self._send_json(400, {"error": "phone, date, and time are required"})
                return

            sent, message = send_booking_email(phone=phone, date=date, time=time)
            self._send_json(200, {"sent": sent, "message": message})
        except Exception as exc:
            self._send_json(500, {"sent": False, "error": str(exc)})
