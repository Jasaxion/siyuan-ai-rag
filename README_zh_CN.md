[English](README.md)

# 思源 AI RAG

思源 AI RAG 是一个驻留在思源笔记侧边栏的文档对话助手。它利用 RAG（检索增强生成）技术，将你的笔记库转化为可检索的知识库：插件在本地维护向量片段，先检索高相关内容，再根据需要调用重排模型，最终把整理好的提示词发送给你自定义的对话模型。

## 功能亮点

- 📚 **文档驱动的聊天体验**：在专属面板中提问，回答会展示引用的原文片段。
- 🔌 **自定义模型组合**：分别配置 Chat LLM、Embedding 模型、Rerank 模型的接口地址与密钥。
- 🧱 **灵活的文本切分**：在设置面板中调整分段长度、重叠比例与检索条数。
- 🗂️ **按文档管理**：一键索引、重新索引或移除文档，自动检测内容是否发生变化。
- 🧠 **兼容 RAG-Anything**：可与 [RAG-Anything](https://github.com/HKUDS/RAG-Anything) 搭配使用，获得高级解析与多模态能力。

## 安装步骤

1. 将本仓库克隆或下载至工作空间的 `data/plugins/` 目录。
2. 执行 `pnpm install` 安装依赖，并在开发时运行 `pnpm run dev` 以便实时构建。
3. 在 *设置 → 集市 → 已安装* 中启用 **思源 AI RAG** 插件（发布后也可在集市搜索启用）。

发布前可运行 `pnpm run build` 生成 `package.zip`，并随 Release 一同分发。

## 参数配置

点击侧边栏中的 ⚙ 按钮，或进入 *设置 → 插件 → 思源 AI RAG* 打开配置界面：

| 选项 | 说明 |
| --- | --- |
| ChatLLM API 地址 / Key | Chat 模型的接口地址与密钥，推荐使用兼容 OpenAI 的 JSON 格式。 |
| Embedding API 地址 / Key | 向量化接口，接收 `{ "input": [文本...] }`，返回 `data[].embedding`、`embeddings` 或直接的向量数组。 |
| Rerank API 地址 / Key | 可选。接口需接收 `{ "query": string, "documents": string[] }` 并返回 `{ index, score }` 列表。 |
| 切分长度 / 重叠 | 索引文档时的字符级分段长度与重叠量。 |
| 检索条数 | 首轮检索保留的片段数量，重排后按得分排序。 |
| 系统提示词 | 发送给 Chat 模型的默认 system prompt。 |

点击 **保存** 后配置会立即生效并持久化。

## 使用方式

1. 打开想要对话的文档。
2. 点击 **索引当前文档**。插件会调用 `/api/export/exportMdContent` 导出 Markdown，切分并生成向量后存入本地。
3. 在输入框中提出问题。插件会检索最相关的片段，按需调用重排接口，并将整理好的提示词发送给 Chat 模型。
4. 回答中会列出引用的片段、所属文档及相关度分值，方便你追溯来源。

支持随时清空整个向量库或移除某个文档。所有数据保存在插件私有空间，可与工作空间一起备份，无需外部数据库（当然也可以与 Milvus/Faiss 等服务对接，实现更大规模的检索）。

## 与 RAG-Anything 协同

[RAG-Anything](https://github.com/HKUDS/RAG-Anything) 提供强大的文档解析、多模态处理与 LightRAG 流程。配合本插件的典型步骤如下：

1. 安装依赖：`pip install "raganything[all]"`（建议 Python ≥ 3.9）。
2. 使用 FastAPI/Flask 等方式启动服务，暴露以下接口：
   - Embedding 接口：调用 `openai_embed` 或其他模型生成向量。
   - 可选的 Rerank 接口：例如基于 LightRAG 的混合排序。 
   - Chat 接口：调用 `openai_complete_if_cache` 或任意兼容 OpenAI 的模型。
3. 在插件设置中填写各接口地址与密钥。插件使用标准 JSON，因此可直接对接 uvicorn/FastAPI 示例，或你自定义的 RAG-Anything 服务。

> 建议将 RAG-Anything 的向量库/解析产物放在 `data/assets/` 或其他同步目录内，便于统一管理。

## 数据与流程

- **存储**：向量、元数据与文档哈希通过 `saveData` 写入插件数据目录。
- **检索**：对向量进行归一化余弦相似度计算，可选接入重排接口提升排序效果。
- **提示词**：以 `【片段 n】` 格式拼接上下文，并与用户问题组合后提交给 Chat API。

## 开发说明

- UI 完全使用 TypeScript + 原生 DOM 构建，无需额外框架。
- 样式集中在 `src/index.scss`，大量使用思源的主题变量（`--b3-*`）。
- 当前仅调用 `/api/export/exportMdContent` 内核接口，避免直接读写文件系统。
- 向量计算、文本切分均在前端完成，如需 Milvus/Faiss 等高性能方案，可通过自建服务对接。

## 许可证

项目基于模板的 MIT 许可证发布，详见 [LICENSE](LICENSE)。
