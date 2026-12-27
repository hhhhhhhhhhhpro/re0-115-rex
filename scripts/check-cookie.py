#!/usr/bin/env python3
"""Validate locally copied browser Cookie headers without storing or transmitting them."""
import re
import warnings
from getpass import getpass, GetPassWarning


def check(label, fields):
    with warnings.catch_warnings():
        warnings.simplefilter("error", GetPassWarning)
        value = getpass(f"{label} Cookie header: ").strip()
    raw = re.sub(r"^Cookie\s*:\s*", "", value, flags=re.I)
    cookies = {}
    for segment in raw.split(";"):
        name, equals, data = segment.strip().partition("=")
        if equals and data:
            cookies[name] = data
    missing = [field for field in fields if field not in cookies]
    if missing:
        print(f"{label} 缺少字段：{', '.join(missing)}")
        return False
    print(f"{label} 必要字段齐全。是否仍有效，请在 Rex 内验证。")
    return True


if __name__ == "__main__":
    try:
        re0 = check("RE0", ("token",))
        pan = check("115", ("UID", "CID", "SEID"))
        raise SystemExit(0 if re0 and pan else 1)
    except (GetPassWarning, EOFError, KeyboardInterrupt):
        print("\n请在支持隐藏输入的本地终端运行。")
        raise SystemExit(2)
