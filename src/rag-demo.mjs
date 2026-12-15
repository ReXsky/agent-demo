// RAG 最小 demo：建库 → 检索 → 拼 prompt
// 用法：node src/rag-demo.mjs "微前端踩了哪些坑"
//      node src/rag-demo.mjs                （用默认问题）

import { loadDocs, VectorStore, buildContext } from "./rag.mjs";

const question = process.argv[2] || "微前端改造踩了哪些坑？";
const docs = loadDocs("data/docs");

const store = new VectorStore();
const n = store.indexDocs(docs);
console.log(`已索引 ${docs.length} 篇文档，切出 ${n} 个片段\n`);

const hits = store.search(question, 3);
console.log(`问题：${question}\n`);
console.log("=== 检索到的片段（按相关度） ===");
for (const h of hits) {
  console.log(`\n[${h.score.toFixed(3)}] ${h.source}\n${h.text.slice(0, 120)}…`);
}

console.log("\n=== 将要拼进 Prompt 的上下文（这就是 RAG 的「增强」） ===");
console.log(buildContext(hits).slice(0, 500) + "…");

console.log("\n提示：把这段 context + 问题一起发给 LLM，就是一次完整的 RAG 问答。");
console.log("接上真模型：node src/agent.mjs \"<你的问题>\"");
