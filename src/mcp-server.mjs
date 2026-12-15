#!/usr/bin/env node
// 最小 MCP Server（零依赖，手写 JSON-RPC over stdio）
//
// MCP = Model Context Protocol，作用是「把工具用统一协议暴露给任何 AI 客户端」。
// 写一次，Claude Desktop / 自己的 Agent / IDE 插件都能接，不用各写一套 function calling。
//
// 它跑起来是这样：客户端（AI 应用）启动这个进程，通过 stdin/stdout 收发 JSON 行。
//
// 支持的方法：
//   initialize    → 握手，返回协议版本与能力
//   tools/list    → 列出有哪些工具
//   tools/call    → 调用某个工具
//
// 用 Claude Desktop 接它：在配置文件里加
//   { "mcpServers": { "project-docs": { "command": "node",
//       "args": ["<绝对路径>/agent-demo/src/mcp-server.mjs"] } } }

import { createInterface } from "node:readline";
import { loadDocs, VectorStore } from "./rag.mjs";

const store = new VectorStore();
const n = store.indexDocs(loadDocs("data/docs"));
console.error(`[mcp] 已索引 ${n} 个片段，等待客户端连接…`);

const TOOLS = [
  {
    name: "search_project_docs",
    description: "在项目文档（微前端、可视化大屏等）里检索资料，返回最相关的片段。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "检索问题或关键词" },
        top_k: { type: "integer", minimum: 1, maximum: 8, default: 3 },
      },
      required: ["query"],
    },
  },
];

function handleToolCall(name, args) {
  if (name === "search_project_docs") {
    const hits = store.search(args?.query || "", args?.top_k || 3);
    if (!hits.length) return { content: [{ type: "text", text: "没有检索到相关内容。" }] };
    const text = hits
      .map((h, i) => `[${i + 1}] ${h.source} (相关度 ${h.score.toFixed(3)})\n${h.text}`)
      .join("\n\n");
    return { content: [{ type: "text", text }] };
  }
  return { content: [{ type: "text", text: `未知工具：${name}` }], isError: true };
}

function reply(id, result, error) {
  const msg = error
    ? { jsonrpc: "2.0", id, error: { code: -32000, message: String(error) } }
    : { jsonrpc: "2.0", id, result };
  process.stdout.write(JSON.stringify(msg) + "\n");
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (line) => {
  const s = line.trim();
  if (!s) return;
  let req;
  try { req = JSON.parse(s); } catch { return; }

  const { id, method, params } = req;
  try {
    switch (method) {
      case "initialize":
        reply(id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "project-docs", version: "1.0.0" },
        });
        break;
      case "notifications/initialized":
        break; // 通知无需回复
      case "tools/list":
        reply(id, { tools: TOOLS });
        break;
      case "tools/call":
        reply(id, handleToolCall(params?.name, params?.arguments));
        break;
      case "ping":
        reply(id, {});
        break;
      default:
        reply(id, null, `不支持的方法：${method}`);
    }
  } catch (e) {
    reply(id, null, e.message);
  }
});

rl.on("close", () => process.exit(0));
