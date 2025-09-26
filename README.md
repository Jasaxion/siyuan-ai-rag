[中文](README_zh_CN.md)

# SiYuan AI RAG

SiYuan AI RAG is a document-aware chat assistant that lives in the SiYuan sidebar. It turns your notebooks into a retrievable knowledge base powered by Retrieval-Augmented Generation (RAG). The plugin keeps an on-device chunk store, retrieves the most relevant passages, optionally re-ranks them, and sends the final prompt to the large language model of your choice.

## Highlights

- 📚 **Document-grounded chat** – converse inside a dedicated dock that always cites the passages used for each reply.
- 🔌 **Bring your own models** – configure independent endpoints and API keys for Chat LLM, Embedding model, and Rerank model.
- 🧱 **Flexible chunking** – tune chunk size, overlap, and top-k retrieval directly from the settings panel.
- 🗂️ **Per-document control** – index, re-index, and remove documents with one click; the plugin caches hashes to skip unchanged files.
- 🧠 **RAG-Anything compatible** – pair the plugin with the [RAG-Anything](https://github.com/HKUDS/RAG-Anything) toolkit for production-grade parsing and multimodal support.

## Installation

1. Clone or download this repository into `data/plugins/` under your SiYuan workspace.
2. Install dependencies with `pnpm install` and run `pnpm run dev` for live bundling while developing.
3. Enable **SiYuan AI RAG** from *Settings → Bazaar → Installed* (or via the marketplace once published).

For production builds run `pnpm run build` and copy the generated `package.zip` to your release artifacts.

## Configuration

Open the plugin settings (⚙ button in the dock or *Settings → Plugins → SiYuan AI RAG*):

| Setting | Description |
| --- | --- |
| ChatLLM API 地址 / Key | REST endpoint and key for your chat completion service (OpenAI-compatible JSON format recommended). |
| Embedding API 地址 / Key | Endpoint that accepts `{ "input": [text...] }` and returns vectors (`data[].embedding`, `embeddings`, or a raw list). |
| Rerank API 地址 / Key | Optional. Provide `{ "query": string, "documents": string[] }` and receive `{ index, score }` pairs for reordering. |
| 切分长度 / 重叠 | Character-based chunking parameters used when indexing docs. |
| 检索条数 | Number of candidates kept before optional re-ranking. |
| 系统提示词 | Default system prompt passed to your Chat LLM. |

Changes are persisted immediately after pressing **Save**.

## Using the Sidebar Assistant

1. Open the document you want to chat about.
2. Click **索引当前文档**. The plugin exports Markdown via `/api/export/exportMdContent`, chunks it, and stores embeddings locally.
3. Ask a question in the chat area. The assistant retrieves the most relevant snippets, re-ranks them if configured, and sends the composed prompt to your Chat LLM.
4. Each answer displays the supporting snippets, including similarity scores and document titles.

You can clear the entire vector store or remove individual documents at any time. The store is cached via `plugin.saveData` and lives inside your SiYuan workspace (no external database required, though you can back it up like any other plugin data).

## Pairing with RAG-Anything

[RAG-Anything](https://github.com/HKUDS/RAG-Anything) offers rich document parsing, multimodal extraction, and LightRAG integrations. To use it alongside this plugin:

1. Install the library: `pip install "raganything[all]"` (Python ≥3.9).
2. Run or expose a service that provides:
   - An embedding endpoint (e.g., FastAPI route calling `openai_embed`).
   - An optional rerank endpoint (e.g., LightRAG hybrid reranker).
   - A chat endpoint backed by your preferred LLM (`openai_complete_if_cache` works with any OpenAI-compatible provider).
3. Configure the service URLs in the plugin settings. The plugin sends plain JSON so it can talk to uvicorn/FastAPI, Flask, or RAG-Anything’s `uv run` examples out of the box.

> Tip: store your vector and parser artifacts inside `data/assets/` (or another synced folder) when running RAG-Anything to keep everything alongside your notes.

## Data Model

- **Storage** – vectors, metadata, and document hashes are stored under the plugin’s data namespace via `saveData`.
- **Retrieval** – cosine similarity with normalized embeddings, optional rerank hook.
- **Prompting** – context snippets are enumerated (`【片段 n】`) and prepended to the user question before hitting the Chat API.

## Development Notes

- The UI is written in TypeScript and uses plain DOM APIs to avoid framework overhead.
- Styling resides in `src/index.scss` and follows the SiYuan design tokens (`--b3-*`).
- All kernel interactions use official APIs (currently only `/api/export/exportMdContent`).
- Cosine similarity and chunking run entirely on the client; feel free to replace them with Milvus/Faiss-backed services if you need larger-scale retrieval.

## License

This project inherits the MIT license from the original template. See [LICENSE](LICENSE) for details.
