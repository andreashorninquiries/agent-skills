"""Shared fixtures: the source acquisition and the converted file."""

from __future__ import annotations

import os
import sys

import h5py
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from uvdata_stub import read  # noqa: E402

KIT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.environ.get("UVDATA", os.path.join(KIT_ROOT, "data", "weld_scan.uvdata"))
TARGET = os.environ.get("ONDE_OUT", os.path.join(KIT_ROOT, "out", "weld_scan.onde"))


@pytest.fixture(scope="session")
def uv():
    if not os.path.exists(SOURCE):
        pytest.fail(f"source acquisition not found: {SOURCE}\nrun: python make_fixture.py")
    return read(SOURCE)


@pytest.fixture(scope="session")
def onde():
    if not os.path.exists(TARGET):
        pytest.fail(
            f"converted file not found: {TARGET}\n"
            "run your converter first, or set ONDE_OUT to its output path"
        )
    with h5py.File(TARGET, "r") as handle:
        yield handle


def find(handle: h5py.File, class_name: str) -> list[h5py.Group]:
    """Every group whose ONDE:TYPE chain ends with `class_name`.

    Group names are free in ONDE --- semantics live in ONDE:TYPE --- so tests
    must look objects up by class, never by path.
    """
    found: list[h5py.Group] = []

    def visit(_name, obj):
        if isinstance(obj, h5py.Group):
            types = obj.attrs.get("ONDE:TYPE")
            if types is not None:
                chain = [t.decode() if isinstance(t, bytes) else str(t) for t in types]
                if chain and chain[-1] == class_name:
                    found.append(obj)

    handle.visititems(visit)
    return found


def one(handle: h5py.File, class_name: str) -> h5py.Group:
    groups = find(handle, class_name)
    assert len(groups) == 1, f"expected exactly one {class_name}, found {len(groups)}"
    return groups[0]


def deref(handle: h5py.File, ref):
    if hasattr(ref, "__len__") and not isinstance(ref, (bytes, str)):
        ref = ref[0]
    return handle[ref]
