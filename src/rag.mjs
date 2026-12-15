// 极简 RAG 引擎（零外部依赖）
// 作用：把文档切块 → 向量化 → 存内存 → 按问题检索最相关片段
//
// 为什么要自己实现一遍：面试问「熟练运用 RAG」时，你要能说清
// chunking / embedding / 向量检索 / top-k 每一步在干什么，
// 而不是只说"用了 LangChain"。

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

/** 文本切块：按段落合并到 ~chunkSize 字，保留 overlap 上下文 */
export function chunkText(text, { chunkSize = 300, overlap = 60 } = {}) {
  const paras = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = "";
  for (const p of paras) {
    if ((buf + p).length <= chunkSize) {
      buf = buf ? buf + "\n" + p : p;
    } else {
      if (buf) chunks.push(buf);
      // 段落本身超长 → 硬切
      if (p.length > chunkSize) {
        for (let i = 0; i < p.length; i += chunkSize - overlap) {
          chunks.push(p.slice(i, i + chunkSize));
        }
        buf = "";
      } else {
        buf = p;
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

/**
 * 向量化：这里用「字符 n-gram 词频」做轻量 embedding。
 * 真实项目会换成 bge / text-embedding-3 等模型，但原理一致：
 * 文本 → 定长数值向量，语义相近则余弦相似度高。
 */
export function embed(text, dim = 512) {
  const v = new Float64Array(dim);
  const s = text.toLowerCase().replace(/\s+/g, " ");
  for (let i = 0; i < s.length - 1; i++) {
    const gram = s.slice(i, i + 2);
    let h = 0;
    for (let j = 0; j < gram.length; j++) h = (h * 31 + gram.charCodeAt(j)) >>> 0;
    v[h % dim] += 1;
  }
  // L2 归一化，后面余弦相似度就等价于点积
  let norm = 0;
  for (let i = 0; i < dim; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < dim; i++) v[i] /= norm;
  return v;
}

/** 从查询里抽关键词：中文取 2-gram，英文取单词，去掉常见停用词 */
export function queryTerms(query) {
  const stop = new Set(["哪些", "什么", "怎么", "如何", "我们", "这个", "那个", "是不", "不是", "了哪", "的坑"]);
  const terms = new Set();
  const q = query.replace(/[？?，,。.\s]/g, " ").trim();
  for (const seg of q.split(" ").filter(Boolean)) {
    if (/^[a-zA-Z]+$/.test(seg)) { terms.add(seg.toLowerCase()); continue; }
    for (let i = 0; i < seg.length - 1; i++) {
      const g = seg.slice(i, i + 2);
      if (!stop.has(g)) terms.add(g);
    }
  }
  return [...terms];
}

export function cosine(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** 读取目录下所有 .md / .txt 文件 */
export function loadDocs(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      if (![".md", ".txt"].includes(extname(p).toLowerCase())) continue;
      out.push({ source: p.replace(dir + "/", ""), text: readFileSync(p, "utf8") });
    }
  };
  walk(dir);
  return out;
}

/** 内存向量库 */
export class VectorStore {
  constructor() { this.items = []; }

  /** 建库：文档 → 切块 → 向量 */
  indexDocs(docs, opts) {
    this.items = [];
    for (const doc of docs) {
      for (const chunk of chunkText(doc.text, opts)) {
        this.items.push({ source: doc.source, text: chunk, vec: embed(chunk) });
      }
    }
    return this.items.length;
  }

  /**
   * 检索 top-k。
   * 纯向量检索对短查询容易跑偏（中文尤其），所以做「向量 + 关键词」混合打分，
   * 这也是工程上常见的做法（真实项目还会再叠一层 rerank 模型）。
   */
  search(query, k = 3) {
    const qv = embed(query);
    const terms = queryTerms(query);
    return this.items
      .map(it => {
        const vecScore = cosine(qv, it.vec);
        const hit = terms.filter(t => it.text.includes(t)).length;
        const kwScore = terms.length ? hit / terms.length : 0;
        // 关键词命中权重给高一点，避免"语义相近但答非所问"
        return { ...it, score: 0.35 * vecScore + 0.65 * kwScore, vecScore, kwScore };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

/** 把检索结果拼成 prompt 片段（RAG 的「增强」那一步） */
export function buildContext(hits) {
  return hits
    .map((h, i) => `[片段${i + 1} 来源:${h.source}]\n${h.text}`)
    .join("\n\n");
}
