"""Probe a CI-only Nginx instance; its fake API upstream deliberately returns 502."""

import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import urlopen


def main():
    base = sys.argv[1].rstrip("/")
    for path in ["/", "/api/health", "/api/auth/login"]:
        for attempt in range(10):
            try:
                try:
                    response = urlopen(base + path, timeout=3)
                except HTTPError as error:
                    response = error
                break
            except (URLError, ConnectionError, TimeoutError):
                if attempt == 9:
                    raise
                time.sleep(1)
        with response:
            expected = 200 if path == "/" else 502
            assert response.status == expected, (path, response.status)
            for name, value in {
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "same-origin",
                "X-Frame-Options": "SAMEORIGIN",
                "Cache-Control": "no-store",
            }.items():
                assert response.headers.get(name) == value, (path, name)
        print(f"Security response headers verified on {path}")


if __name__ == "__main__":
    main()
