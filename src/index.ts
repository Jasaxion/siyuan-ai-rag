import "./index.scss";
import {
    Plugin,
    Setting,
    showMessage,
    fetchPost,
    getAllEditor,
} from "siyuan";
import type {IProtyle} from "siyuan/types/protyle";

interface PluginSettings {
    chatApiUrl: string;
    chatApiKey: string;
    embeddingApiUrl: string;
    embeddingApiKey: string;
    rerankApiUrl: string;
    rerankApiKey: string;
    chunkSize: number;
    chunkOverlap: number;
    topK: number;
    systemPrompt: string;
}

interface RagChunk {
    id: string;
    docId: string;
    docTitle: string;
    hPath: string;
    content: string;
    embedding: number[];
    createdAt: number;
}

interface RagDoc {
    id: string;
    title: string;
    hPath: string;
    hash: string;
    updatedAt: number;
    chunkCount: number;
}

interface RagStorePayload {
    docs: RagDoc[];
    chunks: RagChunk[];
}

interface ChatMessage {
    role: "user" | "assistant";
    content: string;
    context?: RetrievedContext[];
}

interface RetrievedContext {
    id: string;
    content: string;
    docTitle: string;
    hPath: string;
    score: number;
}

const STORAGE_SETTINGS = "settings";
const STORAGE_RAG = "rag-store";
const DOCK_TYPE = "siyuan-ai-rag-dock";

const DEFAULT_SETTINGS: PluginSettings = {
    chatApiUrl: "",
    chatApiKey: "",
    embeddingApiUrl: "",
    embeddingApiKey: "",
    rerankApiUrl: "",
    rerankApiKey: "",
    chunkSize: 600,
    chunkOverlap: 150,
    topK: 4,
    systemPrompt: "You are an assistant that answers questions based on the provided SiYuan documents. Reply in Chinese by default and clearly state if the answer cannot be found in the documents.",
};

class RagStore {
    private readonly plugin: Plugin;
    private state: RagStorePayload = {docs: [], chunks: []};

    constructor(plugin: Plugin) {
        this.plugin = plugin;
    }

    async load(): Promise<void> {
        try {
            const saved = await this.plugin.loadData(STORAGE_RAG);
            if (saved && typeof saved === "object") {
                this.state = saved as RagStorePayload;
            }
        } catch (error) {
            console.warn("Failed to load RAG store", error);
            this.state = {docs: [], chunks: []};
        }
    }

    async save(): Promise<void> {
        await this.plugin.saveData(STORAGE_RAG, this.state);
    }

    getDocs(): RagDoc[] {
        return this.state.docs.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    }

    getChunks(): RagChunk[] {
        return this.state.chunks;
    }

    getDocById(id: string): RagDoc | undefined {
        return this.state.docs.find((doc) => doc.id === id);
    }

    replaceDoc(doc: RagDoc, chunks: RagChunk[]): void {
        this.state.docs = this.state.docs.filter((item) => item.id !== doc.id).concat({...doc, chunkCount: chunks.length});
        this.state.chunks = this.state.chunks.filter((item) => item.docId !== doc.id).concat(chunks);
    }

    removeAll(): void {
        this.state = {docs: [], chunks: []};
    }

    removeDoc(docId: string): void {
        this.state.docs = this.state.docs.filter((doc) => doc.id !== docId);
        this.state.chunks = this.state.chunks.filter((chunk) => chunk.docId !== docId);
    }

    getChunkCount(): number {
        return this.state.chunks.length;
    }
}

export default class SiyuanAiRagPlugin extends Plugin {
    private settings: PluginSettings = {...DEFAULT_SETTINGS};
    private store: RagStore = new RagStore(this);
    private chatMessages: ChatMessage[] = [];
    private chatHistory: Array<{role: "user" | "assistant"; content: string}> = [];
    private dockElement: HTMLElement | null = null;
    private messagesContainer: HTMLElement | null = null;
    private docsContainer: HTMLElement | null = null;
    private inputElement: HTMLTextAreaElement | null = null;
    private isProcessing = false;

