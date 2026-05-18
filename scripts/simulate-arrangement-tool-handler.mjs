import { mkdirSync, writeFileSync } from "node:fs";
import process from "node:process";
import {
  extractArrangementDecision,
  makeArrangementFromDecision,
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

const input = readArg("input", "");
const date = readArg("date", new Date().toISOString().slice(0, 10));
const model = readArg("model", DEFAULT_MODEL);
const mode = readArg("mode", "auto");
const reasoningEffort = readArg("reasoning-effort", "high");

if (!input) {
  console.error(
    'Usage: node scripts/simulate-arrangement-tool-handler.mjs --input "后天下午三点去医院"'
  );
  process.exit(1);
}

const decision = await extractArrangementDecision({
  input,
  date,
  model,
  mode,
  reasoningEffort,
});

const arrangement = makeArrangementFromDecision(decision);

mkdirSync(".tmp", { recursive: true });
const outputPath = `.tmp/arrangement-handler-result-${Date.now()}.json`;

writeFileSync(
  outputPath,
  `${JSON.stringify({ input, decision, arrangement }, null, 2)}\n`,
  "utf8"
);

console.log(
  JSON.stringify(
    {
      outputPath,
      input,
      decision,
      arrangement,
    },
    null,
    2
  )
);
