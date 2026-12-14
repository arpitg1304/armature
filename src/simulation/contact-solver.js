// Optional kinematic workcell solver. Cannon supplies collision detection,
// Jacobians, compliance and integration. Solve in impulse units (N s).
export function installContactSolver(world) {
  const narrow = world.narrowphase;
  const generate = narrow.createFrictionEquationsFromContact;
  const pairs = new WeakMap();
  narrow.createFrictionEquationsFromContact = function (contact, out) {
    pairs.delete(contact);
    const result = generate.call(this, contact, out);
    if (result) {
      const a = contact.si.material || contact.bi.material;
      const b = contact.sj.material || contact.bj.material;
      const mu =
        a?.friction >= 0 && b?.friction >= 0
          ? a.friction * b.friction
          : this.currentContactMaterial.friction;
      pairs.set(contact, { u: out.at(-2), v: out.at(-1), mu });
    }
    return result;
  };
  const solver = world.solver;
  const original = solver.solve;
  solver.solve = function (dt, simulation) {
    if (!this.equations.length) return 0;
    // Leave articulated and user constraints to the original solver.
    const active = new Set(this.equations);
    const contacts = [];
    let count = 0;
    for (const normal of simulation.contacts) {
      if (!active.has(normal)) continue;
      const pair = pairs.get(normal);
      contacts.push({ normal, pair });
      count += pair ? 3 : 1;
    }
    if (count !== active.size) return original.call(this, dt, simulation);
    for (const body of simulation.bodies) {
      body.updateSolveMassProperties();
      body.vlambda.setZero();
      body.wlambda.setZero();
    }
    for (const eq of active) {
      eq.multiplier = 0;
      eq.rhs = eq.computeB(dt);
      eq.inverseC = 1 / eq.computeC();
    }
    for (const { normal } of contacts) {
      const closing = -normal.computeGW();
      if (closing > 0.2) {
        // Correct overlap without adding rebound velocity. Use current
        // centres so several points on the same face do not move it twice.
        const { bi, bj, ri, rj, ni } = normal;
        const gap =
          ni.dot(bj.position) + ni.dot(rj) - ni.dot(bi.position) - ni.dot(ri);
        const inverseMass = bi.invMass + bj.invMass;
        if (
          gap < 0 &&
          inverseMass > 0 &&
          (bi.type === bi.constructor.STATIC ||
            bj.type === bj.constructor.STATIC)
        ) {
          bi.position.addScaledVector(
            (gap * bi.invMass) / inverseMass,
            ni,
            bi.position,
          );
          bj.position.addScaledVector(
            (-gap * bj.invMass) / inverseMass,
            ni,
            bj.position,
          );
          bi.aabbNeedsUpdate = bj.aabbNeedsUpdate = true;
        }
        normal.rhs =
          (1 + normal.restitution) * closing - dt * normal.computeGiMf();
      }
    }
    function candidate(eq) {
      return (
        eq.multiplier +
        (eq.rhs - eq.computeGWlambda() - eq.eps * eq.multiplier) * eq.inverseC
      );
    }
    function apply(eq, value) {
      const delta = value - eq.multiplier;
      eq.addToWlambda(delta);
      eq.multiplier = value;
      return Math.abs(delta);
    }
    let iterations = 0;
    while (iterations < this.iterations) {
      iterations++;
      let change = 0;
      for (const { normal, pair } of contacts) {
        change += apply(
          normal,
          Math.max(0, Math.min(normal.maxForce * dt, candidate(normal))),
        );
        if (!pair) continue;
        const { u, v, mu } = pair;
        const x = candidate(u),
          y = candidate(v);
        const limit = mu * normal.multiplier;
        const magnitude = Math.sqrt(x * x + y * y);
        const scale = magnitude > limit ? limit / magnitude : 1;
        change += apply(u, x * scale) + apply(v, y * scale);
      }
      if (change < this.tolerance) break;
    }
    for (const body of simulation.bodies) {
      body.vlambda.vmul(body.linearFactor, body.vlambda);
      body.wlambda.vmul(body.angularFactor, body.wlambda);
      body.velocity.vadd(body.vlambda, body.velocity);
      body.angularVelocity.vadd(body.wlambda, body.angularVelocity);
    }
    for (const eq of active) eq.multiplier /= dt;
    return iterations;
  };
}