    async onload(): Promise<void> {
        await this.restoreSettings();
        await this.store.load();
        this.addIcons(`
<symbol id="iconSparkles" viewBox="0 0 24 24">
    <path d="M9.5 3.5 8 8l-4.5 1.5L8 11l1.5 4.5L11 11l4.5-1.5L11 8 9.5 3.5zm9 3L17 10l-3.5 1.5L17 13l1.5 3.5L20 13l3.5-1.5L20 10l-1.5-3.5zm-4 9L13 18l-2.5.5L13 19l.5 2.5L15 19l2.5-.5L15 18l-.5-2.5z" fill="currentColor"/>
</symbol>
<symbol id="iconSettings" viewBox="0 0 24 24">
    <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.05 7.05 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 14.32 2h-3.64a.5.5 0 0 0-.5.42l-.36 2.54a7.12 7.12 0 0 0-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L3.28 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.68.22l2.39-.96c.5.38 1.05.7 1.63.94l.36 2.54c.04.25.25.42.5.42h3.64c.25 0 .46-.17.5-.42l.36-2.54c.58-.24 1.13-.56 1.63-.94l2.39.96c.25.12.54.02.68-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" fill="currentColor"/>
</symbol>
<symbol id="iconTrash" viewBox="0 0 24 24">
    <path d="M9 3a1 1 0 0 0-1 1v1H4.5a.5.5 0 0 0 0 1H5v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6h.5a.5.5 0 0 0 0-1H16V4a1 1 0 0 0-1-1H9zm1 2V4h4v1H10zm-2 2h10v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7zm3 2a.5.5 0 0 0-1 0v8a.5.5 0 0 0 1 0V9zm4 0a.5.5 0 0 0-1 0v8a.5.5 0 0 0 1 0V9z" fill="currentColor"/>
</symbol>`);
        this.initializeSettingsPanel();
        this.initializeDock();
        this.renderDock();
    }

    onunload(): void {
        this.dockElement = null;
        this.messagesContainer = null;
        this.docsContainer = null;
        this.inputElement = null;
    }

    private async restoreSettings(): Promise<void> {
        try {
            const savedSettings = await this.loadData(STORAGE_SETTINGS);
            if (savedSettings) {
                this.settings = {...DEFAULT_SETTINGS, ...savedSettings};
            }
        } catch (error) {
            console.warn("Unable to restore settings", error);
            this.settings = {...DEFAULT_SETTINGS};
        }
    }

    private initializeSettingsPanel(): void {
        const settingInputs: Record<keyof PluginSettings, HTMLInputElement> = {} as any;

        const createInput = (key: keyof PluginSettings, label: string, placeholder = "", type = "text") => {
            const input = document.createElement(key === "chunkSize" || key === "chunkOverlap" || key === "topK" ? "input" : "input");
            input.className = "b3-text-field fn__block";
            input.type = type;
            if (type === "number") {
                input.min = "0";
            }
            input.placeholder = placeholder;
            if (typeof this.settings[key] === "number") {
                input.value = String(this.settings[key]);
            } else {
                input.value = this.settings[key] as string;
            }
            settingInputs[key] = input;

            this.setting.addItem({
                title: label,
                direction: "column",
                createActionElement: () => input,
            });
        };

        this.setting = new Setting({
            confirmCallback: async () => {
                const nextSettings: PluginSettings = {...this.settings};
                (Object.keys(settingInputs) as Array<keyof PluginSettings>).forEach((key) => {
                    const input = settingInputs[key];
                    if (!input) {
                        return;
                    }
                    if (key === "chunkSize" || key === "chunkOverlap" || key === "topK") {
                        const value = Number(input.value);
                        nextSettings[key] = Number.isFinite(value) && value > 0 ? value : DEFAULT_SETTINGS[key];
                    } else {
                        nextSettings[key] = input.value.trim();
                    }
                });
                this.settings = nextSettings;
                await this.saveData(STORAGE_SETTINGS, this.settings);
                showMessage(this.i18n?.settingsSaved ?? "设置已保存", 3000, "success");
                this.renderDock();
            },
        });

        createInput("chatApiUrl", "ChatLLM API 地址", "https://api.openai.com/v1/chat/completions");
        createInput("chatApiKey", "ChatLLM API Key", "sk-...", "password");
        createInput("embeddingApiUrl", "Embedding API 地址", "https://api.openai.com/v1/embeddings");
        createInput("embeddingApiKey", "Embedding API Key", "sk-...", "password");
        createInput("rerankApiUrl", "Rerank API 地址 (可选)");
        createInput("rerankApiKey", "Rerank API Key (可选)", "", "password");
        createInput("chunkSize", "切分长度 (字符)", "600", "number");
        createInput("chunkOverlap", "切分重叠 (字符)", "150", "number");
        createInput("topK", "检索条数", "4", "number");
        createInput("systemPrompt", "系统提示词", DEFAULT_SETTINGS.systemPrompt);
    }

