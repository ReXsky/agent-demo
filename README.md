# agent-demo · 最小可跑 AI Agent

> 相关仓库：[autoApply](https://github.com/ReXsky/autoApply) —— 求职自动化（扫岗位 / 投递 / 巡检 / 日报）。
>

一个**零外部依赖**的 Agent 最小工程，用来补齐「AI 应用岗」最硬的三块能力：

| 能力 | 文件 | 面试会问什么 |
|---|---|---|
| **RAG 检索增强** | `src/rag.mjs` `src/rag-demo.mjs` | chunking 怎么切、embedding 是什么、怎么检索、为什么要 rerank |
| **Agent / 工具调用** | `src/agent.mjs` `src/tools.mjs` | function calling 流程、ReAct 循环、怎么防死循环 |
| **MCP 协议** | `src/mcp-server.mjs` | MCP 解决什么问题、和 function calling 的区别、怎么接客户端 |

**先看 [docs/技能补全指南.md](docs/技能补全指南.md)** —— 基于武汉 10 份真实 Agent 岗 JD 归纳的 4 项差距与 4 周补法。

配了示例文档 `data/docs/`（微前端、可视化大屏），内容取自真实项目经验，跑起来就能看到效果。

---

## 一、立刻能跑（不需要 API key）

```bash
cd agent-demo
node src/rag-demo.mjs "微前端改造踩了哪些坑"
```

你会看到：文档被切成片段 → 每个片段算向量 → 按相关度排序 → 拼成要发给 LLM 的上下文。
**这一步跑通，你就理解了 RAG 的 80%。**

## 二、接真模型（跑 Agent 循环）

```bash
export LLM_BASE_URL=https://api.deepseek.com/v1
export LLM_API_KEY=sk-你自己的key
export LLM_MODEL=deepseek-chat

node src/agent.mjs "我们微前端项目踩过哪些坑？顺便算一下 (1920/1080)*100"
```

预期输出：

```
问题：我们微前端项目踩过哪些坑？…

[第 1 轮] 调用工具 search_docs({"query":"微前端 踩坑","top_k":3})
        返回 [1] 来源:微前端说明.md 相关度:0.676 …
[第 1 轮] 调用工具 calculate({"expression":"(1920/1080)*100"})
        返回 (1920/1080)*100 = 177.777…

=== 最终回答（第 2 轮结束）===
（模型基于检索到的片段总结，并标注来源）
```

这就是 Agent 和普通问答的本质区别：**模型自己决定调工具 → 我们执行 → 结果回填 → 它再决策**。

## 三、MCP Server（手写 JSON-RPC，无依赖）

```bash
node src/mcp-server.mjs
```

然后手工发一行 JSON 试试（或直接跑下面的测试）：

```bash
printf '%s\n' \
 '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' \
 '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
 '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_project_docs","arguments":{"query":"大屏适配","top_k":1}}}' \
 | node src/mcp-server.mjs
```

接进 Claude Desktop：配置文件里加

```json
{
  "mcpServers": {
    "project-docs": {
      "command": "node",
      "args": ["/绝对路径/agent-demo/src/mcp-server.mjs"]
    }
  }
}
```

重启 Claude Desktop，就能在对话里让它查你的项目文档了。

---

## 目录

```
agent-demo/
├── src/
│   ├── rag.mjs          切块 / 向量化 / 向量库 / 混合检索
│   ├── rag-demo.mjs     RAG 命令行 demo（无需 key）
│   ├── tools.mjs        工具 schema + 实现（search_docs / calculate / time）
│   ├── agent.mjs        ReAct 循环，接 OpenAI 兼容接口
│   └── mcp-server.mjs   MCP server（initialize / tools/list / tools/call）
├── data/docs/           示例文档（微前端、可视化大屏）
├── docs/
│   ├── 学习路径.md      4 阶段，每周做什么、产出什么
│   ├── 技能补全指南.md  ★ 基于 10 份真实 JD 的差距诊断与补法
│   └── 面试话术.md      怎么把 demo 讲成项目经验
├── .env.example
└── package.json
```

## 设计取舍（面试可以主动讲）

- **为什么不用 LangChain**：核心链路就 100 行，自己写才知道每一步在干什么；框架会隐藏细节，面试被追问就露馅。
- **为什么用混合检索**：纯向量对短查询容易跑偏（中文尤其），加关键词命中权重后明显更准。真实项目会再叠 rerank 模型。
- **为什么 MCP 手写 JSON-RPC**：协议本体就是「一行一个 JSON」，理解了再上官方 SDK 才不会当黑盒。
- **embedding 用 n-gram 词频**：为了零依赖可跑；换成 `bge-m3` / `text-embedding-3` 只需替换 `embed()` 一个函数。

## 下一步可以加（面试加分）

- [ ] 接真实 embedding + 向量库（Chroma / pgvector）
- [ ] 加 rerank（bge-reranker）
- [ ] 流式输出（SSE）
- [ ] 加评测（准备 20 个问答对，算召回率）
- [ ] 前端界面（流式打字 + 引用溯源）
