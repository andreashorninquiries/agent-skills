"""Conformance checker for ONDE UT files, driven by the ONDE YAML SSOT."""

from .validate import Report, validate_file

__all__ = ["Report", "validate_file"]
