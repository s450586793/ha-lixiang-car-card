"""build_glb.py 产物校验：python3 -m pytest deploy/lixiang-car-card/model -q
需要先运行 build_glb.py 生成 GLB（路径由环境变量 LIXIANG_GLB 指定，默认 dist/lixiang-l8.glb）。"""
import os
from pathlib import Path

import pytest

from glb import read_glb_json

GLB = Path(os.environ.get("LIXIANG_GLB", Path(__file__).resolve().parents[1] / "dist" / "lixiang-l8.glb"))
DOORS = ["door_fl", "door_fr", "door_rl", "door_rr"]


@pytest.fixture(scope="module")
def gltf():
    if not GLB.exists():
        pytest.skip(f"missing {GLB}")
    return read_glb_json(GLB)


def node(g, name):
    return next(n for n in g["nodes"] if n["name"] == name)


def children(g, name):
    return [g["nodes"][i]["name"] for i in node(g, name).get("children", [])]


def triangles(g):
    total = 0
    for m in g["meshes"]:
        for p in m["primitives"]:
            total += g["accessors"][p["indices"]]["count"] // 3
    return total


def test_named_nodes_exist(gltf):
    names = {n["name"] for n in gltf["nodes"]}
    for n in ["body", *DOORS, "tailgate", "window_fl", "window_fr", "window_rl", "window_rr"]:
        assert n in names


def test_windows_are_children_of_doors(gltf):
    for d in DOORS:
        assert f"window_{d[-2:]}" in children(gltf, d)


def test_budget(gltf):
    assert triangles(gltf) <= 350_000
    assert GLB.stat().st_size <= 12 * 1024 * 1024


def test_hinges(gltf):
    for d in DOORS:
        h = node(gltf, d)["extras"]["hinge"]
        assert 50 < h["maxAngleDeg"] <= 90
        assert abs(sum(v * v for v in h["axis"]) - 1) < 1e-6
    assert node(gltf, "tailgate")["extras"]["hinge"]["maxAngleDeg"] >= 75


def test_window_slide(gltf):
    for d in DOORS:
        s = node(gltf, f"window_{d[-2:]}")["extras"]["slide"]
        assert 0.2 < s["travel"] < 0.7
        assert s["dir"] == [0, -1, 0]


def test_every_part_has_geometry(gltf):
    for n in ["body", *DOORS, "tailgate", "window_fl", "window_fr", "window_rl", "window_rr"]:
        assert "mesh" in node(gltf, n), n


def test_material_roles(gltf):
    names = {m["name"] for m in gltf["materials"]}
    assert {"paint", "glass", "tire", "rim", "trim_black"} <= names
