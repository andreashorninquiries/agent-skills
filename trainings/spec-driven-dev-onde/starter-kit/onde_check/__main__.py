"""Command line entry point:  python -m onde_check file.onde"""

from __future__ import annotations

import argparse
import sys

from .validate import SpecNotFound, validate_file


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="onde_check", description="Check a .onde file against the ONDE specification."
    )
    parser.add_argument("path", help="the .onde file to check")
    parser.add_argument("--spec-dir", default=None, help="path to ONDE class_definitions/")
    args = parser.parse_args(argv)

    try:
        report = validate_file(args.path, spec_dir=args.spec_dir)
    except SpecNotFound as exc:
        print(str(exc), file=sys.stderr)
        return 2

    print(report.render())
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
