"""最小 GLB 写入器（glTF 2.0，二进制），只依赖 numpy。

节点格式：
  {"name": str, "translation": [x,y,z]?, "extras": {...}?, "children": [node...]?,
   "primitives": [{"positions": f32[N,3], "normals": f32[N,3]?, "indices": u32[M]? , "material": int}]?}
材质格式：
  {"name": str, "color": [r,g,b,a], "metallic": float, "roughness": float, "extras": {...}?}
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np


class _Bin:
    def __init__(self) -> None:
        self.chunks: list[bytes] = []
        self.size = 0
        self.views: list[dict] = []
        self.accessors: list[dict] = []

    def add(self, array: np.ndarray, target: int, ctype: int, kind: str, minmax: bool = False) -> int:
        data = np.ascontiguousarray(array).tobytes()
        pad = (-self.size) % 4
        if pad:
            self.chunks.append(b"\0" * pad)
            self.size += pad
        self.views.append({"buffer": 0, "byteOffset": self.size, "byteLength": len(data), "target": target})
        self.chunks.append(data)
        self.size += len(data)
        acc = {"bufferView": len(self.views) - 1, "componentType": ctype, "count": int(array.shape[0]), "type": kind}
        if minmax:
            acc["min"] = [float(v) for v in array.min(0)]
            acc["max"] = [float(v) for v in array.max(0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1


def write_glb(path: Path, roots: list[dict], materials: list[dict]) -> dict:
    b = _Bin()
    meshes, nodes = [], []

    def visit(node: dict) -> int:
        out: dict = {"name": node["name"]}
        if node.get("translation") is not None:
            out["translation"] = [float(v) for v in node["translation"]]
        if node.get("extras"):
            out["extras"] = node["extras"]
        prims = []
        for p in node.get("primitives", []):
            pos = np.asarray(p["positions"], dtype=np.float32)
            attrs = {"POSITION": b.add(pos, 34962, 5126, "VEC3", True)}
            if p.get("normals") is not None:
                attrs["NORMAL"] = b.add(np.asarray(p["normals"], dtype=np.float32), 34962, 5126, "VEC3")
            prim = {"attributes": attrs, "material": int(p["material"])}
            if p.get("indices") is not None:
                idx = np.asarray(p["indices"], dtype=np.uint32).reshape(-1)
                prim["indices"] = b.add(idx, 34963, 5125, "SCALAR")
            prims.append(prim)
        index = len(nodes)
        nodes.append(out)
        if prims:
            meshes.append({"name": node["name"], "primitives": prims})
            out["mesh"] = len(meshes) - 1
        kids = [visit(c) for c in node.get("children", [])]
        if kids:
            out["children"] = kids
        return index

    root_ids = [visit(r) for r in roots]
    mats = []
    for m in materials:
        mat = {"name": m["name"], "pbrMetallicRoughness": {"baseColorFactor": [float(v) for v in m["color"]],
                                                          "metallicFactor": float(m.get("metallic", 0)),
                                                          "roughnessFactor": float(m.get("roughness", 0.6))},
               "doubleSided": bool(m.get("doubleSided", True))}
        if m["color"][3] < 1:
            mat["alphaMode"] = "BLEND"
        if m.get("extras"):
            mat["extras"] = m["extras"]
        mats.append(mat)
    binary = b"".join(b.chunks)
    binary += b"\0" * ((-len(binary)) % 4)
    gltf = {"asset": {"version": "2.0", "generator": "ha-lixiang-car-card"}, "scene": 0,
            "scenes": [{"nodes": root_ids}], "nodes": nodes, "meshes": meshes, "materials": mats,
            "accessors": b.accessors, "bufferViews": b.views, "buffers": [{"byteLength": len(binary)}]}
    js = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    js += b" " * ((-len(js)) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(binary), 0x004E4942)); f.write(binary)
    return gltf


def read_glb_json(path: Path) -> dict:
    data = Path(path).read_bytes()
    length, kind = struct.unpack_from("<II", data, 12)
    assert kind == 0x4E4F534A
    return json.loads(data[20:20 + length])
