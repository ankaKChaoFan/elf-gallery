"""Remove only enclosed triangles from the lantern GLB. Run with Blender's Python.

Work after export so neither normals nor triangulation of retained faces change.
The source has untransformed, indexed triangle primitives with packed accessors.
"""

import json, struct
from collections import Counter
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree


def islands(xyz):
    # Weld corners across UV, material and sharp-normal splits only for containment checks.
    points, ids = np.unique(xyz.reshape(-1, 3), axis=0, return_inverse=True)
    faces = ids.reshape(-1, 3)
    parent = np.arange(len(points))
    a = faces.ravel()
    b = faces[:, [1, 2, 0]].ravel()
    while True:
        i, j = parent[a], parent[b]
        if np.array_equal(i, j):
            break
        np.minimum.at(parent, np.maximum(i, j), np.minimum(i, j))
        while not np.array_equal(parent, parent[parent]):
            parent = parent[parent]
    label = parent[faces[:, 0]]
    order = np.argsort(label)
    for part in np.split(order, np.flatnonzero(np.diff(label[order])) + 1):
        yield part, faces[part]


def hidden(xyz):
    # A connected triangle disjoint from a closed surface is either wholly
    # inside or wholly outside. Reject contact, open surfaces and ambiguous hits.
    groups = []
    for indices, faces in islands(xyz):
        coords = xyz[indices].reshape(-1, 3)
        groups.append((indices, faces, coords.min(0), coords.max(0)))
    lo = np.stack([g[2] for g in groups])
    hi = np.stack([g[3] for g in groups])
    mins = xyz.min(1)
    maxs = xyz.max(1)
    drop = np.zeros(len(xyz), bool)
    local = {}

    def tree(i):
        if i not in local:
            coords = xyz[groups[i][0]].reshape(-1, 3)
            local[i] = BVHTree.FromPolygons(
                coords.tolist(),
                np.arange(len(coords)).reshape(-1, 3).tolist(),
                all_triangles=True,
                epsilon=1e-6,
            )
        return local[i]

    def inside(point, volume):
        for direction in [(1, 0.219, 0.347), (-0.57, 1, -0.163), (-0.323, -0.796, 0.916)]:
            _, normal, _, dist = volume.ray_cast(point, direction)
            if normal is None or dist < 1e-5 or normal.dot(direction) < 0.001:
                return False
        return True

    for i, (_, faces, lower, upper) in enumerate(groups):
        edges = Counter((int(s), int(t)) for a, b, c in faces for s, t in ((a, b), (b, c), (c, a)))
        if not all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items()):
            continue
        for j in np.flatnonzero(((lo < upper) & (hi > lower)).all(1)):
            if i == j:
                continue
            ids = groups[j][0]
            possible = (~drop[ids]) & ((mins[ids] > lower) & (maxs[ids] < upper)).all(1)
            if not possible.any():
                continue
            for _, other in tree(i).overlap(tree(j)):
                possible[other] = False
            for face in ids[possible]:
                if inside(xyz[face].mean(0), tree(i)):
                    drop[face] = True
    print("Solids and sheets:", len(groups), "enclosed triangles:", int(drop.sum()))
    return drop


def compact(source, dest):
    with source.open("rb") as f:
        magic, version, size, n, kind = struct.unpack("<4sIII4s", f.read(20))
        assert (magic, version, size, kind) == (b"glTF", 2, source.stat().st_size, b"JSON")
        doc = json.loads(f.read(n))
        n, kind = struct.unpack("<I4s", f.read(8))
        assert kind == b"BIN\0"
        data = f.read(n)
    views = doc["bufferViews"]
    chunks = [
        data[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]] for v in views
    ]
    access = doc["accessors"]
    assert all(set(node) <= {"name", "mesh"} for node in doc["nodes"])
    assert len(set(a["bufferView"] for a in access)) == len(access)

    def values(index):
        a = access[index]
        view = a["bufferView"]
        assert "byteStride" not in views[view] and not a.get("byteOffset")
        dtype = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[a["componentType"]]
        return np.frombuffer(chunks[view], dtype).reshape(a["count"], -1)

    def replace(index, arr):
        a = access[index]
        a["count"] = len(arr)
        chunks[a["bufferView"]] = arr.tobytes()
        if "min" in a:
            a.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())

    parts = [p for m in doc["meshes"] for p in m["primitives"]]
    xyz = []
    for part in parts:
        assert part.get("mode", 4) == 4
        ids = values(part["indices"]).reshape(-1, 3)
        xyz.append(values(part["attributes"]["POSITION"])[ids])
    drop = hidden(np.concatenate(xyz))
    start = 0
    for part, faces in zip(parts, xyz):
        idx = part["indices"]
        keep = ~drop[start : start + len(faces)]
        old = values(idx).reshape(-1, 3)[keep]
        used, remap = np.unique(old, return_inverse=True)
        replace(idx, remap.reshape(-1, 1).astype(old.dtype))
        print(doc["materials"][part["material"]]["name"], len(faces), "->", len(old))
        for key, index in list(part["attributes"].items()):
            arr = values(index)[used]
            # A uniform white colour needs no per-vertex buffer.
            if key == "COLOR_0" and (arr == 65535).all():
                del part["attributes"][key]
                continue
            replace(index, arr)
        start += len(faces)
    refs = [p["attributes"] for p in parts]
    used = set(i for attrs in refs for i in attrs.values()) | {p["indices"] for p in parts}
    index = {v: k for k, v in enumerate(sorted(used))}
    doc["accessors"] = [access[i] for i in index]
    for p in parts:
        p["indices"] = index[p["indices"]]
        p["attributes"] = {key: index[i] for key, i in p["attributes"].items()}
    refs = doc["accessors"] + doc["images"]
    used = sorted({a["bufferView"] for a in refs})
    index = {v: k for k, v in enumerate(used)}
    for a in refs:
        a["bufferView"] = index[a["bufferView"]]
    binary = bytearray()
    doc["bufferViews"] = []
    for i in used:
        doc["bufferViews"].append(dict(views[i], byteOffset=len(binary), byteLength=len(chunks[i])))
        binary.extend(chunks[i])
        binary.extend(bytes(-len(binary) % 4))
    doc["buffers"][0]["byteLength"] = len(binary)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    out = struct.pack("<4sIII4s", magic, 2, 28 + len(header) + len(binary), len(header), b"JSON")
    dest.write_bytes(out + header + struct.pack("<I4s", len(binary), b"BIN\0") + binary)
    print("bytes", source.stat().st_size, "->", dest.stat().st_size)


def export_lantern(dest):
    """Export a disposable in-memory copy of the master, without saving edits."""
    import bpy
    from tempfile import TemporaryDirectory

    scene = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    nodes = bpy.data.materials["Tidal granite"].node_tree
    base = next(n for n in nodes.nodes if n.type == "TEX_IMAGE" and n.image.name == "granite.png")
    nodes.links.new(base.outputs[0], nodes.nodes["Principled BSDF"].inputs["Base Color"])
    for mat in list(bpy.data.materials):
        subset = [ob for ob in scene.objects if ob.type == "MESH" and ob.data.materials[0] == mat]
        if not subset:
            continue
        for ob in subset:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = subset[0]
        if len(subset) > 1:
            bpy.ops.object.join()
        bpy.context.view_layer.objects.active.name = mat.name
        bpy.ops.object.select_all(action="DESELECT")
    with TemporaryDirectory() as folder:
        source = Path(folder) / "lantern.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(source),
            export_format="GLB",
            export_vertex_color="ACTIVE",
            export_attributes=True,
            export_animations=False,
        )
        compact(source, dest)
