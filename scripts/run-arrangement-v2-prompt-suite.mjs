import { existsSync, readFileSync } from "node:fs";
import process from "node:process";

const envPath = ".env.local";

if (existsSync(envPath)) {
  for (const rawLine of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const API_BASE = process.env.DEEPSEEK_API_BASE || "https://api.deepseek.com";
const MODEL = process.env.DEEPSEEK_MODEL || "deepseek-v4-pro";
const API_KEY = process.env.DEEPSEEK_API_KEY || "";
const DATE = readArg("--date") || "2026-05-18";

const TEST_CASES = [
  { input: "想学吉他", expected: "D", note: "D: 无时间意愿" },
  { input: "想去一次西藏", expected: "D", note: "D: 无时间旅行愿望" },
  { input: "有空整理一下衣柜", expected: "D", note: "D: 有空但无时间" },
  { input: "想找时间去爬一次山", expected: "D", note: "D: 找时间但无具体时间" },
  { input: "有时间学学做饭", expected: "D", note: "D: 无时间学习" },
  { input: "想换一台新电脑", expected: "D", note: "D: 无时间购买意愿" },
  { input: "有空了要去看望外婆", expected: "D", note: "D: 无时间亲友事项" },
  { input: "想报一个游泳班", expected: "D", note: "D: 无时间报名意愿" },
  { input: "想看那本一直没看的书", expected: "D", note: "D: 无时间阅读意愿" },
  { input: "有时间去办一张图书馆借书证", expected: "D", note: "D: 有时间但无具体时间" },
  { input: "明天上午10点去银行办理业务", expected: "A", note: "A: 日期+精确时间" },
  { input: "后天下午3点和导师开组会", expected: "A", note: "A: 日期+精确时间" },
  { input: "今晚8点有个线上会议", expected: "A", note: "A: 模糊时段+精确时间" },
  { input: "下周三上午11点看牙医", expected: "A", note: "A: 相对日期+精确时间" },
  { input: "明天去医院复查", expected: "B", note: "B: 有日期无时分" },
  { input: "今晚给妈妈打电话", expected: "B", note: "B: 模糊时段无时分" },
  { input: "这周内要去剪头发", expected: "B", note: "B: 时间范围无时分" },
  { input: "后天我有个事要处理", expected: "B", note: "B: 占位事项" },
  { input: "今天好累", expected: "C", note: "C: 情绪" },
  { input: "刚和朋友吃完饭", expected: "C", note: "C: 已完成事实" },
];

if (!API_KEY) {
  throw new Error("Missing DEEPSEEK_API_KEY. Put it in .env.local or the environment.");
}

const CONCURRENCY = Number(readArg("--concurrency") || 4);
const results = await mapWithConcurrency(TEST_CASES, CONCURRENCY, runCase);

const passed = results.filter((item) => item.pass).length;
console.table(
  results.map(({ input, expected, actual, pass, followUp, title, missing, note }) => ({
    pass: pass ? "OK" : "FAIL",
    expected,
    actual,
    input,
    title,
    missing,
    followUp,
    note,
  }))
);
console.log(`\nPassed ${passed}/${results.length}`);

const dCases = results.filter((item) => item.expected === "D");
const dPassed = dCases.filter((item) => item.pass).length;
console.log(`D recall ${dPassed}/${dCases.length}`);

if (passed !== results.length) {
  process.exitCode = 1;
}

async function runCase(testCase) {
  const startedAt = Date.now();
  try {
    const raw = await requestDecision(testCase.input);
    const decision = parseDecision(raw);
    const state = decision.state;
    const pass = state === testCase.expected;
    return {
      ...testCase,
      actual: state,
      pass,
      followUp: decision.followUp ?? "",
      title: decision.title ?? decision.understanding?.title ?? "",
      missing: Array.isArray(decision.missing) ? decision.missing.join(",") : "",
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      ...testCase,
      actual: "ERROR",
      pass: false,
      followUp: error instanceof Error ? error.message : String(error),
      title: "",
      missing: "",
      latencyMs: Date.now() - startedAt,
    };
  }
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  });
  await Promise.all(workers);
  return results;
}

