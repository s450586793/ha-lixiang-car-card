#!/usr/bin/env python3
"""把 extract.py 的无损网格转成按部件拆分、带铰链元数据的 lixiang-l8.glb。

用法：python3 build_glb.py <work_dir_with_raw.npz> <out.glb> [--report report.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from glb import write_glb  # noqa: E402

import fast_simplification  # noqa: E402

DOORS = ["door_fl", "door_fr", "door_rl", "door_rr"]
ROLE_COLORS = {  # 仅为 GLB 默认值，前端按材质名重设
    "paint": ([0.02, 0.022, 0.025, 1], 0.6, 0.35), "glass": ([0.08, 0.1, 0.11, 0.5], 0.0, 0.05),
    "trim_black": ([0.02, 0.02, 0.02, 1], 0.1, 0.4), "interior": ([0.12, 0.05, 0.03, 1], 0.0, 0.7),
    "interior_seat": ([0.55, 0.3, 0.16, 1], 0.0, 0.6), "tire": ([0.03, 0.03, 0.03, 1], 0.0, 0.9),
    "rim": ([0.55, 0.56, 0.58, 1], 0.9, 0.3), "rim_dark": ([0.12, 0.12, 0.13, 1], 0.6, 0.4),
    "brake": ([0.35, 0.35, 0.36, 1], 0.8, 0.5), "chrome": ([0.8, 0.8, 0.82, 1], 1.0, 0.15),
    "plate": ([0.12, 0.13, 0.14, 1], 0.2, 0.35), "light_red": ([0.7, 0.02, 0.02, 1], 0.0, 0.2),
    "trim_grey": ([0.4, 0.4, 0.42, 1], 0.4, 0.4),
}


def weld(p: np.ndarray, t: np.ndarray, eps: float = 2e-4):
    keys = np.round(p / eps).astype(np.int64)
    uniq, first, inv = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    return p[first], inv[t]


def split(p: np.ndarray, t: np.ndarray):
    """按连通块拆分（先焊接重合点），返回 [(positions, tris)]。"""
    wp, wt = weld(p, t)
    n = len(wp)
    if n == 0 or len(wt) == 0:
        return []
    rows = np.concatenate([wt[:, 0], wt[:, 1]])
    cols = np.concatenate([wt[:, 1], wt[:, 2]])
    g = coo_matrix((np.ones(len(rows), dtype=np.int8), (rows, cols)), shape=(n, n))
    count, labels = connected_components(g, directed=False)
    tri_lab = labels[wt[:, 0]]
    out = []
    order = np.argsort(tri_lab, kind="stable")
    bounds = np.searchsorted(tri_lab[order], np.arange(count + 1))
    for c in range(count):
        sel = wt[order[bounds[c]:bounds[c + 1]]]
        if len(sel) == 0:
            continue
        used, local = np.unique(sel, return_inverse=True)
        out.append((wp[used], local.reshape(-1, 3)))
    return out


def inside(bmin, bmax, box, tol=0.012):
    return (bmin[0] >= box[0] - tol and bmax[0] <= box[1] + tol and bmin[1] >= box[2] - tol and bmax[1] <= box[3] + tol
            and bmin[2] >= box[4] - tol and bmax[2] <= box[5] + tol)


def rear_of(bmin, bmax, rule) -> bool:
    """尾门：连通块中心须在尾门内表面连线之后（减去容差），排除后备箱侧壁的挂钩、灯等车身件。"""
    if not rule:
        return True
    (x0, y0), (x1, y1), tol = rule
    cx, cy = (bmin[0] + bmax[0]) / 2, (bmin[1] + bmax[1]) / 2
    x_line = x0 + (y0 - cy) * (x1 - x0) / (y0 - y1)
    return cx >= x_line + tol


def smooth_normals(p: np.ndarray, t: np.ndarray, crease_deg: float = 42):
    """按折角拆分法线：与顶点平均法线夹角小于阈值的角用平滑法线，否则用面法线。"""
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    fn = np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1, keepdims=True)
    fnu = fn / np.maximum(area, 1e-20)
    vn = np.zeros_like(p)
    for k in range(3):
        np.add.at(vn, t[:, k], fn)
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-20)
    cos = np.cos(np.radians(crease_deg))
    corners = t.reshape(-1)
    face_of = np.repeat(np.arange(len(t)), 3)
    ok = np.einsum("ij,ij->i", vn[corners], fnu[face_of]) >= cos
    # smooth corners share the original vertex; sharp corners get a unique copy
    new_index = np.where(ok, corners, -1)
    sharp = np.nonzero(~ok)[0]
    pos = [p, p[corners[sharp]]]
    nor = [vn, fnu[face_of[sharp]]]
    new_index[sharp] = len(p) + np.arange(len(sharp))
    P = np.concatenate(pos).astype(np.float32)
    N = np.concatenate(nor).astype(np.float32)
    T = new_index.reshape(-1, 3)
    used, remap = np.unique(T, return_inverse=True)
    return P[used], N[used], remap.reshape(-1, 3).astype(np.uint32)


def simplify(p: np.ndarray, t: np.ndarray, keep: float):
    if keep >= 0.999 or len(t) < 200:
        return p, t
    try:
        q, f = fast_simplification.simplify(p.astype(np.float32), t.astype(np.int32), target_reduction=1 - keep, agg=5)
        if len(f) == 0:
            return p, t
        return q, f
    except Exception:  # noqa: BLE001
        return p, t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("work")
    ap.add_argument("out")
    ap.add_argument("--report")
    ap.add_argument("--only-assign", action="store_true", help="输出每个原始对象/连通块的归属，不做降面")
    args = ap.parse_args()
    cfg = json.loads((HERE / "parts.json").read_text())
    work = Path(args.work)
    meta = json.loads((work / "raw-meta.json").read_text())
    raw = np.load(work / "raw.npz")
    roles = {int(k): v for k, v in cfg["materials"].items()}
    parts_cfg = cfg["parts"]
    # buckets[(part, role)] -> list of (p, t)
    buckets: dict[tuple[str, str], list] = defaultdict(list)
    seen_glass: dict[str, set] = defaultdict(set)
    assign_log = defaultdict(lambda: defaultdict(int))
    dropped = 0
    for o in meta["objects"]:
        role = roles.get(o["mat"], "trim_black")
        p, t = raw[f"p{o['i']}"], raw[f"t{o['i']}"]
        pieces = split(p, t)
        for q, f in pieces:
            bmin, bmax = q.min(0), q.max(0)
            if np.max(bmax - bmin) < cfg["dropSmallerThan"] and role in ("interior", "trim_black", "interior_seat"):
                dropped += 1
                continue
            part = "body"
            for name, pc in parts_cfg.items():
                if inside(bmin, bmax, pc["box"]) and rear_of(bmin, bmax, pc.get("rearOf")):
                    part = name
                    break
            if part in DOORS and role == "glass":
                key = tuple(np.round(np.concatenate([bmin, bmax]), 3))
                if key in seen_glass[part]:
                    continue  # 源文件里车窗玻璃重复了一份
                seen_glass[part].add(key)
                part = "window_" + part[-2:]
            assign_log[part][o["i"]] += len(f)
            buckets[(part, role)].append((q, f))

    if args.only_assign:
        json.dump({k: dict(v) for k, v in assign_log.items()}, open(args.out, "w"))
        print({k: sum(v.values()) for k, v in assign_log.items()}, "dropped", dropped)
        return

    # 每个部件的几何包围盒，用于铰链/滑动参数
    def bbox(part):
        arr = [q for (pp, _r), lst in buckets.items() if pp == part for q, _ in lst]
        allp = np.concatenate(arr)
        return allp.min(0), allp.max(0)

    role_names = list(ROLE_COLORS.keys())
    materials = [{"name": r, "color": ROLE_COLORS[r][0], "metallic": ROLE_COLORS[r][1], "roughness": ROLE_COLORS[r][2]} for r in role_names]
    budget = cfg["budget"]
    hinge_cfg = cfg["hinge"]
    origins: dict[str, np.ndarray] = {}
    extras: dict[str, dict] = {}
    for d in DOORS:
        pc = parts_cfg[d]
        panel = raw[f"p{pc['panel']}"]
        side = pc["side"]
        # 铰链：门外板前缘、靠外侧，竖直轴；正角度 = 向外打开
        xmin = panel[:, 0].min()
        front = panel[panel[:, 0] < xmin + 0.05]
        z_out = front[:, 2].max() if side > 0 else front[:, 2].min()
        origins[d] = np.array([xmin + 0.015, 0.0, z_out - side * 0.03])
        extras[d] = {"hinge": {"axis": [0, -float(side), 0], "maxAngleDeg": hinge_cfg["door_maxAngleDeg"]}}
    tx, ty = hinge_cfg["tailgate_origin"]
    origins["tailgate"] = np.array([tx, ty, 0.0])
    extras["tailgate"] = {"hinge": {"axis": [0, 0, 1], "maxAngleDeg": hinge_cfg["tailgate_maxAngleDeg"]}}
    for d in DOORS:
        w = "window_" + d[-2:]
        wmin, wmax = bbox(w)
        belt = cfg["beltY"][d]
        extras[w] = {"slide": {"dir": [0, -1, 0], "travel": round(float(wmax[1] - belt) + 0.01, 3), "clipY": belt}}

    def build_node(part, origin, parent_origin=None):
        prims, tri_total = [], 0
        for (pp, role), lst in sorted(buckets.items()):
            if pp != part:
                continue
            q = np.concatenate([x[0] for x in lst])
            offs = np.cumsum([0] + [len(x[0]) for x in lst[:-1]])
            f = np.concatenate([x[1] + o for x, o in zip(lst, offs)])
            q, f = simplify(q, f, budget.get(role, 0.5))
            P, N, T = smooth_normals(np.asarray(q, dtype=np.float64), np.asarray(f, dtype=np.int64))
            P = P - origin.astype(np.float32)
            prims.append({"positions": P, "normals": N, "indices": T, "material": role_names.index(role)})
            tri_total += len(T)
        node = {"name": part, "primitives": prims, "extras": extras.get(part)}
        rel = origin - (parent_origin if parent_origin is not None else 0)
        if np.any(np.abs(rel) > 0):
            node["translation"] = rel.tolist()
        return node, tri_total

    report = {}
    body, report["body"] = build_node("body", np.zeros(3))
    children = []
    for d in DOORS:
        dn, report[d] = build_node(d, origins[d])
        wn, report["window_" + d[-2:]] = build_node("window_" + d[-2:], origins[d], origins[d])
        dn["children"] = [wn]
        children.append(dn)
    tn, report["tailgate"] = build_node("tailgate", origins["tailgate"])
    children.append(tn)
    root = {"name": "lixiang_l8", "children": [body, *children]}
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    write_glb(out, [root], materials)
    report = {"triangles": report, "total": sum(report.values()), "bytes": out.stat().st_size, "dropped_small": dropped,
              "origins": {k: v.round(4).tolist() for k, v in origins.items()}, "extras": extras}
    if args.report:
        Path(args.report).write_text(json.dumps(report, indent=1))
    print(json.dumps({k: report[k] for k in ("triangles", "total", "bytes")}))


if __name__ == "__main__":
    main()
