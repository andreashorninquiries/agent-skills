"""Structural conformance checker for .onde files.

The checker reads the ONDE class definitions (the Single Source of Truth in
COFREND/ONDE-format `class_definitions/`) and verifies a produced HDF5 file
against them. It answers exactly one question: does this file obey the
published structure of the format?

It deliberately does NOT answer "are the values correct". Nothing in an HDF5
file records that a length is in metres rather than millimetres, so a file can
be perfectly conformant and completely wrong. That is what the acceptance
tests in tests/ are for, and it is the point the training is built around.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Any

import h5py
import yaml

SPEC_DIR_ENV = "ONDE_SPEC_DIR"
_DEFAULT_SPEC_DIRS = (
    ".onde-spec/class_definitions",
    "ONDE-format/class_definitions",
    "../ONDE-format/class_definitions",
)


class SpecNotFound(RuntimeError):
    """The ONDE class definitions could not be located on disk."""


def find_spec_dir(explicit: str | None = None) -> str:
    """Locate the ONDE class_definitions directory."""
    candidates = []
    if explicit:
        candidates.append(explicit)
    if os.environ.get(SPEC_DIR_ENV):
        candidates.append(os.environ[SPEC_DIR_ENV])
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(here)
    candidates += [os.path.join(root, p) for p in _DEFAULT_SPEC_DIRS]
    candidates += list(_DEFAULT_SPEC_DIRS)

    for candidate in candidates:
        if os.path.isdir(candidate):
            return candidate
    raise SpecNotFound(
        "ONDE class definitions not found. Run ./get_onde_spec.sh, or set "
        f"{SPEC_DIR_ENV} to a checkout of COFREND/ONDE-format/class_definitions."
    )


def load_spec(spec_dir: str) -> dict[str, dict[str, Any]]:
    """Load every class definition and resolve inherited fields."""
    raw: dict[str, dict[str, Any]] = {}
    for name in sorted(os.listdir(spec_dir)):
        if not name.endswith(".yaml"):
            continue
        with open(os.path.join(spec_dir, name), encoding="utf-8") as handle:
            doc = yaml.safe_load(handle) or {}
        if "onde_class" in doc:
            raw[doc["onde_class"]] = doc

    resolved: dict[str, dict[str, Any]] = {}

    def resolve(class_name: str) -> dict[str, Any]:
        if class_name in resolved:
            return resolved[class_name]
        doc = raw.get(class_name)
        if doc is None:
            resolved[class_name] = {"fields": {}, "chain": [class_name], "unknown": True}
            return resolved[class_name]
        fields: dict[str, Any] = {}
        chain: list[str] = []
        for parent in doc.get("inherits") or []:
            parent_info = resolve(parent)
            fields.update(parent_info["fields"])
            for item in parent_info["chain"]:
                if item not in chain:
                    chain.append(item)
        fields.update(doc.get("fields") or {})
        chain.append(class_name)
        resolved[class_name] = {"fields": fields, "chain": chain, "doc": doc}
        return resolved[class_name]

    for class_name in raw:
        resolve(class_name)
    return resolved


@dataclass
class Report:
    """Result of a conformance run."""

    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    groups_checked: int = 0

    @property
    def ok(self) -> bool:
        return not self.errors

    def render(self) -> str:
        lines = []
        for message in self.errors:
            lines.append(f"ERROR   {message}")
        for message in self.warnings:
            lines.append(f"WARN    {message}")
        verdict = "PASS" if self.ok else "FAIL"
        lines.append(
            f"{verdict}: {self.groups_checked} ONDE groups checked, "
            f"{len(self.errors)} error(s), {len(self.warnings)} warning(s)"
        )
        return "\n".join(lines)


def _as_str_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, (bytes, str)):
        value = [value]
    out = []
    for item in value:
        out.append(item.decode("utf-8") if isinstance(item, bytes) else str(item))
    return out


def _parse_allowed(raw: Any) -> list[str]:
    """Allowed values appear as `"A","B"` or `"A"|"B"` in the YAML."""
    if raw is None:
        return []
    if isinstance(raw, list):
        items = [str(v) for v in raw]
    else:
        items = re.split(r"[|,]", str(raw))
    return [v.strip().strip("[]").strip().strip('"') for v in items if v.strip(" []")]


def _storage_kinds(raw: Any) -> set[str]:
    text = str(raw or "").lower()
    kinds = set()
    if "attribute" in text or re.search(r"\ba\b", text):
        kinds.add("attribute")
    if "dataset" in text or re.search(r"\bd\b", text):
        kinds.add("dataset")
    return kinds or {"attribute", "dataset"}


class _Validator:
    def __init__(self, spec: dict[str, dict[str, Any]], report: Report):
        self.spec = spec
        self.report = report

    def check_group(self, group: h5py.Group) -> None:
        types = _as_str_list(group.attrs.get("ONDE:TYPE"))
        if not types:
            return
        self.report.groups_checked += 1
        path = group.name
        leaf = types[-1]

        info = self.spec.get(leaf)
        if info is None or info.get("unknown"):
            self.report.errors.append(f"{path}: unknown ONDE class {leaf!r}")
            return

        if types != info["chain"]:
            self.report.errors.append(
                f"{path}: ONDE:TYPE is {types}, expected the full inheritance "
                f"chain {info['chain']} (base class first)"
            )

        for field_name, definition in info["fields"].items():
            self._check_field(group, path, field_name, definition)

        self._check_unexpected(group, path, info)

    def _check_field(
        self, group: h5py.Group, path: str, field_name: str, definition: dict[str, Any]
    ) -> None:
        full_name = definition.get("full_name") or field_name
        required = bool(definition.get("required"))
        kinds = _storage_kinds(definition.get("storage"))

        in_attrs = full_name in group.attrs
        in_datasets = full_name in group and isinstance(group[full_name], h5py.Dataset)

        if not in_attrs and not in_datasets:
            if required:
                where = " or ".join(sorted(kinds))
                self.report.errors.append(
                    f"{path}: missing mandatory field {full_name!r} (expected as {where})"
                )
            return

        if in_attrs and "attribute" not in kinds:
            self.report.errors.append(
                f"{path}: {full_name!r} is an attribute but the spec requires a dataset"
            )
        if in_datasets and "dataset" not in kinds:
            self.report.errors.append(
                f"{path}: {full_name!r} is a dataset but the spec requires an attribute"
            )

        allowed = _parse_allowed(definition.get("allowed_values"))
        if allowed and in_attrs:
            for value in _as_str_list(group.attrs[full_name]):
                if value not in allowed:
                    self.report.errors.append(
                        f"{path}: {full_name}={value!r} is not one of {allowed}"
                    )

        for bound, comparator, label in (
            ("min_value", lambda v, b: v < b, "below minimum"),
            ("max_value", lambda v, b: v > b, "above maximum"),
        ):
            limit = definition.get(bound)
            if limit is None or not in_attrs:
                continue
            value = group.attrs[full_name]
            try:
                scalar = float(value if not hasattr(value, "__len__") else value[0])
            except (TypeError, ValueError):
                continue
            if comparator(scalar, float(limit)):
                self.report.errors.append(
                    f"{path}: {full_name}={scalar} is {label} {limit}"
                )

    def _check_unexpected(
        self, group: h5py.Group, path: str, info: dict[str, Any]
    ) -> None:
        known = {d.get("full_name") for d in info["fields"].values()}
        tags = _as_str_list(group.attrs.get("ONDE:TYPE_TAGS"))
        for tag in tags:
            tag_info = self.spec.get(tag)
            if tag_info is None or tag_info.get("unknown"):
                self.report.errors.append(
                    f"{path}: ONDE:TYPE_TAGS names unknown accessory class {tag!r}"
                )
                continue
            for definition in tag_info["fields"].values():
                known.add(definition.get("full_name"))
                if definition.get("required") and not (
                    definition["full_name"] in group.attrs
                    or definition["full_name"] in group
                ):
                    self.report.errors.append(
                        f"{path}: accessory class {tag} requires "
                        f"{definition['full_name']!r}"
                    )

        for name in group.attrs:
            if name in ("ONDE:TYPE", "ONDE:TYPE_TAGS"):
                continue
            if name.startswith("ONDE") and name not in known:
                self.report.warnings.append(
                    f"{path}: attribute {name!r} is not declared for {info['chain'][-1]} "
                    "(vendor extensions must not use the ONDE_ prefix)"
                )


def validate_file(path: str, spec_dir: str | None = None) -> Report:
    """Validate one .onde file against the ONDE class definitions."""
    spec = load_spec(find_spec_dir(spec_dir))
    report = Report()

    with h5py.File(path, "r") as handle:
        filetype = handle.attrs.get("ONDE:FILETYPE")
        version = handle.attrs.get("ONDE:VERSION")
        if filetype is None:
            report.errors.append("/: missing mandatory root attribute 'ONDE:FILETYPE'")
        elif _as_str_list(filetype)[0] != "ONDE_UT":
            report.errors.append(
                f"/: ONDE:FILETYPE is {_as_str_list(filetype)[0]!r}, expected 'ONDE_UT'"
            )
        if version is None:
            report.errors.append("/: missing mandatory root attribute 'ONDE:VERSION'")

        validator = _Validator(spec, report)
        handle.visititems(
            lambda _name, obj: validator.check_group(obj)
            if isinstance(obj, h5py.Group)
            else None
        )
        validator.check_group(handle)

        if not any("ONDE_DATASET" in _as_str_list(obj.attrs.get("ONDE:TYPE"))
                   for obj in _all_groups(handle)):
            report.errors.append("/: file contains no ONDE_DATASET group")

    return report


def _all_groups(handle: h5py.File) -> list[h5py.Group]:
    found: list[h5py.Group] = [handle]
    handle.visititems(
        lambda _n, obj: found.append(obj) if isinstance(obj, h5py.Group) else None
    )
    return found
