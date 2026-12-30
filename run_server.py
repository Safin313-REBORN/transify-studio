#!/usr/bin/env python3
"""
Transify Assistive Studio (2-Feature Edition) — Server Launcher.
Runs the FastAPI backend + Hand Gesture & Braille Studio frontend together.
"""

import os
import sys
import argparse
import uvicorn

sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))


def main():
    parser = argparse.ArgumentParser(description="Transify Assistive Studio Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)), help="Port (default: 8000)")
    parser.add_argument("--reload", action="store_true", help="Enable auto-reload")
    args = parser.parse_args()

    url = f"http://{args.host}:{args.port}"
    print("=" * 64)
    print("  TRANSIFY ASSISTIVE STUDIO (Hand Gesture + Braille Edition)")
    print("=" * 64)
    print(f"  App URL:      {url}/")
    print(f"  Hand Gesture: {url}/#sign")
    print(f"  Braille:      {url}/#braille")
    print(f"  API Docs:     {url}/docs")
    print("=" * 64)

    uvicorn.run("src.api.server:app", host=args.host, port=args.port, reload=args.reload, log_level="info")


if __name__ == "__main__":
    main()
