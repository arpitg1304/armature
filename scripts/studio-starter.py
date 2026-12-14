from rah import policy as p

ctx = p.connect()
gripper = ctx.devices["gripper"]
mount = ctx.devices["tracker"]["mount"]
high = ctx.layout["clearance_height_m"]

for goal in ctx.layout["goal"]:
    part = ctx.part(goal["a"])
    tx, ty, tz = ctx.target(goal["b"])

    with p.step("Locate") as s:
        sample = p.read("tracker")
        obj = sample["objects"][part["tracker_id"]]
        x, y, z = p.mount_to_world(mount, obj["position"])

    with p.step("Approach") as s:
        p.gripper(gripper["open"])
        p.move_to([x, high, z], speed=0.25)
        p.move_to([x, y - 0.004, z])

    with p.step("Grasp") as s:
        jaw = p.close_until_contact(increment=0.002, extra=0.001)
        s.require("Holding", jaw["state"]["holding"])

    with p.step("Transfer") as s:
        p.move_to([x, high, z], speed=0.1)
        p.move_to([tx, high, tz], speed=0.2)
        p.move_to([tx, ty - 0.004, tz], speed=0.06)

    with p.step("Release") as s:
        p.gripper(gripper["open"])
        p.move_to([tx, high, tz])

p.finish()
