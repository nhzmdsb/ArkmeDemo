import process from "node:process";
import { extractArrangementDecision, DEFAULT_MODEL } from "./arrangement-ai-core.mjs";

const TEST_CASES = [
  { input: "明天上午10点去银行办理业务", expected: "A", note: "有时间有事项" },
  { input: "后天下午3点和导师开组会", expected: "A", note: "有时间有事项" },
  { input: "今天下午5点去健身房", expected: "A", note: "有时间有事项" },
  { input: "下周一早上9点要面试", expected: "A", note: "有时间有事项" },
  { input: "明天中午12点和朋友吃饭", expected: "A", note: "有时间有事项" },
  { input: "下午4点去接孩子放学", expected: "A", note: "有时间有事项" },
  { input: "今晚8点有个线上会议", expected: "A", note: "有时间有事项" },
  { input: "周五下午6点去火车站接爸爸", expected: "A", note: "有时间有事项" },
  { input: "明天早上7点半出发去机场", expected: "A", note: "有时间有事项" },
  { input: "下周三上午11点看牙医", expected: "A", note: "有时间有事项" },

  { input: "想去一次西藏", expected: "D", note: "无时间纯意愿" },
  { input: "有时间学学做饭", expected: "D", note: "无时间纯意愿" },
  { input: "想报一个游泳班", expected: "D", note: "无时间纯意愿" },
  { input: "有空整理一下衣柜", expected: "D", note: "无时间纯意愿" },
  { input: "想看那本一直没看的书", expected: "D", note: "无时间纯意愿" },
  { input: "想找时间去爬一次山", expected: "D", note: "无时间纯意愿" },
  { input: "有空了要去看望外婆", expected: "D", note: "无时间纯意愿" },
  { input: "想学吉他", expected: "D", note: "无时间纯意愿" },
  { input: "想换一台新电脑", expected: "D", note: "无时间纯意愿" },
  { input: "有时间去办一张图书馆借书证", expected: "D", note: "无时间纯意愿" },

  { input: "明天去医院复查", expected: "B", note: "有日期无时:分" },
  { input: "后天要去取快递", expected: "B", note: "有日期无时:分" },
  { input: "下周五要还书", expected: "B", note: "有日期无时:分" },
  { input: "今晚给妈妈打电话", expected: "B", note: "模糊时段无时:分" },
  { input: "明天早上去买菜", expected: "B", note: "模糊时段无时:分" },
  { input: "后天下午去拿快递", expected: "B", note: "模糊时段无时:分" },
  { input: "明天把报告发给老板", expected: "B", note: "有日期无时:分" },
  { input: "这周内要去剪头发", expected: "B", note: "日期范围无时:分" },
  { input: "下周去一趟车管所", expected: "B", note: "日期范围无时:分" },
  { input: "今天把作业交了", expected: "B", note: "有日期无时:分" },

  { input: "后天我有个事要处理", expected: "B", note: "占位词" },
  { input: "明天要去办个手续", expected: "B", note: "占位词" },
  { input: "下午3点有个约", expected: "B", note: "占位词" },
  { input: "今晚要做那件事", expected: "B", note: "占位词" },

  { input: "今天好累", expected: "C", note: "情绪陈述" },
  { input: "心情不太好", expected: "C", note: "情绪陈述" },
  { input: "最近压力好大", expected: "C", note: "情绪陈述" },
  { input: "今天天气真好", expected: "C", note: "环境陈述" },
  { input: "感觉有点感冒了", expected: "C", note: "身体感受" },
  { input: "刚看完一部电影", expected: "C", note: "已完成事实" },
  { input: "今天吃了一碗很好吃的面", expected: "C", note: "已完成事实" },
  { input: "刚到家", expected: "C", note: "已完成事实" },
  { input: "刚和朋友吃完饭", expected: "C", note: "已完成事实" },
  { input: "今天走了两万步", expected: "C", note: "已完成事实" },
  { input: "突然想到一个好点子", expected: "C", note: "灵感记录" },
  { input: "感觉最近需要调整一下状态", expected: "C", note: "模糊感受" },
  { input: "今天开会效率挺高的", expected: "C", note: "事实评价" },
  { input: "这个产品设计得不错", expected: "C", note: "评价陈述" },
  { input: "生活需要多一点仪式感", expected: "C", note: "感悟陈述" },
];

function readArg(name, fallback = "") {
  const args = process.argv.slice(2);
  const prefix = `--${name}=`;
  const inline = args.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);

  const index = args.findIndex((arg) => arg === `--${name}`);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
}

const date = readArg("date", new Date().toISOString().slice(0, 10));
const model = readArg("model", DEFAULT_MODEL);
const mode = readArg("mode", "auto");
const reasoningEffort = readArg("reasoning-effort", "high");
const limit = Number(readArg("limit", "0")) || 0;

const selectedCases = limit > 0 ? TEST_CASES.slice(0, limit) : TEST_CASES;
const results = [];

for (const testCase of selectedCases) {
  try {
    const decision = await extractArrangementDecision({
      input: testCase.input,
      date,
      model,
      mode,
      reasoningEffort,
      raw: false,
    });

    results.push({
      ...testCase,
      actual: decision.state,
      passed: decision.state === testCase.expected,
      decision,
    });
  } catch (error) {
    results.push({
      ...testCase,
      actual: "ERROR",
      passed: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const passedCount = results.filter((item) => item.passed).length;
const totalCount = results.length;
const accuracy = ((passedCount / totalCount) * 100).toFixed(2);

console.log(
  JSON.stringify(
    {
      model,
      mode,
      date,
      passedCount,
      totalCount,
      accuracy: `${accuracy}%`,
      failedCases: results.filter((item) => !item.passed),
    },
    null,
    2
  )
);
