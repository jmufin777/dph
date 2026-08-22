#!/usr/bin/env python3
"""Mac Vision OCR HTTP server. Must run on the host Mac, not inside Linux Docker."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OCR_BIN = ROOT / "ocr"
OCR_SRC = ROOT / "ocr.swift"
PORT = int(os.environ.get("VISION_PORT", "3031"))


def ensure_binary() -> Path:
    if OCR_BIN.exists() and OCR_BIN.stat().st_mtime >= OCR_SRC.stat().st_mtime:
        return OCR_BIN
    print("Kompiluji Mac Vision OCR…", file=sys.stderr)
    subprocess.check_call(
        ["swiftc", "-O", "-o", str(OCR_BIN), str(OCR_SRC)],
        cwd=ROOT,
    )
    return OCR_BIN


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def do_GET(self) -> None:
        if self.path in ("/", "/health"):
            self._json(200, {"ok": True, "engine": "mac-vision"})
            return
        self._json(404, {"error": "not found"})

    def do_POST(self) -> None:
        route = self.path.rstrip("/")
        if route not in ("/ocr", "/convert"):
            self._json(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length)
        if not body:
            self._json(400, {"error": "empty body"})
            return
        filename = (self.headers.get("X-Filename") or "").lower()
        ctype = (self.headers.get("Content-Type") or "").lower()
        suffix = ".jpg"
        if "png" in ctype:
            suffix = ".png"
        elif "heic" in ctype or "heif" in ctype or filename.endswith((".heic", ".heif")):
            suffix = ".heic"
        elif "pdf" in ctype:
            self._json(400, {"error": "send raster image, not pdf"})
            return
        if body[4:8] == b"ftyp" and body[8:12] in {
            b"heic",
            b"heix",
            b"mif1",
            b"msf1",
            b"hevc",
            b"heim",
        }:
            suffix = ".heic"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(body)
            path = tmp.name
        try:
            if route == "/convert":
                jpeg_path = path + ".jpg"
                subprocess.check_output(
                    [
                        "sips",
                        "-s",
                        "format",
                        "jpeg",
                        "-s",
                        "formatOptions",
                        "88",
                        path,
                        "--out",
                        jpeg_path,
                    ],
                    stderr=subprocess.STDOUT,
                )
                data = Path(jpeg_path).read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(data)
                os.unlink(jpeg_path)
                return
            out = subprocess.check_output([str(ensure_binary()), path], stderr=subprocess.STDOUT)
            payload = json.loads(out.decode("utf-8"))
            self._json(200, payload)
        except subprocess.CalledProcessError as exc:
            self._json(500, {"error": exc.output.decode("utf-8", errors="replace")[:800]})
        except Exception as exc:  # noqa: BLE001
            self._json(500, {"error": str(exc)})
        finally:
            try:
                os.unlink(path)
            except OSError:
                pass

    def _json(self, status: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()


def main() -> None:
    ensure_binary()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Mac Vision OCR na http://127.0.0.1:{PORT}/ocr", file=sys.stderr)
    server.serve_forever()


if __name__ == "__main__":
    main()
