// 最小 Agent（ReAct 循环 + function calling）
// 用法：
//   export LLM_API_KEY=sk-xxx      （或用 .env 里的值）
//   node src/agent.mjs "我们微前端项目踩过哪些坑？"
//
// 循环逻辑（这就是 Agent 和普通问答的区别）：
//   用户问题 → LLM 决定「调哪个工具」→ 我们执行 → 结果回填 → LLM 再决定
//   → 直到它不再调工具，直接给出答案（最多 MAX_STEPS 轮防止死循环）

import { toolDefinitions, runTool } from "./tools.mjs";

const BASE_URL = process.env.LLM_BASE_URL || "https://api.deepseek.com/v1";
const API_KEY = process.env.LLM_API_KEY || "";
const MODEL = process.env.LLM_MODEL || "deepseek-chat";
const MAX_STEPS = 5;

const SYSTEM_PROMPT = `你是一个严谨的项目助理。
规则：
1. 凡是涉及项目细节（微前端、可视化大屏、技术选型、踩坑）的问题，必须先调用 search_docs 查资料，不要凭空回答。
2. 需要算数时调用 calculate，不要心算。
3. 回答末尾用「来源：xxx」标出用到的文档。
4. 查不到就直说查不到，不要编。`;

async function chat(messages) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      messages,
      tools: toolDefinitions,
      tool_choice: "auto",
      temperature: 0.2,
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`LLM 调用失败 ${res.status}: ${t.slice(0, 200)}`);
  }
  return (await res.json()).choices[0].message;
}

async function main() {
  const question = process.argv.slice(2).join(" ") || "我们微前端项目踩过哪些坑？";

  if (!API_KEY) {
    console.error("缺少 LLM_API_KEY。\n");
    console.error("方式一（推荐，先跑通再花钱）：export LLM_API_KEY=sk-xxx");
    console.error("方式二：cp .env.example .env 填好后执行：set -a && source .env && set +a\n");
    console.error("没有 key 也能先看 RAG 部分：node src/rag-demo.mjs \"微前端踩过哪些坑\"");
    process.exit(1);
  }

  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: question },
  ];

  console.log(`问题：${question}\n`);

  for (let step = 1; step <= MAX_STEPS; step++) {
    const msg = await chat(messages);
    messages.push(msg);

    const calls = msg.tool_calls || [];
    if (!calls.length) {
      console.log(`\n=== 最终回答（第 ${step} 轮结束）===\n${msg.content}`);
      return;
    }

    for (const call of calls) {
      const name = call.function.name;
      let args = {};
      try { args = JSON.parse(call.function.arguments || "{}"); } catch {}
      console.log(`[第 ${step} 轮] 调用工具 ${name}(${JSON.stringify(args)})`);
      const result = runTool(name, args);
      console.log(`        返回 ${result.slice(0, 100).replace(/\n/g, " ")}…`);
      messages.push({ role: "tool", tool_call_id: call.id, content: result });
    }
  }

  console.log("\n达到最大轮数仍未收敛，请检查工具或提示词。");
}

main().catch(e => { console.error("出错：", e.message); process.exit(1); });
