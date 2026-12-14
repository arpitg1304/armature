"""Restore dropped SO-101 visual triangles from the matching Menagerie STLs."""
import base64
import gzip
import json
import os
import struct
from pathlib import Path

asset = Path(__file__).resolve().parents[1] / "assets/so101.json.gz.b64"
source = Path(os.environ.get("MENAGERIE_HOME", "~/.cache/robot-harness/mujoco_menagerie")).expanduser()
robot = json.loads(gzip.decompress(base64.b64decode(asset.read_bytes())))
total = 0
for name, mesh in robot["meshes"].items():
    if len(mesh["f"]) != 18000 * 3:
        continue
    raw = (source / "robotstudio_so101" / name).read_bytes()
    faces = [tuple(round(x, 6) for x in t[3:12]) for t in struct.iter_unpack("<12fH", raw[84:])]
    if len(faces) != struct.unpack_from("<I", raw, 80)[0]:
        raise ValueError(f"Truncated STL for {name}")
    vertices, indices = mesh["v"], mesh["f"]
    existing = {tuple(x for i in indices[j:j+3] for x in vertices[3*i:3*i+3])
                for j in range(0, len(indices), 3)}
    if len(existing) != 18000 or existing.difference(faces):
        raise ValueError(f"Source revision does not match {name}")
    # Preserve original winding, metres and six-decimal precision.
    points = {}
    triangles = []
    for face in faces:
        for pos in (0, 3, 6):
            triangles.append(points.setdefault(face[pos:pos+3], len(points)))
    mesh.update(v=[x for point in points for x in point], f=triangles)
    total += len(faces) - len(existing)
if total:
    robot["notice"] = (
        "TheRobotStudio SO-101 new calibration URDF, Apache-2.0. Original joint axes, limits and visual origins. "
        "Dense visual meshes restored from matching MuJoCo Menagerie robotstudio_so101 STLs, indexed at "
        "micrometre precision. Contact proxies and control tuning are simulation approximations."
    )
    packed = gzip.compress(json.dumps(robot, separators=(",", ":")).encode(), compresslevel=9, mtime=0)
    asset.write_bytes(base64.b64encode(packed))
print(f"Restored {total} visual triangles.")
