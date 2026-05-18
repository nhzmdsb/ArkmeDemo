import process from "node:process";
import {
  extractArrangementDecision,
  mergeFollowupInput,
  DEFAULT_MODEL,
} from "./arrangement-ai-core.mjs";

function readArg(name, fallback = "") {
  const args = process.argv.slice(2);
  const prefix = `--${name}=`;
  const inline = args.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);

  const index = args.findIndex((arg) => arg === `--${name}`);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
}

const firstInput = readArg("input", "");
const followupInput = readArg("followup", "");
const date = readArg("date", new Date().toISOString().slice(0, 10));
const model = readArg("model", DEFAULT_MODEL);
const mode = readArg("mode", "auto");
const reasoningEffort = readArg("reasoning-effort", "high");

if (!firstInput) {
  console.error(
    'Usage: node scripts/simulate-arrangement-followup.mjs --input "后天去医院" --followup "下午三点"'
  );
  process.exit(1);
}

const firstDecision = await extractArrangementDecision({
  input: firstInput,
  date,
  model,
  mode,
  reasoningEffort,
});

let secondDecision = null;

if (firstDecision.state === "B" && followupInput) {
  const mergedInput = mergeFollowupInput(firstInput, followupInput);
  secondDecision = await extractArrangementDecision({
    input: mergedInput,
    date,
    model,
    mode,
    reasoningEffort,
    expectedNote: mergedInput,
  });
}

console.log(
  JSON.stringify(
    {
      date,
      model,
      mode,
      firstInput,
      firstDecision,
      followupInput,
      secondDecision,
    },
    null,
    2
  )
);