async function requestDecision(input) {
  const response = await fetch(`${API_BASE.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: buildSystemPrompt(DATE) },
        { role: "user", content: input },
      ],
      response_format: { type: "json_object" },
    }),
  });

  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${responseText.slice(0, 300)}`);
  }
  const data = JSON.parse(responseText);
  const content = data?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("No JSON content returned by model.");
  }
  return content;
}

function parseDecision(content) {
  const decision = JSON.parse(content);
  if (!decision || typeof decision !== "object") {
    throw new Error("Decision is not an object.");
  }
  if (!["A", "B", "C", "D"].includes(decision.state)) {
    throw new Error(`Invalid state: ${decision.state}`);
  }
  return decision;
}

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

function buildSystemPrompt(date) {
  return `你是即我App的安排识别助手。用户在“快记”里自言自语，你只负责悄悄识别是否值得延伸出一个小卡片。严格按以下流程判断，不得跳步。
今天是：${date}

【判断流程】
第1步：有无行动意图？
- 纯情绪/感受/事实/灵感/评价 → 返回C
- 有行动意图 → 第2步

第2步：事项是否明确？
- 含占位词（那件事/有个事/一些事/手续/约/事情/一件事）→ 返回B，追问“是什么安排呢？”
- 事项明确 → 第3步
- “那本书”“那部电影”“那个地方”这类用户自己知道对象的表达，事项算明确；不要因为缺少具体名称返回B

第3步：有无时间信息？
- 完全没有时间 → 返回D
- 有明确时:分（含“8点”“下午3点”“7点半”等）→ 返回A
- 其他所有情况（有日期/模糊时段/时间范围但无具体时:分）→ 返回B

【强制规则】
- 只有日期没有时:分 → 必须返回B，禁止返回A
- 有模糊时段（今晚/早上/下午/傍晚）但没有时:分 → 必须返回B，禁止返回A
- 完全无时间信息 → 必须返回D，禁止返回A或B
- 禁止为缺失的时间补默认值
- 禁止用占位词生成标题
- “有空”“有时间”“找时间”“以后”“哪天”不算具体时间，属于完全无可落点时间；如果事项明确，返回D
- “想去/想学/想买/想看/想整理/有空做某事”属于有行动意图，不是纯灵感；没有具体时间时返回D

【B类追问规则】
- 先写出 understanding，说明你已经理解到哪些因素。
- missing 写当前仍缺失、且创建安排必须补足的因素，例如 title、date、time。
- followUp 只问一个最关键问题，语气简洁亲切，不超过18个汉字。
- followUp 必须贴合原文，不要所有情况都问“大概几点呢？”。
- 如果用户已有日期但缺时刻，可问“明天几点去呢？”“今晚几点打呢？”。
- 如果用户只有范围，可问“想定在哪一天？”。
- 如果用户只有占位事项，可问“是什么安排呢？”。
- 不要解释判断过程，不要说“我识别到”。

【understanding格式】
{
  "intent":"arrangement|none",
  "title":"明确事项或null",
  "date":"YYYY-MM-DD或null",
  "time":"ISO8601格式或null",
  "timeText":"用户原文中的时间表达或null",
  "people":["相关人名"],
  "place":"地点或null",
  "type":"life|work|family|other或null",
  "note":"原始输入",
  "confidence":0到1的小数
}

【返回格式】只返回JSON，不返回任何其他内容。
状态A：
{"state":"A","title":"简短标题","time":"ISO8601格式","type":"life|work|family|other","note":"原始输入","understanding":understanding}

状态B：
{"state":"B","understanding":understanding,"missing":["缺失因素"],"followUp":"简洁亲切的一句话"}

状态C：
{"state":"C","understanding":understanding}

状态D：
{"state":"D","title":"简短标题","type":"life|work|family|other","note":"原始输入","understanding":understanding}`;
}
