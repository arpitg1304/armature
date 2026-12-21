import { pilotSkill } from "../src/teleop/pilot-skill.js";
import { experiment, invalid } from "../src/authoring/experiment.js";
async function main() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    if ((bytes += chunk.length) > 100 * 1024 * 1024)
      return invalid("Input exceeds 100 MiB.");
    chunks.push(chunk);
  }
  let request;
  try {
    request = JSON.parse(Buffer.concat(chunks));
  } catch {
    return invalid("Malformed JSON.");
  }
  if (request?.op === "pilotSkill") {
    try {
      return { ok: true, skill: pilotSkill(globalThis.THREE, request.report) };
    } catch (error) {
      return invalid(error.message, "/report");
    }
  }
  return experiment(globalThis.THREE, request);
}
const answer = await main().catch((error) =>
  invalid(error.message, "", "execution_error"),
);
process.stdout.write(JSON.stringify(answer) + "\n");
process.exitCode = answer.ok
  ? 0
  : answer.errors?.some((e) =>
        ["invalid_request", "execution_error", "unsupported_backend"].includes(
          e.code,
        ),
      )
    ? 2
    : 1;
