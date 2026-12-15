// 给 Agent 用的工具集（function calling 的 schema + 真实实现）
// 面试要点：模型本身不会执行代码，它只是输出「我要调哪个函数、参数是什么」，
// 真正执行的是这里的函数，执行结果再拼回上下文给它。

import { loadDocs, VectorStore } from "./rag.mjs";

const store = new VectorStore();
store.indexDocs(loadDocs("data/docs"));

/** 工具定义（发给 LLM 的 JSON Schema） */
export const toolDefinitions = [
  {
    type: "function",
    function: {
      name: "search_docs",
      description: "在项目文档库里检索资料。回答涉及项目细节的问题时先用它查。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "检索关键词或问题" },
          top_k: { type: "integer", description: "返回几条，默认 3", minimum: 1, maximum: 8 },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate",
      description: "计算四则运算表达式，例如 (1920/1080)*100。",
      parameters: {
        type: "object",
        properties: { expression: { type: "string", description: "只含数字和 + - * / ( ) 的表达式" } },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_current_time",
      description: "获取当前时间（北京时间）。",
      parameters: { type: "object", properties: {} },
    },
  },
];

/** 工具实现 */
const implementations = {
  search_docs({ query, top_k = 3 }) {
    const hits = store.search(query, top_k);
    if (!hits.length) return "没有检索到相关内容。";
    return hits
      .map((h, i) => `[${i + 1}] 来源:${h.source} 相关度:${h.score.toFixed(3)}\n${h.text}`)
      .join("\n\n");
  },

  calculate({ expression }) {
    // 白名单校验，避免任意代码执行
    if (!/^[\d+\-*/().\s]+$/.test(expression)) return "表达式只能包含数字和 + - * / ( )";
    try {
      // eslint-disable-next-line no-new-func
      const val = Function(`"use strict";return (${expression})`)();
      return `${expression} = ${val}`;
    } catch (e) {
      return `计算失败：${e.message}`;
    }
  },

  get_current_time() {
    return new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
  },
};

/** 统一入口：按名字执行工具 */
export function runTool(name, args) {
  const fn = implementations[name];
  if (!fn) return `未知工具：${name}`;
  try {
    return String(fn(args || {}));
  } catch (e) {
    return `工具执行出错：${e.message}`;
  }
}
