from rah import policy as p

ctx = p.connect()
gripper = ctx.devices["gripper"]
mount = ctx.devices["tracker"]["mount"]
high = ctx.layout["clearance_height_m"]
placed_height = 0

for goal in ctx.layout["goal"]:
    part = ctx.part(goal["a"])
    tx, ty, tz = ctx.target(goal["b"])
    travel = high + placed_height * 0.5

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
        state = jaw["state"]
        if state["holding"] == False:
            opening = part["grip_width_m"] - 0.003
            if opening < 0:
                opening = 0
            state = p.gripper(opening)
        if state["holding"] == False:
            opening = part["grip_width_m"] - 0.005
            if opening < 0:
                opening = 0
            state = p.gripper(opening)
        s.require("Holding", state["holding"])

    with p.step("Transfer") as s:
        p.move_to([x, travel, z], speed=0.1)
        p.move_to([tx, travel, tz], speed=0.2)
        p.move_to([tx, ty - 0.004, tz], speed=0.06)

    with p.step("Release") as s:
        p.gripper(gripper["open"])
        p.move_to([tx, high, tz])

    if part["height_m"] > placed_height:
        placed_height = part["height_m"]

p.finish()
