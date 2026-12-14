import {
  K1 as World,
  R as Vector,
  Ja as Material,
  Qa as ContactMaterial,
  re as Body,
  Yn as Box,
} from "../../vendor/cannon-es.js";
import { installContactSolver } from "./contact-solver.js";

export function createCannonWorld(config) {
  const world = new World({ gravity: new Vector(0, -9.81, 0) });
  world.solver.iterations = 45;
  world.solver.tolerance = 1e-8;
  world.allowSleep = false;
  Object.assign(world.defaultContactMaterial, {
    friction: config.friction,
    restitution: 0.02,
    contactEquationStiffness: 1e7,
    contactEquationRelaxation: 4,
  });
  const coupled = config.contactModel === "coupled";
  const objectMat = new Material("objects"),
    padMat = new Material("pads");
  world.addContactMaterial(
    new ContactMaterial(objectMat, padMat, {
      friction: config.padFriction ?? 2.8,
      restitution: 0,
      contactEquationStiffness: coupled ? 2000 : 1e6,
      contactEquationRelaxation: 4,
    }),
  );
  world.addContactMaterial(
    new ContactMaterial(objectMat, objectMat, {
      ...(coupled
        ? { contactEquationStiffness: 1e6, contactEquationRelaxation: 5 }
        : {}),
      friction: config.friction,
      restitution: 0,
    }),
  );
  if (coupled) installContactSolver(world);
  world.addBody(
    new Body({
      mass: 0,
      shape: new Box(new Vector(1.4, 0.065, 0.925)),
      position: new Vector(0, -0.065, 0),
      material: objectMat,
    }),
  );
  return { world, objectMat, padMat };
}
