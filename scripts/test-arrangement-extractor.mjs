import process from "node:process";
import { extractArrangementDecision, DEFAULT_MODEL } from "./arrangement-ai-core.mjs";

const args = process.argv.slice(2);

function readArg(name, fallback = "") {
  const prefix = `--${name}=`;
  const inline = args.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);

  const index = args.findIndex((arg) => arg === `--${name}`);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
}

function hasFlag(name) {
  return args.includes(`--${name}`);
}

const input = readArg("input", "");
const date = readArg("date", new Date().toISOString().slice(0, 10));
const model = readArg("model", DEFAULT_MODEL);
const mode = readArg("mode", "auto");
const reasoningEffort = readArg("reasoning-effort", "high");
const rawMode = hasFlag("raw");

if (!input.trim()) {
  console.error(
    'Usage: node scripts/test-arrangement-extractor.mjs --input "后天下午三点去医院" [--date 2026-05-18] [--model deepseek-v4-pro] [--mode auto|tool|thinking-tool|json] [--reasoning-effort high|max] [--raw]'
  );
  process.exit(1);
}

try {
  const result = await extractArrangementDecision({
    input,
    date,
    model,
    mode,
    reasoningEffort,
    raw: rawMode,
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (error && typeof error === "object" && "cause" in error) {
    console.error(JSON.stringify(error.cause, null, 2));
  }
  process.exit(1);
}