    private initializeDock(): void {
        this.addDock({
            config: {
                position: "RightTop",
                size: {width: 360, height: 0},
                icon: "iconSparkles",
                title: "AI 文档助手",
                hotkey: "⇧⌘Y",
            },
            data: {},
            type: DOCK_TYPE,
            init: (dock) => {
                this.dockElement = dock.element;
                this.renderDock();
            },
            destroy: () => {
                this.dockElement = null;
            },
        });
    }

    private renderDock(): void {
        if (!this.dockElement) {
            return;
        }
        this.dockElement.innerHTML = "";

        const container = document.createElement("div");
        container.className = "rag-plugin";

        const header = document.createElement("div");
        header.className = "rag-plugin__header";

        const titleWrapper = document.createElement("div");
        titleWrapper.className = "rag-plugin__title-block";
        const title = document.createElement("div");
        title.className = "rag-plugin__title";
        title.textContent = "文档对话";
        const subtitle = document.createElement("div");
        subtitle.className = "rag-plugin__subtitle";
        subtitle.textContent = this.store.getChunkCount() > 0 ? `${this.store.getChunkCount()} 个片段已索引` : "尚未索引任何文档";
        titleWrapper.append(title, subtitle);

        const actions = document.createElement("div");
        actions.className = "rag-plugin__actions";

        const indexButton = document.createElement("button");
        indexButton.type = "button";
        indexButton.className = "rag-plugin__btn";
        indexButton.textContent = this.isProcessing ? "索引中..." : "索引当前文档";
        indexButton.disabled = this.isProcessing;
        indexButton.addEventListener("click", () => {
            void this.handleIndexActiveDocument();
        });

        const clearButton = document.createElement("button");
        clearButton.type = "button";
        clearButton.className = "rag-plugin__btn rag-plugin__btn--secondary";
        clearButton.textContent = "清空库";
        clearButton.addEventListener("click", async () => {
            this.store.removeAll();
            await this.store.save();
            showMessage("已清空向量库", 2500, "info");
            this.renderDock();
        });

        const settingsButton = document.createElement("button");
        settingsButton.type = "button";
        settingsButton.className = "rag-plugin__icon-btn";
        settingsButton.innerHTML = "<svg class=\"rag-plugin__icon\"><use xlink:href=\"#iconSettings\"></use></svg>";
        settingsButton.addEventListener("click", () => {
            this.setting.open(this.displayName);
        });

        actions.append(indexButton, clearButton, settingsButton);
        header.append(titleWrapper, actions);
        container.append(header);

        const docsSection = document.createElement("div");
        docsSection.className = "rag-plugin__docs";
        const docsHeader = document.createElement("div");
        docsHeader.className = "rag-plugin__docs-header";
        docsHeader.textContent = "已索引文档";
        docsSection.append(docsHeader);

        const docsList = document.createElement("div");
        docsList.className = "rag-plugin__docs-list";
        const docs = this.store.getDocs();
        if (docs.length === 0) {
            const empty = document.createElement("div");
            empty.className = "rag-plugin__empty";
            empty.textContent = "暂无索引，请先在上方索引当前文档";
            docsList.append(empty);
        } else {
            docs.forEach((doc) => {
                const item = document.createElement("div");
                item.className = "rag-plugin__doc";

                const meta = document.createElement("div");
                meta.className = "rag-plugin__doc-meta";
                const name = document.createElement("div");
                name.className = "rag-plugin__doc-name";
                name.textContent = doc.title || doc.hPath || doc.id;
                const path = document.createElement("div");
                path.className = "rag-plugin__doc-path";
                path.textContent = doc.hPath;
                meta.append(name, path);

                const badge = document.createElement("span");
                badge.className = "rag-plugin__badge";
                badge.textContent = `${doc.chunkCount} 片段`;

                const remove = document.createElement("button");
                remove.type = "button";
                remove.className = "rag-plugin__icon-btn";
                remove.innerHTML = "<svg class=\"rag-plugin__icon\"><use xlink:href=\"#iconTrash\"></use></svg>";
                remove.addEventListener("click", async (event) => {
                    event.stopPropagation();
                    this.store.removeDoc(doc.id);
                    await this.store.save();
                    showMessage(`已移除 ${doc.title}`, 2500, "info");
                    this.renderDock();
                });

                item.append(meta, badge, remove);
                docsList.append(item);
            });
        }
        docsSection.append(docsList);
        container.append(docsSection);

        const messageWrapper = document.createElement("div");
        messageWrapper.className = "rag-plugin__messages";
        this.messagesContainer = messageWrapper;
        container.append(messageWrapper);

        const form = document.createElement("form");
        form.className = "rag-plugin__form";
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            if (!this.inputElement || this.isProcessing) {
                return;
            }
            const value = this.inputElement.value.trim();
            if (!value) {
                return;
            }
            this.inputElement.value = "";
            void this.handleQuestion(value);
        });

        const textarea = document.createElement("textarea");
        textarea.className = "rag-plugin__input";
        textarea.placeholder = "请输入您的问题，Enter 发送";
        textarea.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                form.requestSubmit();
            }
        });
        this.inputElement = textarea;

        const formActions = document.createElement("div");
        formActions.className = "rag-plugin__form-actions";
        const hint = document.createElement("span");
        hint.className = "rag-plugin__hint";
        hint.textContent = "Shift+Enter 换行";
        const submit = document.createElement("button");
        submit.type = "submit";
        submit.className = "rag-plugin__btn rag-plugin__btn--primary";
        submit.textContent = "发送";
        submit.disabled = this.isProcessing;
        formActions.append(hint, submit);

        form.append(textarea, formActions);
        container.append(form);

        this.dockElement.append(container);
        this.docsContainer = docsList;
        this.renderMessages();
    }

    private renderMessages(): void {
        if (!this.messagesContainer) {
            return;
        }
        this.messagesContainer.innerHTML = "";
        if (this.chatMessages.length === 0) {
            const placeholder = document.createElement("div");
            placeholder.className = "rag-plugin__empty";
            placeholder.textContent = "开始对话，AI 将基于已索引的文档回答问题";
            this.messagesContainer.append(placeholder);
            return;
        }

        this.chatMessages.forEach((message) => {
            const bubble = document.createElement("div");
            bubble.className = `rag-plugin__message rag-plugin__message--${message.role}`;
            const body = document.createElement("div");
            body.className = "rag-plugin__message-body";
            body.textContent = message.content;
            bubble.append(body);

            if (message.role === "assistant" && message.context && message.context.length > 0) {
                const contextWrapper = document.createElement("div");
                contextWrapper.className = "rag-plugin__context";
                const title = document.createElement("div");
                title.className = "rag-plugin__context-title";
                title.textContent = "参考片段";
                contextWrapper.append(title);

                message.context.forEach((ctx, index) => {
                    const ctxItem = document.createElement("div");
                    ctxItem.className = "rag-plugin__context-item";
                    const ctxHeader = document.createElement("div");
                    ctxHeader.className = "rag-plugin__context-header";
                    ctxHeader.textContent = `#${index + 1} · ${ctx.docTitle}`;
                    const ctxBody = document.createElement("div");
                    ctxBody.className = "rag-plugin__context-body";
                    ctxBody.textContent = ctx.content;
                    const score = document.createElement("div");
                    score.className = "rag-plugin__context-score";
                    score.textContent = `相关度 ${ctx.score.toFixed(3)}`;
                    ctxItem.append(ctxHeader, ctxBody, score);
                    contextWrapper.append(ctxItem);
                });
                bubble.append(contextWrapper);
            }
            this.messagesContainer?.append(bubble);
        });

        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    private async handleIndexActiveDocument(): Promise<void> {
        if (this.isProcessing) {
            return;
        }
        if (!this.settings.embeddingApiUrl) {
            showMessage("请先在设置中配置 Embedding API", 3500, "warning");
            return;
        }
        this.isProcessing = true;
        this.renderDock();
        try {
            const active = this.getActiveProtyle();
            if (!active?.id) {
                showMessage("未检测到打开的文档", 3000, "warning");
                return;
            }
            const docId = active.options?.blockId || active.options?.rootId || active.block?.rootID || active.id;
            if (!docId) {
                showMessage("无法获取文档 ID", 3000, "danger");
                return;
            }
            const exportData = await this.requestSiyuan<{hPath: string; content: string}>("/api/export/exportMdContent", {id: docId});
            const docTitle = this.extractDocTitle(exportData.hPath, exportData.content);
            const hash = await this.computeHash(exportData.content);
            const existing = this.store.getDocById(docId);
            if (existing && existing.hash === hash) {
                showMessage("文档内容未变化，跳过重新索引", 3000, "info");
                return;
            }
            const segments = this.splitContent(exportData.content);
            if (segments.length === 0) {
                showMessage("未能从文档中拆分出有效内容", 3000, "warning");
                return;
            }
            const embeddings = await this.fetchEmbeddings(segments.map((segment) => segment.content));
            if (embeddings.length !== segments.length) {
                throw new Error("Embedding 数量与分段数量不一致");
            }
            const chunks: RagChunk[] = segments.map((segment, index) => ({
                id: `${docId}-${Date.now()}-${index}`,
                docId,
                docTitle,
                hPath: exportData.hPath,
                content: segment.content,
                embedding: this.normalizeVector(embeddings[index]),
                createdAt: Date.now(),
            }));
            this.store.replaceDoc({
                id: docId,
                title: docTitle,
                hPath: exportData.hPath,
                hash,
                updatedAt: Date.now(),
                chunkCount: chunks.length,
            }, chunks);
            await this.store.save();
            showMessage(`已索引文档：${docTitle}`, 3000, "success");
            this.renderDock();
        } catch (error) {
            console.error(error);
            showMessage(`索引失败：${(error as Error).message}`, 4500, "danger");
        } finally {
            this.isProcessing = false;
            this.renderDock();
        }
    }

    private async handleQuestion(question: string): Promise<void> {
        if (this.isProcessing) {
            return;
        }
        if (!this.settings.chatApiUrl) {
            showMessage("请先在设置中配置 ChatLLM API", 3500, "warning");
            return;
        }
        if (!this.settings.embeddingApiUrl) {
            showMessage("请先在设置中配置 Embedding API", 3500, "warning");
            return;
        }
        if (this.store.getChunkCount() === 0) {
            showMessage("请先索引至少一个文档", 3500, "warning");
            return;
        }
        this.isProcessing = true;
        this.renderDock();
        try {
            this.chatMessages.push({role: "user", content: question});
            this.renderMessages();
            const contexts = await this.retrieveContext(question);
            const prompt = this.composePrompt(question, contexts);
            const messages = this.buildChatMessages(prompt);
            const answer = await this.invokeChatApi(messages, contexts);
            this.chatHistory.push({role: "user", content: question});
            this.chatHistory.push({role: "assistant", content: answer});
            this.chatMessages.push({role: "assistant", content: answer, context: contexts});
            this.renderMessages();
        } catch (error) {
            console.error(error);
            showMessage(`对话失败：${(error as Error).message}`, 4500, "danger");
        } finally {
            this.isProcessing = false;
            this.renderDock();
        }
    }

    private buildChatMessages(prompt: string): Array<{role: string; content: string}> {
        const messages: Array<{role: string; content: string}> = [];
        if (this.settings.systemPrompt) {
            messages.push({role: "system", content: this.settings.systemPrompt});
        }
        this.chatHistory.forEach((msg) => messages.push(msg));
        messages.push({role: "user", content: prompt});
        return messages;
    }

    private composePrompt(question: string, contexts: RetrievedContext[]): string {
        const contextText = contexts
            .map((context, index) => `【片段 ${index + 1}｜${context.docTitle}】\n${context.content}`)
            .join("\n\n");
        return `请根据以下来自思源笔记的片段回答问题。仅使用片段中的内容作答，如果信息不足请明确说明。\n\n${contextText}\n\n用户问题：${question}`;
    }

    private async retrieveContext(query: string): Promise<RetrievedContext[]> {
        const [embedding] = await this.fetchEmbeddings([query]);
        const normalized = this.normalizeVector(embedding);
        const scored = this.store.getChunks().map((chunk) => ({
            chunk,
            score: this.cosineSimilarity(normalized, chunk.embedding),
        }));
        scored.sort((a, b) => b.score - a.score);
        let top = scored.slice(0, Math.max(1, this.settings.topK));

        if (this.settings.rerankApiUrl) {
            try {
                const reranked = await this.invokeRerankApi(query, top.map((item) => item.chunk.content));
                if (reranked && reranked.length) {
                    const byIndex = reranked
                        .map((item) => ({
                            item: top[item.index] ?? null,
                            score: item.score,
                        }))
                        .filter((entry) => entry.item !== null) as Array<{item: typeof top[number]; score: number}>;
                    byIndex.sort((a, b) => b.score - a.score);
                    top = byIndex.map((entry) => ({chunk: entry.item.chunk, score: entry.score}));
                }
            } catch (error) {
                console.warn("Rerank API 调用失败，使用原始相似度", error);
            }
        }

        return top.map(({chunk, score}) => ({
            id: chunk.id,
            content: chunk.content,
            docTitle: chunk.docTitle,
            hPath: chunk.hPath,
            score,
        }));
    }

    private async fetchEmbeddings(texts: string[]): Promise<number[][]> {
        if (!this.settings.embeddingApiUrl) {
            throw new Error("Embedding API 未配置");
        }
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
        };
        if (this.settings.embeddingApiKey) {
            headers.Authorization = `Bearer ${this.settings.embeddingApiKey}`;
        }
        const response = await fetch(this.settings.embeddingApiUrl, {
            method: "POST",
            headers,
            body: JSON.stringify({input: texts}),
        });
        if (!response.ok) {
            throw new Error(`Embedding API 请求失败：${response.status} ${response.statusText}`);
        }
        const data = await response.json();
        if (Array.isArray(data)) {
            return data as number[][];
        }
        if (Array.isArray(data?.data)) {
            return data.data.map((item: any) => item.embedding || item.vector || item.values);
        }
        if (Array.isArray(data?.embeddings)) {
            return data.embeddings;
        }
        throw new Error("Embedding API 返回格式无效");
    }

    private async invokeChatApi(messages: Array<{role: string; content: string}>, contexts: RetrievedContext[]): Promise<string> {
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
        };
        if (this.settings.chatApiKey) {
            headers.Authorization = `Bearer ${this.settings.chatApiKey}`;
        }
        const payload: any = {
            messages,
            context: contexts.map((context) => ({
                id: context.id,
                content: context.content,
                docTitle: context.docTitle,
                hPath: context.hPath,
                score: context.score,
            })),
        };
        const response = await fetch(this.settings.chatApiUrl, {
            method: "POST",
            headers,
            body: JSON.stringify(payload),
        });
        if (!response.ok) {
            throw new Error(`Chat API 请求失败：${response.status} ${response.statusText}`);
        }
        const data = await response.json();
        if (typeof data === "string") {
            return data;
        }
        if (typeof data?.answer === "string") {
            return data.answer;
        }
        const firstChoice = data?.choices?.[0]?.message?.content;
        if (typeof firstChoice === "string") {
            return firstChoice;
        }
        if (typeof data?.output_text === "string") {
            return data.output_text;
        }
        throw new Error("Chat API 返回格式无效");
    }

    private async invokeRerankApi(query: string, documents: string[]): Promise<Array<{index: number; score: number}>> {
        if (!this.settings.rerankApiUrl) {
            return [];
        }
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
        };
        if (this.settings.rerankApiKey) {
            headers.Authorization = `Bearer ${this.settings.rerankApiKey}`;
        }
        const response = await fetch(this.settings.rerankApiUrl, {
            method: "POST",
            headers,
            body: JSON.stringify({query, documents}),
        });
        if (!response.ok) {
            throw new Error(`Rerank API 请求失败：${response.status} ${response.statusText}`);
        }
        const data = await response.json();
        if (Array.isArray(data)) {
            return data;
        }
        if (Array.isArray(data?.results)) {
            return data.results.map((item: any, index: number) => ({
                index: typeof item.index === "number" ? item.index : index,
                score: typeof item.score === "number" ? item.score : Number(item.relevance ?? 0),
            }));
        }
        throw new Error("Rerank API 返回格式无效");
    }

    private extractDocTitle(hPath: string, content: string): string {
        const cleaned = (hPath || "").split("/").filter(Boolean);
        if (cleaned.length > 0) {
            return cleaned[cleaned.length - 1];
        }
        const match = content.match(/^#\s+(.+)/m);
        if (match) {
            return match[1].trim();
        }
        return hPath || "未命名文档";
    }

    private splitContent(content: string): Array<{content: string}> {
        const normalized = content.replace(/\r\n/g, "\n").trim();
        if (!normalized) {
            return [];
        }
        const paragraphs = normalized.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
        const chunks: Array<{content: string}> = [];
        const chunkSize = Math.max(200, this.settings.chunkSize);
        const overlap = Math.min(Math.floor(chunkSize / 2), this.settings.chunkOverlap);
        let buffer = "";
        paragraphs.forEach((paragraph) => {
            const paragraphWithBreak = paragraph + "\n\n";
            if ((buffer + paragraphWithBreak).length <= chunkSize) {
                buffer += paragraphWithBreak;
            } else {
                if (buffer) {
                    chunks.push({content: buffer.trim()});
                }
                let slice = paragraphWithBreak;
                while (slice.length > chunkSize) {
                    const part = slice.slice(0, chunkSize);
                    chunks.push({content: part.trim()});
                    slice = slice.slice(chunkSize - overlap);
                }
                buffer = slice;
            }
        });
        if (buffer) {
            chunks.push({content: buffer.trim()});
        }
        return chunks;
    }

    private normalizeVector(vector: number[]): number[] {
        const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
        if (!norm || !Number.isFinite(norm)) {
            return vector.map(() => 0);
        }
        return vector.map((value) => value / norm);
    }

    private cosineSimilarity(a: number[], b: number[]): number {
        const length = Math.min(a.length, b.length);
        let dot = 0;
        for (let i = 0; i < length; i++) {
            dot += a[i] * b[i];
        }
        return dot;
    }

    private getActiveProtyle(): IProtyle | null {
        try {
            const editors = getAllEditor();
            if (Array.isArray(editors) && editors.length > 0) {
                const active = editors[0] as IProtyle;
                return active;
            }
        } catch (error) {
            console.warn("获取 Protyle 失败", error);
        }
        return null;
    }

    private async requestSiyuan<T>(url: string, payload: any): Promise<T> {
        return await new Promise((resolve, reject) => {
            fetchPost(url, payload, (response) => {
                if (response?.code === 0) {
                    resolve(response.data as T);
                } else {
                    reject(new Error(response?.msg || "未知错误"));
                }
            });
        });
    }

    private async computeHash(text: string): Promise<string> {
        const encoder = new TextEncoder();
        const data = encoder.encode(text);
        const digest = await crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, "0")).join("");
    }
}
