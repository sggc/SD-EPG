class UIHandler {
    constructor(core) {
        this.core = core;

        // 转换工具独立的频道数据
        this.converterChannels = [];

        // 频道编辑独立的频道数据（通过 ChannelConfig 管理）
        this.editorConfig = new ChannelConfig();

        // Logo自动匹配引擎
        this.logoMatcher = new LogoMatcher();

        // 频道自动分类器
        this.classifier = new ChannelClassifier();

        // 融合模式：累积的频道数据
        this.mergedChannels = [];

        // 撤销/恢复栈
        this._undoStack = [];
        this._redoStack = [];
        this._maxUndoSize = 50;

        // 频道列表：长按判定 + 多端拖拽（Pointer Events）
        this._press = null;
        this._dragAutoScrollRAF = null;
        this._dragTarget = null;
        this._longPressHintShown = false;

        this.elements = {
            // 转换工具元素
            dropArea: document.getElementById('dropArea'),
            fileInput: document.getElementById('fileInput'),
            selectFilesBtn: document.getElementById('selectFilesBtn'),
            fileList: document.getElementById('fileList'),
            converterParseFilesBtn: document.getElementById('converterParseFilesBtn'),
            converterUrlInput: document.getElementById('converterUrlInput'),
            converterFetchUrlBtn: document.getElementById('converterFetchUrlBtn'),
            converterUrlStatus: document.getElementById('converterUrlStatus'),
            textInput: document.getElementById('textInput'),
            parseTextBtn: document.getElementById('parseTextBtn'),
            deduplicate: document.getElementById('deduplicate'),
            outputFormat: document.getElementById('outputFormat'),
            fieldOrder: document.getElementById('fieldOrder'),
            customOrderContainer: document.getElementById('customOrderContainer'),
            customOrderFields: document.getElementById('customOrderFields'),
            epgUrl: document.getElementById('epgUrl'),
            outputText: document.getElementById('outputText'),
            copyBtn: document.getElementById('copyBtn'),
            downloadBtn: document.getElementById('downloadBtn'),
            convertBtn: document.getElementById('convertBtn'),
            clearBtn: document.getElementById('clearBtn'),

            // 频道编辑元素
            editorDropArea: document.getElementById('editorDropArea'),
            editorFileInput: document.getElementById('editorFileInput'),
            editorSelectFilesBtn: document.getElementById('editorSelectFilesBtn'),
            editorFileList: document.getElementById('editorFileList'),
            editorParseFilesBtn: document.getElementById('editorParseFilesBtn'),
            editorTextInput: document.getElementById('editorTextInput'),
            editorParseTextBtn: document.getElementById('editorParseTextBtn'),
            editorUrlInput: document.getElementById('editorUrlInput'),
            editorFetchUrlBtn: document.getElementById('editorFetchUrlBtn'),
            editorUrlStatus: document.getElementById('editorUrlStatus'),
            editorDeduplicate: document.getElementById('editorDeduplicate'),
            channelSearch: document.getElementById('channelSearch'),
            channelListHead: document.getElementById('channelListHead'),
            channelList: document.getElementById('channelList'),
            deleteSelectedBtn: document.getElementById('deleteSelectedBtn'),
            logoCheckResult: document.getElementById('logoCheckResult'),
            autoMatchLogoBtn: document.getElementById('autoMatchLogoBtn'),
            totalChannels: document.getElementById('totalChannels'),
            groupCount: document.getElementById('groupCount'),
            editorOutputFormat: document.getElementById('editorOutputFormat'),
            editorEpgUrl: document.getElementById('editorEpgUrl'),
            editorOutputText: document.getElementById('editorOutputText'),
            editorCopyBtn: document.getElementById('editorCopyBtn'),
            editorClearBtn: document.getElementById('editorClearBtn'),
            editorExportBtn: document.getElementById('editorExportBtn'),
            editorDownloadBtn: document.getElementById('editorDownloadBtn'),

            // 通用元素
            historyList: document.getElementById('historyList'),
            themePref: document.getElementById('themePref'),
            saveHistory: document.getElementById('saveHistory'),
            showNotifications: document.getElementById('showNotifications'),
            clearAllHistory: document.getElementById('clearAllHistory'),
            clearAllHistoryBtn: document.getElementById('clearAllHistoryBtn'),
            toast: document.getElementById('toast'),
            tabs: document.querySelectorAll('.tab'),
            tabContents: document.querySelectorAll('.tab-content')
        };
    }

    // ================================================================
    // 事件绑定
    // ================================================================

    initEventListeners() {
        // --- 转换工具事件 ---
        this.initConverterEvents();

        // --- 频道编辑事件 ---
        this.initEditorEvents();

        // --- 通用事件 ---
        this.initCommonEvents();

        this.applySettings();
    }

    initConverterEvents() {
        const el = this.elements;

        el.dropArea.addEventListener('dragover', (e) => { e.preventDefault(); el.dropArea.classList.add('highlight'); });
        el.dropArea.addEventListener('dragleave', () => el.dropArea.classList.remove('highlight'));
        el.dropArea.addEventListener('drop', (e) => {
            e.preventDefault(); el.dropArea.classList.remove('highlight');
            if (e.dataTransfer.files.length > 0) this.handleConverterFiles(e.dataTransfer.files);
        });
        if (el.selectFilesBtn) el.selectFilesBtn.addEventListener('click', (e) => { e.stopPropagation(); el.fileInput.click(); });
        el.dropArea.addEventListener('click', (e) => {
            if (e.target === el.dropArea || e.target.classList.contains('drop-icon') || e.target.tagName === 'P') el.fileInput.click();
        });
        el.fileInput.addEventListener('change', () => { if (el.fileInput.files.length > 0) this.handleConverterFiles(el.fileInput.files); });

        el.parseTextBtn.addEventListener('click', () => this.parseConverterText());
        el.converterParseFilesBtn.addEventListener('click', () => {
            if (!this._converterFiles || this._converterFiles.length === 0) { this.showToast('请先在上方选择文件', 'warning'); return; }
            this.parseConverterAllFiles(this._converterFiles);
        });
        el.converterFetchUrlBtn.addEventListener('click', () => this.fetchConverterUrl());
        el.converterUrlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.fetchConverterUrl(); });

        el.fieldOrder.addEventListener('change', () => {
            if (el.fieldOrder.value === 'custom') { el.customOrderContainer.classList.remove('hidden'); this.renderCustomOrderFields(); }
            else { el.customOrderContainer.classList.add('hidden'); }
        });

        el.copyBtn.addEventListener('click', () => { Utils.copyToClipboard(el.outputText.value); this.showToast('已复制到剪贴板', 'success'); });
        el.downloadBtn.addEventListener('click', () => this.downloadConverterResult());
        el.convertBtn.addEventListener('click', () => this.convertChannels());
        el.clearBtn.addEventListener('click', () => this.clearConverter());

        // 转换工具 EPG属性名选择
        const convEpgAttr = document.getElementById('epgAttr');
        const convEpgAttrCustom = document.getElementById('epgAttrCustomContainer');
        if (convEpgAttr) convEpgAttr.addEventListener('change', () => {
            convEpgAttrCustom.classList.toggle('hidden', convEpgAttr.value !== 'custom');
        });
    }

    initEditorEvents() {
        const el = this.elements;

        el.editorDropArea.addEventListener('dragover', (e) => { e.preventDefault(); el.editorDropArea.classList.add('highlight'); });
        el.editorDropArea.addEventListener('dragleave', () => el.editorDropArea.classList.remove('highlight'));
        el.editorDropArea.addEventListener('drop', (e) => {
            e.preventDefault(); el.editorDropArea.classList.remove('highlight');
            if (e.dataTransfer.files.length > 0) this.handleEditorFiles(e.dataTransfer.files);
        });
        if (el.editorSelectFilesBtn) el.editorSelectFilesBtn.addEventListener('click', (e) => { e.stopPropagation(); el.editorFileInput.click(); });
        el.editorDropArea.addEventListener('click', (e) => {
            if (e.target === el.editorDropArea || e.target.classList.contains('drop-icon') || e.target.tagName === 'P') el.editorFileInput.click();
        });
        el.editorFileInput.addEventListener('change', () => { if (el.editorFileInput.files.length > 0) this.handleEditorFiles(el.editorFileInput.files); });

        el.editorParseTextBtn.addEventListener('click', () => this.parseEditorText());
        el.editorParseFilesBtn.addEventListener('click', () => {
            if (!this._editorFiles || this._editorFiles.length === 0) { this.showToast('请先在上方选择文件', 'warning'); return; }
            this.parseEditorAllFiles(this._editorFiles);
        });
        el.editorFetchUrlBtn.addEventListener('click', () => this.fetchEditorUrl());
        el.editorUrlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.fetchEditorUrl(); });
        el.channelSearch.addEventListener('input', () => this.renderChannelList());
        // 长按进入拖拽后必须阻止浏览器把这次触摸接管为滚动。
        // pointermove 无法阻止滚动，touchmove 必须显式声明 passive:false。
        el.channelList.addEventListener('touchmove', (e) => {
            if (this._press && (this._press.state === 'armed' || this._press.state === 'dragging')) {
                e.preventDefault();
            }
        }, { passive: false });
        el.deleteSelectedBtn.addEventListener('click', () => this.deleteSelectedChannels());
        el.autoMatchLogoBtn.addEventListener('click', () => this.autoMatchLogo());

        // 添加频道按钮
        const addChannelBtn = document.getElementById('addChannelBtn');
        if (addChannelBtn) addChannelBtn.addEventListener('click', () => this.showAddChannelModal());

        // 自动分类按钮
        const autoClassifyBtn = document.getElementById('autoClassifyBtn');
        if (autoClassifyBtn) autoClassifyBtn.addEventListener('click', () => this.autoClassify());

        // 清除参数按钮
        const clearParamsBtn = document.getElementById('clearParamsBtn');
        if (clearParamsBtn) clearParamsBtn.addEventListener('click', () => this.showClearParamsModal());

        // 赋值按钮
        const assignFieldsBtn = document.getElementById('assignFieldsBtn');
        if (assignFieldsBtn) assignFieldsBtn.addEventListener('click', () => this.showAssignFieldsModal());

        // 清洗tvgname按钮
        const cleanTvgNameBtn = document.getElementById('cleanTvgNameBtn');
        if (cleanTvgNameBtn) cleanTvgNameBtn.addEventListener('click', () => this.cleanTvgName());

        // 回看配置按钮
        const catchupConfigBtn = document.getElementById('catchupConfigBtn');
        if (catchupConfigBtn) catchupConfigBtn.addEventListener('click', () => this.showCatchupConfigModal());

        const appendParamsBtn = document.getElementById('appendParamsBtn');
        if (appendParamsBtn) appendParamsBtn.addEventListener('click', () => this.showAppendParamsModal());

        const multicastConvertBtn = document.getElementById('multicastConvertBtn');
        if (multicastConvertBtn) multicastConvertBtn.addEventListener('click', () => this.showMulticastConvertModal());

        // 自定义分组按钮
        const customClassifyBtn = document.getElementById('customClassifyBtn');
        if (customClassifyBtn) customClassifyBtn.addEventListener('click', () => this.showCustomClassifyModal());

        // 排序按钮
        const sortChannelsBtn = document.getElementById('sortChannelsBtn');
        if (sortChannelsBtn) sortChannelsBtn.addEventListener('click', () => this.showSortModal());

        // 撤销/恢复按钮
        const undoBtn = document.getElementById('undoBtn');
        const redoBtn = document.getElementById('redoBtn');
        if (undoBtn) undoBtn.addEventListener('click', () => this.undo());
        if (redoBtn) redoBtn.addEventListener('click', () => this.redo());
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
            if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) { e.preventDefault(); this.redo(); }
        });

        // 本地省份选择 - 选择后立即刷新列表
        const localProvince = document.getElementById('localProvince');
        if (localProvince) localProvince.addEventListener('change', (e) => {
            this.classifier.setLocalProvince(e.target.value);
            this.renderChannelList();
        });

        el.editorCopyBtn.addEventListener('click', () => { Utils.copyToClipboard(el.editorOutputText.value); this.showToast('已复制到剪贴板', 'success'); });
        el.editorClearBtn.addEventListener('click', () => this.clearEditor());
        el.editorExportBtn.addEventListener('click', () => this.exportEditorResult());
        el.editorDownloadBtn.addEventListener('click', () => this.downloadEditorResult());

        // EPG属性名选择 - 自定义时显示输入框
        const epgAttrSelect = document.getElementById('editorEpgAttr');
        const epgAttrCustom = document.getElementById('editorEpgAttrCustom');
        if (epgAttrSelect) epgAttrSelect.addEventListener('change', () => {
            epgAttrCustom.classList.toggle('hidden', epgAttrSelect.value !== 'custom');
        });
    }

    initCommonEvents() {
        const el = this.elements;

        el.tabs.forEach(tab => { tab.addEventListener('click', () => this.switchTab(tab.getAttribute('data-tab'))); });
        el.themePref.addEventListener('change', () => { this.core.settings.theme = el.themePref.value; this.core.saveSettings(); this.applyTheme(); });
        el.saveHistory.addEventListener('change', () => { this.core.settings.saveHistory = el.saveHistory.checked; this.core.saveSettings(); });
        el.showNotifications.addEventListener('change', () => { this.core.settings.showNotifications = el.showNotifications.checked; this.core.saveSettings(); });
        el.clearAllHistory.addEventListener('click', () => { this.core.clearHistory(); this.renderHistory(); this.showToast('历史记录已清除', 'success'); });
        el.clearAllHistoryBtn.addEventListener('click', () => { this.core.clearHistory(); this.renderHistory(); this.showToast('历史记录已清除', 'success'); });
    }

    // ================================================================
    // 转换工具 - 文件处理
    // ================================================================

    handleConverterFiles(files) {
        this._converterFiles = Array.from(files);
        this.renderFileList(this._converterFiles, this.elements.fileList, () => this.parseConverterAllFiles(this._converterFiles), {
            inlineParseBtn: false,
            onFilesChanged: () => this.syncConverterParseFilesBtn()
        });
        this.syncConverterParseFilesBtn();
    }

    syncConverterParseFilesBtn() {
        const btn = this.elements.converterParseFilesBtn;
        if (!btn) return;
        const hasFiles = this._converterFiles && this._converterFiles.length > 0;
        btn.disabled = !hasFiles;
        btn.title = hasFiles ? `解析选中的 ${this._converterFiles.length} 个文件` : '先在上方选择文件';
    }

    parseConverterAllFiles(files) {
        if (files.length === 0) { this.showToast('没有选择文件', 'warning'); return; }
        this.showToast('开始解析文件...', 'success');

        let parsedChannels = [];
        let filesProcessed = 0;
        let sourceEpgUrl = '';
        let sourceEpgAttr = '';

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const ext = file.name.split('.').pop().toLowerCase();
                    const result = this.core.formatter.parseFileContent(e.target.result, ext);
                    parsedChannels = parsedChannels.concat(result.channels);
                    if (result.epgUrl && !sourceEpgUrl) { sourceEpgUrl = result.epgUrl; sourceEpgAttr = result.epgAttr; }
                    filesProcessed++;
                    if (filesProcessed === files.length) {
                        this.converterChannels = this.elements.deduplicate.checked ?
                            this.core.deduplicateChannels(parsedChannels) : parsedChannels;
                        // 保存原有EPG信息
                        this.sourceEpgUrl = sourceEpgUrl;
                        this.sourceEpgAttr = sourceEpgAttr;
                        // 如果原有EPG信息存在且用户未填，自动填入
                        if (sourceEpgUrl && !this.elements.epgUrl.value.trim()) {
                            this.elements.epgUrl.value = sourceEpgUrl;
                        }
                        this.showToast(`成功解析 ${filesProcessed} 个文件，共 ${this.converterChannels.length} 个频道`, 'success');
                    }
                } catch (error) {
                    filesProcessed++;
                    this.showToast(`解析文件 ${file.name} 时出错: ${error.message}`, 'error');
                }
            };
            reader.onerror = () => { filesProcessed++; this.showToast(`读取文件 ${file.name} 时出错`, 'error'); };
            reader.readAsText(file);
        });
    }

    parseConverterText() {
        const text = this.elements.textInput.value.trim();
        if (!text) { this.showToast('请输入文本内容', 'warning'); return; }

        try {
            const count = this.loadConverterChannels(text);
            this.showToast(`成功解析文本，共 ${count} 个频道`, 'success');
        } catch (error) {
            this.showToast(`解析文本时出错: ${error.message}`, 'error');
        }
    }

    /**
     * 从URL下载直播源并解析（转换工具）
     * 直连失败（跨域/超时）自动依次尝试公共CORS代理
     */
    async fetchConverterUrl() {
        const url = this.elements.converterUrlInput.value.trim();
        if (!url) { this.showToast('请输入直播源URL', 'warning'); return; }
        if (!/^https?:\/\//i.test(url)) { this.showToast('URL 需以 http:// 或 https:// 开头', 'warning'); return; }

        const btn = this.elements.converterFetchUrlBtn;
        const statusEl = this.elements.converterUrlStatus;
        const originalHtml = btn.innerHTML;
        const setStatus = (text) => { if (statusEl) statusEl.textContent = text || ''; };
        const setBusy = (busy, text) => {
            btn.disabled = busy;
            btn.innerHTML = busy ? `<span class="spinner"></span> ${text}` : originalHtml;
        };

        const candidates = [
            { label: '直连', url: url },
            { label: '代理1', url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url) },
            { label: '代理2', url: 'https://corsproxy.io/?url=' + encodeURIComponent(url) }
        ];

        let lastError = '';
        for (const cand of candidates) {
            setBusy(true, '下载中');
            setStatus(`⏳ 正在下载（${cand.label}）...`);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 20000);
            try {
                const resp = await fetch(cand.url, { redirect: 'follow', signal: controller.signal });
                clearTimeout(timer);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const text = await resp.text();
                if (!text.trim()) throw new Error('下载内容为空');
                setBusy(false, '');
                const count = this.loadConverterChannels(text);
                setStatus(`✅ ${cand.label}成功，解析 ${count} 个频道`);
                this.showToast(`成功下载解析 ${count} 个频道（${cand.label}）`, 'success');
                return;
            } catch (error) {
                clearTimeout(timer);
                lastError = error.name === 'AbortError' ? '超时(20秒)' : String(error.message || error);
                setStatus(`⚠️ ${cand.label}失败：${lastError}，尝试下一种方式...`);
            }
        }

        setBusy(false, '');
        const isFileProto = location.protocol === 'file:';
        const hint = isFileProto
            ? '本地 file:// 打开时浏览器限制直连，代理也失败了。可复制内容后用"粘贴文本"导入，或通过 http 服务打开页面'
            : '目标源限制跨域或网络不可达，可复制内容后用"粘贴文本"导入';
        setStatus(`❌ 下载失败：${lastError}。${hint}`);
        this.showToast('下载解析失败，详见输入框下方提示', 'error');
    }

    /**
     * 转换工具统一频道加载入口：解析文本 → 去重 → 存 converterChannels
     */
    loadConverterChannels(text) {
        const ext = this.core.formatter.detectFormat(text);
        const result = this.core.formatter.parseFileContent(text, ext);
        this.converterChannels = this.elements.deduplicate.checked ?
            this.core.deduplicateChannels(result.channels) : result.channels;
        this.sourceEpgUrl = result.epgUrl || '';
        this.sourceEpgAttr = result.epgAttr || '';
        if (result.epgUrl && !this.elements.epgUrl.value.trim()) {
            this.elements.epgUrl.value = result.epgUrl;
        }
        return this.converterChannels.length;
    }

    // ================================================================
    // 转换工具 - 转换输出
    // ================================================================

    convertChannels() {
        if (this.converterChannels.length === 0) { this.showToast('没有频道数据，请先解析文件', 'warning'); return; }

        const format = this.elements.outputFormat.value;
        const fieldOrder = this.getFieldOrder();
        const formatter = this.core.formatter;

        // EPG属性名
        const epgAttrSelect = document.getElementById('epgAttr');
        let epgAttr = epgAttrSelect ? epgAttrSelect.value : 'url-tvg';
        if (epgAttr === 'custom') {
            const customInput = document.getElementById('epgAttrCustom');
            epgAttr = customInput ? customInput.value.trim() : 'url-tvg';
            if (!epgAttr) epgAttr = 'url-tvg';
        }

        // EPG地址：用户自定义优先，没填则用原有的
        let epgUrl = this.elements.epgUrl.value.trim();
        if (!epgUrl && this.sourceEpgUrl) {
            epgUrl = this.sourceEpgUrl;
        }

        let result;

        try {
            switch (format) {
                case 'm3u': result = formatter.convertToM3U(this.converterChannels, fieldOrder, epgUrl, epgAttr); break;
                case 'txt': result = formatter.convertToTXT(this.converterChannels, fieldOrder); break;
                case 'csv': result = formatter.convertToCSV(this.converterChannels, fieldOrder); break;
                case 'json': result = formatter.convertToJSON(this.converterChannels, fieldOrder); break;
                case 'excel': formatter.convertToExcel(this.converterChannels, fieldOrder)
                    .then(ok => { this.showToast(ok ? 'Excel文件已生成' : 'Excel导出失败', ok ? 'success' : 'error'); })
                    .catch(err => { this.showToast(`Excel导出失败: ${err.message}`, 'error'); }); return;
                case 'xml': result = formatter.convertToXML(this.converterChannels, fieldOrder); break;
                default: result = '不支持的输出格式';
            }
            this.elements.outputText.value = result;
            this.core.addHistoryRecord(result, format);
            this.showToast('转换完成', 'success');
        } catch (error) {
            this.showToast(`转换时出错: ${error.message}`, 'error');
        }
    }

    clearConverter() {
        if (this.converterChannels.length > 0 && !confirm('确定要清空所有数据吗？')) return;
        this.elements.outputText.value = '';
        this.elements.textInput.value = '';
        // 重置文件输入
        const fileInput = document.getElementById('fileInput');
        if (fileInput) fileInput.value = '';
        this.converterChannels = [];
        // 清空源EPG信息
        this.sourceEpgUrl = '';
        this.sourceEpgAttr = '';
        // 清空文件列表显示
        const fileList = document.getElementById('fileList');
        if (fileList) fileList.innerHTML = '';
        this.showToast('已清空', 'success');
    }

    downloadConverterResult() {
        if (!this.elements.outputText.value) { this.showToast('没有内容可下载', 'warning'); return; }
        this.downloadText(this.elements.outputText.value, this.elements.outputFormat.value);
        this.showToast('文件已下载', 'success');
    }

    // ================================================================
    // 频道编辑 - 文件处理
    // ================================================================

    handleEditorFiles(files) {
        this._editorFiles = Array.from(files);
        this.renderFileList(this._editorFiles, this.elements.editorFileList, () => this.parseEditorAllFiles(this._editorFiles), {
            inlineParseBtn: false,
            onFilesChanged: () => this.syncEditorParseFilesBtn()
        });
        this.syncEditorParseFilesBtn();
    }

    syncEditorParseFilesBtn() {
        const btn = this.elements.editorParseFilesBtn;
        if (!btn) return;
        const hasFiles = this._editorFiles && this._editorFiles.length > 0;
        btn.disabled = !hasFiles;
        btn.title = hasFiles ? `解析选中的 ${this._editorFiles.length} 个文件` : '先在上方选择文件';
    }

    parseEditorAllFiles(files) {
        if (files.length === 0) { this.showToast('没有选择文件', 'warning'); return; }
        this.showToast('开始解析文件...', 'success');

        let parsedChannels = [];
        let filesProcessed = 0;
        let sourceEpgUrl = '';

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const ext = file.name.split('.').pop().toLowerCase();
                    const result = this.core.formatter.parseFileContent(e.target.result, ext);
                    parsedChannels = parsedChannels.concat(result.channels);
                    if (result.epgUrl && !sourceEpgUrl) sourceEpgUrl = result.epgUrl;
                    filesProcessed++;
                    if (filesProcessed === files.length) {
                        let channels = this.elements.editorDeduplicate.checked ?
                            this.core.deduplicateChannels(parsedChannels) : parsedChannels;

                        // 融合模式
                        channels = this.mergeChannels(channels);

                        this.editorConfig.setChannels(channels);
                        // 自动填入原有EPG
                        if (sourceEpgUrl && !this.elements.editorEpgUrl.value.trim()) {
                            this.elements.editorEpgUrl.value = sourceEpgUrl;
                        }
                        this.renderChannelList();
                        this.updateStats();
                        this.showToast(`成功解析 ${filesProcessed} 个文件，共 ${channels.length} 个频道`, 'success');
                    }
                } catch (error) {
                    filesProcessed++;
                    this.showToast(`解析文件 ${file.name} 时出错: ${error.message}`, 'error');
                }
            };
            reader.onerror = () => { filesProcessed++; this.showToast(`读取文件 ${file.name} 时出错`, 'error'); };
            reader.readAsText(file);
        });
    }

    parseEditorText() {
        const text = this.elements.editorTextInput.value.trim();
        if (!text) { this.showToast('请输入文本内容', 'warning'); return; }

        try {
            const count = this.loadEditorChannels(text);
            this.showToast(`成功解析文本，共 ${count} 个频道`, 'success');
        } catch (error) {
            this.showToast(`解析文本时出错: ${error.message}`, 'error');
        }
    }

    /**
     * 从URL下载直播源并解析
     * 直连失败（跨域/超时）自动依次尝试公共CORS代理，全部失败给出明确提示
     */
    async fetchEditorUrl() {
        const url = this.elements.editorUrlInput.value.trim();
        if (!url) { this.showToast('请输入直播源URL', 'warning'); return; }
        if (!/^https?:\/\//i.test(url)) { this.showToast('URL 需以 http:// 或 https:// 开头', 'warning'); return; }

        const btn = this.elements.editorFetchUrlBtn;
        const statusEl = this.elements.editorUrlStatus;
        const originalHtml = btn.innerHTML;
        const setStatus = (text) => { if (statusEl) statusEl.textContent = text || ''; };
        const setBusy = (busy, text) => {
            btn.disabled = busy;
            btn.innerHTML = busy ? `<span class="spinner"></span> ${text}` : originalHtml;
        };

        const candidates = [
            { label: '直连', url: url },
            { label: '代理1', url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url) },
            { label: '代理2', url: 'https://corsproxy.io/?url=' + encodeURIComponent(url) }
        ];

        let lastError = '';
        for (const cand of candidates) {
            setBusy(true, '下载中');
            setStatus(`⏳ 正在下载（${cand.label}）...`);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 20000);
            try {
                const resp = await fetch(cand.url, { redirect: 'follow', signal: controller.signal });
                clearTimeout(timer);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                const text = await resp.text();
                if (!text.trim()) throw new Error('下载内容为空');
                setBusy(false, '');
                const count = this.loadEditorChannels(text);
                setStatus(`✅ ${cand.label}成功，解析 ${count} 个频道`);
                this.showToast(`成功下载解析 ${count} 个频道（${cand.label}）`, 'success');
                return;
            } catch (error) {
                clearTimeout(timer);
                lastError = error.name === 'AbortError' ? '超时(20秒)' : String(error.message || error);
                setStatus(`⚠️ ${cand.label}失败：${lastError}，尝试下一种方式...`);
            }
        }

        setBusy(false, '');
        const isFileProto = location.protocol === 'file:';
        const hint = isFileProto
            ? '本地 file:// 打开时浏览器限制直连，代理也失败了。可复制内容后用"粘贴文本"导入，或通过 http 服务打开页面'
            : '目标源限制跨域或网络不可达，可复制内容后用"粘贴文本"导入';
        setStatus(`❌ 下载失败：${lastError}。${hint}`);
        this.showToast('下载解析失败，详见输入框下方提示', 'error');
    }

    /**
     * 编辑器统一频道加载入口：解析文本 → 去重 → 融合 → 渲染
     */
    loadEditorChannels(text) {
        const ext = this.core.formatter.detectFormat(text);
        const result = this.core.formatter.parseFileContent(text, ext);
        let channels = this.elements.editorDeduplicate.checked ?
            this.core.deduplicateChannels(result.channels) : result.channels;

        // 融合模式
        channels = this.mergeChannels(channels);

        this.editorConfig.setChannels(channels);
        // 自动填入原有EPG
        if (result.epgUrl && !this.elements.editorEpgUrl.value.trim()) {
            this.elements.editorEpgUrl.value = result.epgUrl;
        }
        this.renderChannelList();
        this.updateStats();
        return channels.length;
    }

    // ================================================================
    // 频道列表：长按判定 + 多端拖拽
    // idle → pending（按下等待）→ armed（长按成立）
    // armed → 抬起=编辑 / 移动超阈值=dragging（排序）
    // pending → 移动超阈值或收到 pointercancel=放弃（让浏览器正常滚动）
    // ================================================================

    _beginRowPress(e, row, realIndex, immediateDrag) {
        this._cancelRowPress();
        const press = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            lastX: e.clientX,
            lastY: e.clientY,
            row,
            realIndex,
            state: immediateDrag ? 'dragging' : 'pending',
            timer: null
        };
        this._press = press;
        // 鼠标不需要捕获指针：document 上的监听足够，且捕获会干扰原生拖选文字
        if (e.pointerType !== 'mouse') {
            try { row.setPointerCapture(e.pointerId); } catch (_) {}
        }

        press.onMove = (ev) => {
            if (this._press !== press || ev.pointerId !== press.pointerId) return;
            press.lastX = ev.clientX;
            press.lastY = ev.clientY;
            const dx = ev.clientX - press.startX;
            const dy = ev.clientY - press.startY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (press.state === 'pending') {
                // 长按还没成立就移动：判定为滚动，彻底放弃手势
                if (dist > 10) this._cancelRowPress();
                return;
            }
            if (press.state === 'armed') {
                // 长按成立后继续移动：转为拖拽
                if (dist > 8) this._enterDrag(press, ev);
                return;
            }
            if (press.state === 'dragging') {
                if (ev.cancelable) ev.preventDefault();
                this._updateDropTarget(ev.clientX, ev.clientY);
            }
        };
        press.onUp = (ev) => {
            if (this._press !== press || ev.pointerId !== press.pointerId) return;
            if (press.state === 'armed') {
                this._cancelRowPress();
                this.editChannel(realIndex);
            } else if (press.state === 'dragging') {
                this._finishDrag(press, ev.clientX, ev.clientY);
            } else {
                this._cancelRowPress();
            }
        };
        press.onCancel = () => { if (this._press === press) this._cancelRowPress(); };
        document.addEventListener('pointermove', press.onMove);
        document.addEventListener('pointerup', press.onUp);
        document.addEventListener('pointercancel', press.onCancel);

        if (immediateDrag) {
            this._enterDrag(press, e);
        } else {
            press.timer = setTimeout(() => {
                if (this._press !== press || press.state !== 'pending') return;
                press.state = 'armed';
                press.row.classList.add('longpress-armed');
                press.row.style.touchAction = 'none';
                if (navigator.vibrate) navigator.vibrate(12);
                if (!this._longPressHintShown) {
                    this._longPressHintShown = true;
                    this.showToast('松开编辑 · 拖动排序', 'info');
                }
            }, 450);
        }
    }

    _enterDrag(press, ev) {
        press.state = 'dragging';
        const selected = this.getSelectedChannelIndices();
        const groupDrag = selected.length > 1 && selected.includes(press.realIndex);
        press.sourceIndices = groupDrag ? [...selected].sort((a, b) => a - b) : [press.realIndex];
        const allRows = [...this.elements.channelList.querySelectorAll('tr.channel-row')];
        press.sourceRows = groupDrag
            ? allRows.filter(r => { const cb = r.querySelector('.channel-checkbox'); return cb && cb.checked; })
            : [press.row];
        press.sourceRows.forEach(r => r.classList.add('dragging'));
        press.row.classList.remove('longpress-armed');
        document.body.classList.add('dragging-channel');
        this._dragScrollContainer = this.elements.channelList.closest('.table-container');
        press.lastX = ev.clientX;
        press.lastY = ev.clientY;
        this._startDragAutoScroll(press);
        this._updateDropTarget(ev.clientX, ev.clientY);
    }

    _updateDropTarget(x, y) {
        const list = this.elements.channelList;
        list.querySelectorAll('tr.drag-over-top, tr.drag-over-bottom')
            .forEach(r => r.classList.remove('drag-over-top', 'drag-over-bottom'));
        const under = document.elementFromPoint(x, y);
        const targetRow = under && under.closest ? under.closest('tr.channel-row') : null;
        if (!targetRow || !list.contains(targetRow)) {
            this._dragTarget = null;
            return;
        }
        const rect = targetRow.getBoundingClientRect();
        const isBefore = y < rect.top + rect.height / 2;
        targetRow.classList.add(isBefore ? 'drag-over-top' : 'drag-over-bottom');
        this._dragTarget = { realIndex: Number(targetRow.dataset.realIndex), isBefore };
    }

    _startDragAutoScroll(press) {
        const step = () => {
            if (!this._press || this._press !== press || press.state !== 'dragging') return;
            const container = this._dragScrollContainer;
            if (container) {
                const rect = container.getBoundingClientRect();
                const y = press.lastY;
                const threshold = 60, maxSpeed = 15, minSpeed = 2;
                if (y >= rect.top && y <= rect.bottom) {
                    if (y < rect.top + threshold && container.scrollTop > 0) {
                        const ratio = ((rect.top + threshold) - y) / threshold;
                        container.scrollTop -= minSpeed + (maxSpeed - minSpeed) * ratio;
                    } else if (y > rect.bottom - threshold && container.scrollTop < container.scrollHeight - container.clientHeight) {
                        const ratio = (y - (rect.bottom - threshold)) / threshold;
                        container.scrollTop += minSpeed + (maxSpeed - minSpeed) * ratio;
                    }
                }
            }
            this._dragAutoScrollRAF = requestAnimationFrame(step);
        };
        this._dragAutoScrollRAF = requestAnimationFrame(step);
    }

    _finishDrag(press, x, y) {
        this._updateDropTarget(x, y);
        const target = this._dragTarget;
        const fromIndices = press.sourceIndices;
        this._cancelRowPress();
        if (!target || !fromIndices || fromIndices.length === 0) return;

        let toIndex = target.realIndex;
        const allChannels = this.editorConfig.getChannels();
        if (fromIndices.includes(toIndex)) return;
        if (target.isBefore) {
            const beforeCount = fromIndices.filter(i => i < toIndex).length;
            toIndex -= beforeCount;
        } else {
            const beforeCount = fromIndices.filter(i => i <= toIndex).length;
            toIndex -= (beforeCount - 1);
            if (toIndex > fromIndices.filter(i => i > toIndex).length + toIndex) {
                toIndex = fromIndices.filter(i => i > toIndex).length + toIndex;
            }
        }
        toIndex = Math.max(0, Math.min(toIndex, allChannels.length - fromIndices.length));
        if (fromIndices.length === 1 && fromIndices[0] === toIndex) return;
        this._saveSnapshot();
        if (fromIndices.length === 1) {
            this.editorConfig.moveChannel(fromIndices[0], toIndex);
        } else {
            this.editorConfig.moveChannels(fromIndices, toIndex);
        }
        this.renderChannelList();
        this.showToast(`已移动 ${fromIndices.length} 个频道`, 'success');
    }

    _cancelRowPress() {
        const press = this._press;
        if (!press) return;
        if (press.timer) { clearTimeout(press.timer); press.timer = null; }
        document.removeEventListener('pointermove', press.onMove);
        document.removeEventListener('pointerup', press.onUp);
        document.removeEventListener('pointercancel', press.onCancel);
        try {
            if (press.row.hasPointerCapture(press.pointerId)) press.row.releasePointerCapture(press.pointerId);
        } catch (_) {}
        press.row.classList.remove('longpress-armed');
        press.row.style.touchAction = '';
        this.elements.channelList.querySelectorAll('.dragging,.drag-over-top,.drag-over-bottom')
            .forEach(r => r.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom'));
        if (this._dragAutoScrollRAF) {
            cancelAnimationFrame(this._dragAutoScrollRAF);
            this._dragAutoScrollRAF = null;
        }
        document.body.classList.remove('dragging-channel');
        this._dragScrollContainer = null;
        this._dragTarget = null;
        this._press = null;
    }

    // ================================================================
    // 频道编辑 - 频道列表渲染
    // ================================================================

    renderChannelList() {
        const el = this.elements;
        // 记住展开状态
        const wasExpanded = this._channelListExpanded !== undefined ? this._channelListExpanded : true;
        el.channelList.innerHTML = '';
        el.channelListHead.innerHTML = '';
        const oldToggle = document.getElementById('toggleRowsBtn');
        if (oldToggle) oldToggle.remove();

        const channels = this.editorConfig.getChannels();

        if (channels.length === 0) {
            el.channelList.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-icon">📭</div><p class="empty-state-text">没有频道数据，请先加载直播源</p></div></td></tr>`;
            return;
        }

        const searchTerm = el.channelSearch.value.toLowerCase();
        let filteredChannels = searchTerm ? this.editorConfig.searchChannels(searchTerm) : channels;

        // 分类筛选
        const categoryFilter = this._categoryFilter || '';
        if (categoryFilter) {
            filteredChannels = filteredChannels.filter(ch => (ch.group || '未分组') === categoryFilter);
        }

        if (filteredChannels.length === 0) {
            el.channelList.innerHTML = `<tr><td colspan="8"><div class="empty-state"><div class="empty-state-icon">🔍</div><p class="empty-state-text">没有匹配的频道</p></div></td></tr>`;
            return;
        }

        const headerRow = document.createElement('tr');
        headerRow.innerHTML = `
            <th style="width:28px;"><input type="checkbox" id="selectAll" class="form-check-input" aria-label="全选" style="margin:0;"></th>
            <th style="width:32px;">#</th>
            <th style="width:55px;max-width:55px;">tvg-id</th>
            <th style="width:55px;max-width:55px;">tvg-name</th>
            <th style="width:32px;">Logo</th>
            <th style="width:80px;text-align:center;position:relative;cursor:pointer;user-select:none;" id="categoryFilterTh">
                <span>分类</span>
                <span id="categoryFilterIndicator" style="font-size:9px;color:var(--primary-color);margin-left:2px;">▼</span>
            </th>
            <th style="width:36px;text-align:center;">回看</th>
            <th style="width:80px;">频道名称</th>
            <th style="width:35%;">URL</th>
            <th style="width:78px;">操作</th>
        `;
        el.channelListHead.appendChild(headerRow);
        document.getElementById('selectAll')?.addEventListener('change', (e) => {
            document.querySelectorAll('.channel-checkbox').forEach(cb => { cb.checked = e.target.checked; });
        });

        // 分类筛选下拉
        const categoryTh = document.getElementById('categoryFilterTh');
        if (categoryTh) {
            categoryTh.addEventListener('click', (e) => {
                e.stopPropagation();
                this._showCategoryFilterDropdown(categoryTh, channels);
            });
        }
        // 更新筛选指示器
        const filterIndicator = document.getElementById('categoryFilterIndicator');
        if (filterIndicator) {
            filterIndicator.textContent = this._categoryFilter ? '▼*' : '▼';
            filterIndicator.style.color = this._categoryFilter ? 'var(--secondary-color)' : 'var(--primary-color)';
        }

        const MAX_VISIBLE = 5;
        const needCollapse = filteredChannels.length > MAX_VISIBLE;

        filteredChannels.forEach((channel, index) => {
            // 找到该频道在原始channels数组中的真实索引
            const realIndex = channels.indexOf(channel);
            const row = document.createElement('tr');
            row.className = 'channel-row';
            row.dataset.realIndex = realIndex;
            // 整行手势：短按不动无事发生，长按不动=编辑，长按后拖动=排序
            row.addEventListener('pointerdown', (e) => {
                if (e.target.closest('button, a, input, select, textarea, label, img')) return;
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                // 不要 preventDefault，否则鼠标拖选文字复制会失效。
                // 真正进入拖拽时会用 body.dragging-channel 关闭文本选择。
                this._beginRowPress(e, row, realIndex, false);
            });
            if (needCollapse && index >= MAX_VISIBLE) {
                row.classList.add('channel-row-hidden');
                row.style.display = wasExpanded ? '' : 'none';
            }

            // Checkbox
            const checkboxCell = document.createElement('td');
            checkboxCell.style.textAlign = 'center'; checkboxCell.style.padding = '4px';
            const cb = document.createElement('input');
            cb.type = 'checkbox'; cb.className = 'form-check-input channel-checkbox'; cb.dataset.index = realIndex;
            cb.style.margin = '0';
            cb.setAttribute('aria-label', `选择 ${channel.name}`);
            checkboxCell.appendChild(cb); row.appendChild(checkboxCell);

            // 序号
            const indexCell = document.createElement('td');
            indexCell.style.cssText = 'text-align:center;font-size:11px;color:var(--text-muted);padding:4px;';
            indexCell.textContent = realIndex + 1;
            row.appendChild(indexCell);

            // tvg-id
            const tvgIdCell = document.createElement('td');
            tvgIdCell.style.cssText = 'font-size:10px;color:var(--text-muted);max-width:55px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            tvgIdCell.textContent = channel.tvgId || '';
            tvgIdCell.title = channel.tvgId || '';
            row.appendChild(tvgIdCell);

            // tvg-name
            const tvgNameCell = document.createElement('td');
            tvgNameCell.style.cssText = 'font-size:10px;max-width:55px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            tvgNameCell.textContent = channel.tvgName || '';
            tvgNameCell.title = channel.tvgName || '';
            row.appendChild(tvgNameCell);

            // Logo
            const logoCell = document.createElement('td');
            logoCell.style.textAlign = 'center'; logoCell.style.padding = '2px';
            if (channel.logo) {
                const img = document.createElement('img');
                img.src = channel.logo; img.className = 'channel-logo'; img.alt = '';
                img.style.cursor = 'pointer';
                img.onerror = () => { img.style.display = 'none'; };
                img.addEventListener('click', (e) => { e.stopPropagation(); this._showLogoPreview(channel.logo); });
                logoCell.appendChild(img);
            }
            row.appendChild(logoCell);

            // 分类
            const groupCell = document.createElement('td');
            groupCell.style.cssText = 'max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;';
            const badge = document.createElement('span');
            badge.className = 'badge'; badge.textContent = channel.group || '未分组'; badge.style.cssText = 'font-size:9px;padding:2px 6px;letter-spacing:0;';
            groupCell.appendChild(badge); row.appendChild(groupCell);

            // 回看
            const catchupCell = document.createElement('td');
            catchupCell.style.textAlign = 'center';
            if (channel.catchup) {
                const catchupBadge = document.createElement('span');
                catchupBadge.className = 'badge';
                catchupBadge.style.background = channel.catchup === 'append' ? '#22c55e' : '#3b82f6';
                catchupBadge.style.color = '#fff'; catchupBadge.style.fontSize = '9px'; catchupBadge.style.padding = '1px 4px';
                catchupBadge.textContent = channel.catchup;
                catchupCell.appendChild(catchupBadge);
            }
            row.appendChild(catchupCell);

            // 频道名称
            const nameCell = document.createElement('td');
            nameCell.style.cssText = 'font-weight:500;font-size:12px;max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            nameCell.textContent = channel.name || '未命名';
            nameCell.title = channel.name || '';
            row.appendChild(nameCell);

            // URL
            const urlCell = document.createElement('td');
            urlCell.style.cssText = 'font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            if (channel.url) {
                const a = document.createElement('a');
                a.href = channel.url; a.textContent = channel.url;
                a.target = '_blank'; a.rel = 'noopener noreferrer'; urlCell.appendChild(a);
            }
            row.appendChild(urlCell);

            // 操作：⇅ 挪到最前，触屏上拖拽起点不再贴屏幕边缘
            const actionCell = document.createElement('td');
            actionCell.style.cssText = 'white-space:nowrap;text-align:center;padding:2px 2px;';
            const moveBtn = document.createElement('button');
            moveBtn.className = 'btn btn-outline btn-sm move-handle';
            moveBtn.textContent = '⇅';
            moveBtn.style.cssText = 'padding:2px 5px;font-size:11px;line-height:1;cursor:grab;margin-right:3px;';
            moveBtn.setAttribute('aria-label', `移动 ${channel.name}`);
            moveBtn.dataset.realIndex = realIndex;
            moveBtn.addEventListener('pointerdown', (e) => {
                if (e.pointerType === 'mouse') {
                    if (e.button !== 0) return;
                    e.preventDefault();
                }
                e.stopPropagation();
                this._beginRowPress(e, row, realIndex, true);
            });
            actionCell.appendChild(moveBtn);
            const editBtn = document.createElement('button');
            editBtn.className = 'btn btn-outline btn-sm'; editBtn.textContent = '✏'; editBtn.style.cssText = 'padding:2px 5px;font-size:11px;line-height:1;margin-right:3px;';
            editBtn.setAttribute('aria-label', `编辑 ${channel.name}`);
            editBtn.addEventListener('click', () => this.editChannel(realIndex));
            actionCell.appendChild(editBtn);
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'btn btn-danger btn-sm'; deleteBtn.textContent = '🗑'; deleteBtn.style.cssText = 'padding:2px 5px;font-size:11px;line-height:1;';
            deleteBtn.setAttribute('aria-label', `删除 ${channel.name}`);
            deleteBtn.addEventListener('click', () => this.deleteChannel(realIndex));
            actionCell.appendChild(deleteBtn);
            row.appendChild(actionCell);

            el.channelList.appendChild(row);
        });

        if (needCollapse) {
            const toggleBtn = document.createElement('button');
            toggleBtn.id = 'toggleRowsBtn'; toggleBtn.className = 'btn btn-outline btn-sm mt-10';
            toggleBtn.innerHTML = wasExpanded ? '收起' : `展开全部 (${filteredChannels.length} 条)`;
            toggleBtn.addEventListener('click', () => {
                this._channelListExpanded = !this._channelListExpanded;
                el.channelList.querySelectorAll('.channel-row-hidden').forEach(r => { r.style.display = this._channelListExpanded ? '' : 'none'; });
                toggleBtn.innerHTML = this._channelListExpanded ? '收起' : `展开全部 (${filteredChannels.length} 条)`;
            });
            el.channelList.parentElement.parentElement.appendChild(toggleBtn);
        }
    }

    showAddChannelModal() {
        const modal = document.createElement('div'); modal.className = 'modal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.innerHTML = `
            <h3 style="margin-bottom: 20px;">➕ 添加频道</h3>
            <div class="form-group"><label for="add-name" class="form-label">频道名称</label><input type="text" id="add-name" class="form-control" placeholder="请输入频道名称"></div>
            <div class="form-group"><label for="add-url" class="form-label">URL</label><input type="text" id="add-url" class="form-control" placeholder="请输入直播源URL"></div>
            <div class="form-group"><label for="add-tvgId" class="form-label">tvg-id</label><input type="text" id="add-tvgId" class="form-control" placeholder="可选"></div>
            <div class="form-group"><label for="add-tvgName" class="form-label">tvg-name</label><input type="text" id="add-tvgName" class="form-control" placeholder="可选"></div>
            <div class="form-group"><label for="add-logo" class="form-label">Logo URL</label><input type="text" id="add-logo" class="form-control" placeholder="可选"></div>
            <div class="form-group"><label for="add-group" class="form-label">分组</label><input type="text" id="add-group" class="form-control" placeholder="可选"></div>
            <div class="form-group"><label for="add-catchup" class="form-label">回看类型</label><select id="add-catchup" class="form-control"><option value="">无</option><option value="append">append</option><option value="default">default</option></select></div>
            <div class="form-group"><label for="add-catchupSource" class="form-label">catchup-source</label><input type="text" id="add-catchupSource" class="form-control" placeholder="可选"></div>
            <div class="form-group"><label for="add-catchupDays" class="form-label">catchup-days</label><input type="text" id="add-catchupDays" class="form-control" placeholder="可选"></div>
            <div class="modal-actions"><button id="cancel-add" class="btn btn-outline">取消</button><button id="save-add" class="btn btn-primary">保存</button></div>
        `;
        modal.appendChild(content); document.body.appendChild(modal);

        document.getElementById('save-add').addEventListener('click', () => {
            const name = document.getElementById('add-name').value.trim();
            const url = document.getElementById('add-url').value.trim();
            if (!name) { this.showToast('请输入频道名称', 'warning'); return; }
            if (!url) { this.showToast('请输入直播源URL', 'warning'); return; }
            this._saveSnapshot();
            this.editorConfig.addChannel({
                name: name,
                url: url,
                tvgId: document.getElementById('add-tvgId').value.trim(),
                tvgName: document.getElementById('add-tvgName').value.trim(),
                logo: document.getElementById('add-logo').value.trim(),
                group: document.getElementById('add-group').value.trim(),
                catchup: document.getElementById('add-catchup').value,
                catchupSource: document.getElementById('add-catchupSource').value.trim(),
                catchupDays: document.getElementById('add-catchupDays').value.trim()
            });
            document.body.removeChild(modal);
            this._channelListExpanded = true;
            this.renderChannelList(); this.updateStats();
            this.showToast('频道已添加到列表末尾', 'success');
        });
        document.getElementById('cancel-add').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
        modal.querySelector('input').focus();
    }

    editChannel(index) {
        const channel = this.editorConfig.getChannel(index);
        if (!channel) return;

        const modal = document.createElement('div'); modal.className = 'modal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.innerHTML = `
            <h3 style="margin-bottom: 20px;">✏️ 编辑频道</h3>
            <div class="form-group"><label for="edit-name" class="form-label">频道名称</label><input type="text" id="edit-name" class="form-control" value="${this.escapeHtml(channel.name || '')}"></div>
            <div class="form-group"><label for="edit-url" class="form-label">URL</label><input type="text" id="edit-url" class="form-control" value="${this.escapeHtml(channel.url || '')}"></div>
            <div class="form-group"><label for="edit-tvgId" class="form-label">tvg-id</label><input type="text" id="edit-tvgId" class="form-control" value="${this.escapeHtml(channel.tvgId || '')}"></div>
            <div class="form-group"><label for="edit-tvgName" class="form-label">tvg-name</label><input type="text" id="edit-tvgName" class="form-control" value="${this.escapeHtml(channel.tvgName || '')}"></div>
            <div class="form-group"><label for="edit-logo" class="form-label">Logo URL</label><input type="text" id="edit-logo" class="form-control" value="${this.escapeHtml(channel.logo || '')}"></div>
            <div class="form-group"><label for="edit-group" class="form-label">分组</label><input type="text" id="edit-group" class="form-control" value="${this.escapeHtml(channel.group || '')}"></div>
            <div class="form-group"><label for="edit-catchup" class="form-label">回看类型</label><select id="edit-catchup" class="form-control"><option value="">无</option><option value="append"${channel.catchup === 'append' ? ' selected' : ''}>append</option><option value="default"${channel.catchup === 'default' ? ' selected' : ''}>default</option></select></div>
            <div class="form-group"><label for="edit-catchupSource" class="form-label">catchup-source</label><input type="text" id="edit-catchupSource" class="form-control" value="${this.escapeHtml(channel.catchupSource || '')}"></div>
            <div class="form-group"><label for="edit-catchupDays" class="form-label">catchup-days</label><input type="text" id="edit-catchupDays" class="form-control" value="${this.escapeHtml(channel.catchupDays || '')}"></div>
            <div class="modal-actions"><button id="cancel-edit" class="btn btn-outline">取消</button><button id="save-edit" class="btn btn-primary">保存</button></div>
        `;
        modal.appendChild(content); document.body.appendChild(modal);

        document.getElementById('save-edit').addEventListener('click', () => {
            this._saveSnapshot();
            this.editorConfig.updateChannel(index, {
                name: document.getElementById('edit-name').value.trim(),
                url: document.getElementById('edit-url').value.trim(),
                tvgId: document.getElementById('edit-tvgId').value.trim(),
                tvgName: document.getElementById('edit-tvgName').value.trim(),
                logo: document.getElementById('edit-logo').value.trim(),
                group: document.getElementById('edit-group').value.trim(),
                catchup: document.getElementById('edit-catchup').value,
                catchupSource: document.getElementById('edit-catchupSource').value.trim(),
                catchupDays: document.getElementById('edit-catchupDays').value.trim()
            });
            document.body.removeChild(modal);
            this.renderChannelList(); this.updateStats();
            this.showToast('频道已更新', 'success');
        });
        document.getElementById('cancel-edit').addEventListener('click', () => { document.body.removeChild(modal); });
        // 修复：鼠标选中文字拖到弹窗外不会关闭弹窗
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
        modal.querySelector('input').focus();
    }

    deleteChannel(index) {
        const channel = this.editorConfig.getChannel(index);
        if (confirm(`确定要删除频道 "${channel.name}" 吗？`)) {
            this._saveSnapshot();
            this.editorConfig.deleteChannel(index);
            this._checkCategoryFilter();
            this.renderChannelList(); this.updateStats();
            this.showToast('频道已删除', 'success');
        }
    }

    deleteSelectedChannels() {
        const checkboxes = document.querySelectorAll('#channelList .channel-checkbox:checked');
        if (checkboxes.length === 0) { this.showToast('没有选中任何频道', 'warning'); return; }
        if (confirm(`确定要删除选中的 ${checkboxes.length} 个频道吗？`)) {
            const indices = Array.from(checkboxes).map(cb => parseInt(cb.dataset.index));
            this._saveSnapshot();
            this.editorConfig.deleteChannels(indices);
            this._checkCategoryFilter();
            this.renderChannelList(); this.updateStats();
            this.showToast(`已删除 ${indices.length} 个频道`, 'success');
        }
    }

    // 检查当前筛选分类是否还有频道，没有则自动取消筛选
    _checkCategoryFilter() {
        if (!this._categoryFilter) return;
        const channels = this.editorConfig.getChannels();
        const hasChannelInCategory = channels.some(ch => (ch.group || '未分组') === this._categoryFilter);
        if (!hasChannelInCategory) {
            this._categoryFilter = '';
        }
    }

    _saveSnapshot() {
        const snapshot = JSON.parse(JSON.stringify(this.editorConfig.getChannels()));
        this._undoStack.push(snapshot);
        if (this._undoStack.length > this._maxUndoSize) {
            this._undoStack.shift();
        }
        this._redoStack = [];
        this._updateUndoRedoButtons();
    }

    undo() {
        if (this._undoStack.length === 0) return;
        const current = JSON.parse(JSON.stringify(this.editorConfig.getChannels()));
        this._redoStack.push(current);
        const prev = this._undoStack.pop();
        this.editorConfig.setChannels(prev);
        this._checkCategoryFilter();
        this.renderChannelList();
        this.updateStats();
        this._updateUndoRedoButtons();
        this.showToast('已撤销', 'success');
    }

    redo() {
        if (this._redoStack.length === 0) return;
        const current = JSON.parse(JSON.stringify(this.editorConfig.getChannels()));
        this._undoStack.push(current);
        const next = this._redoStack.pop();
        this.editorConfig.setChannels(next);
        this._checkCategoryFilter();
        this.renderChannelList();
        this.updateStats();
        this._updateUndoRedoButtons();
        this.showToast('已恢复', 'success');
    }

    _updateUndoRedoButtons() {
        const undoBtn = document.getElementById('undoBtn');
        const redoBtn = document.getElementById('redoBtn');
        if (undoBtn) undoBtn.disabled = this._undoStack.length === 0;
        if (redoBtn) redoBtn.disabled = this._redoStack.length === 0;
    }

    // Logo放大预览
    _showLogoPreview(logoUrl) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:2000;display:flex;align-items:center;justify-content:center;cursor:pointer;';
        const img = document.createElement('img');
        img.src = logoUrl;
        img.style.cssText = 'max-width:300px;max-height:300px;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,0.4);background:#e8e8e8;padding:8px;';
        overlay.appendChild(img);
        overlay.addEventListener('click', () => overlay.remove());
        document.body.appendChild(overlay);
    }

    // ================================================================
    // 频道编辑 - 导出
    // ================================================================

    exportEditorResult() {
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) { this.showToast('没有频道数据', 'warning'); return; }

        const format = this.elements.editorOutputFormat.value;
        let epgUrl = this.elements.editorEpgUrl.value.trim();
        const formatter = this.core.formatter;

        // 获取EPG属性名
        const epgAttrSelect = document.getElementById('editorEpgAttr');
        let epgAttr = epgAttrSelect ? epgAttrSelect.value : 'url-tvg';
        if (epgAttr === 'custom') {
            const customInput = document.getElementById('editorEpgAttrCustom');
            epgAttr = customInput ? customInput.value.trim() : 'url-tvg';
            if (!epgAttr) epgAttr = 'url-tvg';
        }

        // 应用加速链接
        const processedChannels = this.applyAccelToChannels(channels);
        epgUrl = this.applyAccelToEpg(epgUrl);

        let result;

        try {
            switch (format) {
                case 'm3u': result = formatter.convertToM3U(processedChannels, ['name', 'url', 'logo', 'group'], epgUrl, epgAttr); break;
                case 'txt': result = formatter.convertToTXT(processedChannels, ['name', 'url']); break;
                case 'csv': result = formatter.convertToCSV(processedChannels, ['name', 'url', 'logo', 'group']); break;
                case 'json': result = formatter.convertToJSON(processedChannels, ['name', 'url', 'logo', 'group']); break;
                case 'xml': result = formatter.convertToXML(processedChannels, ['name', 'url', 'logo', 'group']); break;
                default: result = '不支持的输出格式';
            }
            this.elements.editorOutputText.value = result;
            this.core.addHistoryRecord(result, format);
            this.showToast('导出完成', 'success');
        } catch (error) {
            this.showToast(`导出时出错: ${error.message}`, 'error');
        }
    }

    clearEditor() {
        if (this.editorConfig.getCount() > 0 && !confirm('确定要清空所有数据吗？')) return;
        this.elements.editorOutputText.value = '';
        this.elements.editorTextInput.value = '';
        // 重置文件输入，允许重新选择相同文件
        const fileInput = document.getElementById('editorFileInput');
        if (fileInput) fileInput.value = '';
        // 清空融合缓存
        this.mergedChannels = [];
        // 清空源EPG信息
        this.sourceEpgUrl = '';
        this.sourceEpgAttr = '';
        // 清空文件列表显示
        const fileList = document.getElementById('editorFileList');
        if (fileList) fileList.innerHTML = '';
        this.editorConfig.clear();
        this.renderChannelList(); this.updateStats();
        this.showToast('已清空', 'success');
    }

    downloadEditorResult() {
        if (!this.elements.editorOutputText.value) { this.showToast('没有内容可下载，请先导出', 'warning'); return; }
        this.downloadText(this.elements.editorOutputText.value, this.elements.editorOutputFormat.value);
        this.showToast('文件已下载', 'success');
    }

    // ================================================================
    // 分类筛选下拉
    // ================================================================

    _showCategoryFilterDropdown(anchorEl, channels) {
        // 移除已有下拉
        const old = document.getElementById('categoryFilterDropdown');
        if (old) { old.remove(); return; }

        // 收集所有分类及计数
        const categoryMap = new Map();
        channels.forEach(ch => {
            const cat = ch.group || '未分组';
            categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
        });
        // 按数量降序排列
        const categories = [...categoryMap.entries()].sort((a, b) => b[1] - a[1]);

        const dropdown = document.createElement('div');
        dropdown.id = 'categoryFilterDropdown';
        dropdown.style.cssText = 'position:fixed;z-index:1000;background:var(--card-bg);border:1px solid var(--border-color);border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,0.15);max-height:300px;overflow-y:auto;min-width:120px;padding:4px 0;';

        // 全部选项
        const allItem = document.createElement('div');
        allItem.style.cssText = 'padding:5px 12px;cursor:pointer;font-size:12px;white-space:nowrap;' + (!this._categoryFilter ? 'background:var(--primary-color);color:#fff;font-weight:bold;' : '');
        allItem.textContent = `全部 (${channels.length})`;
        allItem.addEventListener('click', () => { this._categoryFilter = ''; dropdown.remove(); this.renderChannelList(); });
        dropdown.appendChild(allItem);

        categories.forEach(([cat, count]) => {
            const item = document.createElement('div');
            item.style.cssText = 'padding:5px 12px;cursor:pointer;font-size:12px;white-space:nowrap;' + (this._categoryFilter === cat ? 'background:var(--primary-color);color:#fff;font-weight:bold;' : '');
            item.textContent = `${cat} (${count})`;
            item.addEventListener('mouseenter', () => { if (this._categoryFilter !== cat) item.style.background = 'var(--border-color)'; });
            item.addEventListener('mouseleave', () => { if (this._categoryFilter !== cat) item.style.background = ''; });
            item.addEventListener('click', () => { this._categoryFilter = cat; dropdown.remove(); this.renderChannelList(); });
            dropdown.appendChild(item);
        });

        // 定位
        const rect = anchorEl.getBoundingClientRect();
        dropdown.style.left = rect.left + 'px';
        dropdown.style.top = (rect.bottom + 2) + 'px';
        document.body.appendChild(dropdown);

        // 点击外部关闭
        const closeHandler = (e) => {
            if (!dropdown.contains(e.target) && e.target !== anchorEl) {
                dropdown.remove();
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler), 0);
    }

    // ================================================================
    // 通用 UI 方法
    // ================================================================

    renderFileList(files, container, onParse, options = {}) {
        const { inlineParseBtn = true, onFilesChanged = null } = options;
        container.innerHTML = '';
        if (files.length === 0) {
            container.innerHTML = '<p class="text-muted">没有选择文件</p>';
            if (onFilesChanged) onFilesChanged();
            return;
        }

        const list = document.createElement('ul'); list.className = 'file-list';
        files.forEach((file, index) => {
            const item = document.createElement('li'); item.className = 'flex flex-between';
            const fileInfo = document.createElement('div'); fileInfo.className = 'file-info';
            const fileIcon = document.createElement('span'); fileIcon.className = 'file-icon'; fileIcon.textContent = this.getFileIcon(file.name);
            const fileDetails = document.createElement('div');
            const fileName = document.createElement('div'); fileName.className = 'file-name'; fileName.textContent = file.name;
            const fileSize = document.createElement('div'); fileSize.className = 'file-size'; fileSize.textContent = Utils.formatFileSize(file.size);
            fileDetails.appendChild(fileName); fileDetails.appendChild(fileSize);
            fileInfo.appendChild(fileIcon); fileInfo.appendChild(fileDetails);
            const removeBtn = document.createElement('button'); removeBtn.className = 'btn btn-danger btn-sm'; removeBtn.innerHTML = '✕'; removeBtn.setAttribute('aria-label', '移除文件');
            removeBtn.addEventListener('click', (e) => { e.stopPropagation(); files.splice(index, 1); this.renderFileList(files, container, onParse, options); });
            item.appendChild(fileInfo); item.appendChild(removeBtn); list.appendChild(item);
        });
        container.appendChild(list);

        if (inlineParseBtn) {
            const parseBtn = document.createElement('button'); parseBtn.className = 'btn btn-secondary mt-15'; parseBtn.innerHTML = '📥 解析文件';
            parseBtn.addEventListener('click', onParse); container.appendChild(parseBtn);
        }
        if (onFilesChanged) onFilesChanged();
    }

    getFileIcon(filename) {
        const ext = filename.split('.').pop().toLowerCase();
        return { 'm3u': '🎵', 'm3u8': '🎵', 'txt': '📄', 'csv': '📊', 'json': '📋', 'xml': '📰' }[ext] || '📁';
    }

    truncateText(text, maxLength) {
        if (!text) return '';
        return text.length <= maxLength ? text : text.substring(0, maxLength) + '...';
    }

    escapeHtml(text) {
        const div = document.createElement('div'); div.textContent = text; return div.innerHTML;
    }

    downloadText(text, format) {
        const mimeMap = { 'm3u': 'audio/x-mpegurl', 'txt': 'text/plain', 'csv': 'text/csv', 'json': 'application/json', 'xml': 'application/xml' };
        const extMap = { 'm3u': 'm3u', 'txt': 'txt', 'csv': 'csv', 'json': 'json', 'xml': 'xml' };
        const mimeType = mimeMap[format] || 'text/plain';
        const extension = extMap[format] || 'txt';
        const blob = new Blob([text], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `频道列表_${new Date().toISOString().slice(0,10)}.${extension}`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
    }

    // ================================================================
    // 转换工具 - 字段顺序
    // ================================================================

    getFieldOrder() {
        switch (this.elements.fieldOrder.value) {
            case 'default': return ['name', 'url', 'logo', 'group'];
            case 'groupFirst': return ['group', 'name', 'url', 'logo'];
            case 'urlFirst': return ['url', 'name', 'logo', 'group'];
            case 'logoFirst': return ['logo', 'name', 'url', 'group'];
            case 'custom': return this.getCustomFieldOrder();
            default: return ['name', 'url', 'logo', 'group'];
        }
    }

    getCustomFieldOrder() {
        const fields = [];
        this.elements.customOrderFields.querySelectorAll('.chip').forEach(chip => {
            const field = chip.dataset.field;
            const checkbox = document.getElementById(`field-${field}`);
            if (checkbox && checkbox.checked) fields.push(field);
        });
        return fields.length > 0 ? fields : ['name', 'url', 'logo', 'group'];
    }

    renderCustomOrderFields() {
        this.elements.customOrderFields.innerHTML = '';
        const fieldLabels = { 'name': '名称', 'url': 'URL', 'logo': 'Logo', 'group': '分组' };
        ['name', 'url', 'logo', 'group'].forEach(field => {
            const chip = document.createElement('span'); chip.className = 'chip'; chip.textContent = fieldLabels[field]; chip.dataset.field = field; chip.draggable = true;
            chip.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', field); chip.classList.add('dragging'); });
            chip.addEventListener('dragend', () => { chip.classList.remove('dragging'); });
            this.elements.customOrderFields.appendChild(chip);
        });
        this.elements.customOrderFields.addEventListener('dragover', (e) => {
            e.preventDefault();
            const dragging = document.querySelector('.chip.dragging');
            const afterElement = this.getDragAfterElement(this.elements.customOrderFields, e.clientY);
            if (afterElement == null) this.elements.customOrderFields.appendChild(dragging);
            else this.elements.customOrderFields.insertBefore(dragging, afterElement);
        });
    }

    getDragAfterElement(container, y) {
        return [...container.querySelectorAll('.chip:not(.dragging)')].reduce((closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            return (offset < 0 && offset > closest.offset) ? { offset, element: child } : closest;
        }, { offset: Number.NEGATIVE_INFINITY }).element;
    }

    // ================================================================
    // Tab 切换 / 统计
    // ================================================================

    switchTab(tabId) {
        this.elements.tabs.forEach(tab => {
            const isActive = tab.getAttribute('data-tab') === tabId;
            tab.classList.toggle('active', isActive); tab.setAttribute('aria-selected', isActive);
        });
        this.elements.tabContents.forEach(content => {
            const isActive = content.id === tabId;
            content.classList.toggle('active', isActive); content.hidden = !isActive;
        });
        if (tabId === 'channelEditor') { this.renderChannelList(); this.updateStats(); }
        if (tabId === 'history') { this.renderHistory(); }
    }

    updateStats() {
        const channels = this.editorConfig.getChannels();
        this.elements.totalChannels.textContent = channels.length;
        this.elements.groupCount.textContent = this.editorConfig.getGroups().length;
    }

    initChart() {}

    // ================================================================
    // 回看源配置
    // ================================================================

    clearCatchupAll() {
        if (this.editorConfig.getCount() === 0) { this.showToast('没有频道数据', 'warning'); return; }
        if (!confirm('确定要清除所有频道的回看源配置吗？')) return;
        this._saveSnapshot();
        this.editorConfig.clearCatchupAll();
        this.renderChannelList();
        this.showToast('已清除所有回看源配置', 'success');
    }

    // ================================================================
    // Logo 检测
    // ================================================================

    checkLogos() {
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) { this.showToast('没有频道数据', 'warning'); return; }

        const resultEl = this.elements.logoCheckResult;
        resultEl.classList.remove('hidden');
        resultEl.innerHTML = '🔍 正在检测Logo...';

        const logoUrls = this.editorConfig.getAllLogoUrls();
        let checked = 0, failed = 0, noLogo = 0;
        const total = channels.length;

        // 统计没有logo的频道
        channels.forEach(ch => { if (!ch.logo) noLogo++; });

        if (logoUrls.length === 0) {
            resultEl.innerHTML = `<span style="color: var(--text-muted);">所有频道均无Logo配置</span>`;
            return;
        }

        // 批量检测去重后的logo URL
        const urlStatus = {};
        let pending = logoUrls.length;

        logoUrls.forEach(url => {
            const img = new Image();
            img.onload = () => { urlStatus[url] = true; pending--; if (pending === 0) this.renderLogoResult(urlStatus, noLogo, total); };
            img.onerror = () => { urlStatus[url] = false; pending--; if (pending === 0) this.renderLogoResult(urlStatus, noLogo, total); };
            setTimeout(() => { if (urlStatus[url] === undefined) { urlStatus[url] = false; pending--; if (pending === 0) this.renderLogoResult(urlStatus, noLogo, total); } }, 5000);
            img.src = url;
        });
    }

    renderLogoResult(urlStatus, noLogo, total) {
        const failedUrls = Object.entries(urlStatus).filter(([_, ok]) => !ok);
        const okCount = Object.values(urlStatus).filter(v => v).length;
        const failCount = failedUrls.length;

        let html = `<span style="color: #22c55e;">✅ ${okCount} 个Logo正常</span>`;
        if (failCount > 0) html += ` <span style="color: #ef4444;">❌ ${failCount} 个Logo失效</span>`;
        if (noLogo > 0) html += ` <span style="color: var(--text-muted);">⚠️ ${noLogo} 个频道无Logo</span>`;

        if (failCount > 0) {
            html += `<br><details style="margin-top:4px;"><summary style="cursor:pointer;color:#ef4444;">查看失效Logo列表</summary><div style="margin-top:4px;">`;
            failedUrls.forEach(([url]) => { html += `<div style="color:var(--text-muted);word-break:break-all;">${this.escapeHtml(url)}</div>`; });
            html += `</div></details>`;
        }

        this.elements.logoCheckResult.innerHTML = html;
    }

    // ================================================================
    // Logo 自动匹配
    // ================================================================

    autoMatchLogo() {
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) { this.showToast('没有频道数据', 'warning'); return; }

        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;';
        const dialog = document.createElement('div');
        dialog.style.cssText = 'background:var(--card-bg);border-radius:12px;padding:24px;min-width:400px;box-shadow:0 8px 32px rgba(0,0,0,0.3);';

        const selCount = this.getSelectedChannelIndices().length;
        dialog.innerHTML = `
            <h3 style="margin:0 0 16px 0;font-size:16px;">🎯 匹配Logo</h3>
            <div style="margin-bottom:14px;">
                <label style="font-size:12px;color:var(--text-muted);display:block;margin-bottom:4px;">图标库地址（替换默认logo基础路径）</label>
                <input type="text" id="logoBasePathInput" class="form-control" style="width:100%;padding:4px 8px;font-size:12px;"
                    value="${this.logoMatcher.logoBasePath}" placeholder="https://raw.githubusercontent.com/sggc/SDU-IPTV-PRO/main/logo/">
                <div style="font-size:10px;color:var(--text-muted);margin-top:2px;">默认: https://raw.githubusercontent.com/sggc/SDU-IPTV-PRO/main/logo/</div>
            </div>
            <div style="margin-bottom:14px;">
                <label style="font-size:12px;color:var(--text-muted);display:block;margin-bottom:4px;">加速前缀（可选，拼在图标库地址前面）</label>
                <input type="text" id="logoAccelPrefix" class="form-control" style="width:100%;padding:4px 8px;font-size:12px;"
                    value="https://gh-proxy.org/" placeholder="如 https://gh-proxy.org/">
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button id="matchAllBtn" class="btn btn-primary btn-sm">匹配所有</button>
                <button id="matchMissingBtn" class="btn btn-primary btn-sm">只匹配没有的</button>
                <button id="matchCancelBtn" class="btn btn-outline btn-sm">取消</button>
            </div>

            <hr style="border:none;border-top:1px solid var(--border-color);margin:16px 0 12px;">
            <div style="margin-bottom:10px;">
                <label style="font-size:12px;color:var(--text-muted);display:block;margin-bottom:4px;">批量设置为同一个 Logo 地址</label>
                <input type="text" id="batchLogoUrl" class="form-control" style="width:100%;padding:4px 8px;font-size:12px;"
                    placeholder="完整 URL，或图标库内的文件名（如 CCTV1.png）">
                <div style="font-size:10px;color:var(--text-muted);margin-top:2px;">
                    填文件名会自动拼上面的图标库地址；留空表示清除 Logo。
                </div>
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button id="batchApplySelectedBtn" class="btn btn-primary btn-sm"${selCount ? '' : ' disabled'}>
                    应用到选中${selCount ? `（${selCount}）` : ''}
                </button>
                <button id="batchApplyAllBtn" class="btn btn-outline btn-sm">应用到全部</button>
            </div>
        `;
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        const close = () => overlay.remove();
        dialog.querySelector('#matchCancelBtn').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

        const doMatch = (overwrite) => {
            const basePathInput = dialog.querySelector('#logoBasePathInput').value.trim();
            const accelInput = dialog.querySelector('#logoAccelPrefix').value.trim();
            this.logoMatcher.logoBasePath = basePathInput || 'https://raw.githubusercontent.com/sggc/SDU-IPTV-PRO/main/logo/';
            this.logoMatcher._accelPrefix = accelInput;
            close();

            const { matched, results } = this.logoMatcher.matchAll(channels, overwrite);
            if (matched === 0) { this.showToast('没有匹配到任何Logo', 'warning'); return; }
            this._saveSnapshot();
            results.forEach(r => {
                this.editorConfig.setLogo(r.index, r.logo);
            });
            this.renderChannelList();
            this.showToast(`已为 ${matched} 个频道自动匹配Logo`, 'success');
        };

        dialog.querySelector('#matchAllBtn').addEventListener('click', () => doMatch(true));
        dialog.querySelector('#matchMissingBtn').addEventListener('click', () => doMatch(false));

        // ---------------- 批量设置为同一 Logo 地址 ----------------
        const doBatch = (mode) => {
            const urlRaw = dialog.querySelector('#batchLogoUrl').value.trim();
            const basePathInput = dialog.querySelector('#logoBasePathInput').value.trim();
            const accelInput = dialog.querySelector('#logoAccelPrefix').value.trim();
            const base = (accelInput || '') + (basePathInput || 'https://raw.githubusercontent.com/sggc/SDU-IPTV-PRO/main/logo/');

            let url = urlRaw;
            // 只填了文件名/相对路径时，按图标库地址补全
            if (url && !/^(https?:)?\/\//i.test(url) && !/^data:/i.test(url)) {
                url = base + url.replace(/^\/+/, '');
            }

            const idxs = mode === 'selected' ? this.getSelectedChannelIndices() : channels.map((_, i) => i);
            if (idxs.length === 0) { this.showToast('请先在频道列表中勾选', 'warning'); return; }
            if (!url && !confirm(`未填写地址，将清除这 ${idxs.length} 个频道的 Logo，确定继续？`)) return;

            this._saveSnapshot();
            idxs.forEach(i => this.editorConfig.setLogo(i, url));
            this.renderChannelList();
            this.updateStats();
            this.showToast(
                url ? `已为 ${idxs.length} 个频道设置统一 Logo` : `已清除 ${idxs.length} 个频道的 Logo`,
                'success'
            );
            close();
        };
        dialog.querySelector('#batchApplySelectedBtn').addEventListener('click', () => doBatch('selected'));
        dialog.querySelector('#batchApplyAllBtn').addEventListener('click', () => doBatch('all'));
    }

    // ================================================================
    // 去除所有Logo
    // ================================================================

    // ================================================================
    // 清除参数（扩展版，支持清除各种参数）
    // ================================================================

    showClearParamsModal() {
        if (document.getElementById('clearParamsModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'clearParamsModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '480px'; content.style.maxHeight = '75vh'; content.style.overflowY = 'auto';

        const channels = this.editorConfig.getChannels();
        const selectedIndices = this.getSelectedChannelIndices();
        const targetIndices = selectedIndices.length > 0 ? selectedIndices : channels.map((_, i) => i);
        const targetLabel = selectedIndices.length > 0 ? `选中的 ${selectedIndices.length} 个频道` : `全部 ${channels.length} 个频道`;

        // 固定参数定义
        const paramDefs = [
            { key: 'tvgId', label: 'tvg-id' },
            { key: 'tvgName', label: 'tvg-name' },
            { key: 'logo', label: 'tvg-logo (Logo)' },
            { key: 'group', label: 'group-title (分类)' },
            { key: 'catchup', label: 'catchup (回看类型)' },
            { key: 'catchupSource', label: 'catchup-source' },
            { key: 'catchupDays', label: 'catchup-days' }
        ].map(p => ({ ...p, count: targetIndices.filter(idx => channels[idx][p.key]).length }));

        // 动态扫描目标频道中 extraAttrs 的所有自定义属性（如 tvg-rec、user-agent 等）
        const extraKeyCount = {};
        targetIndices.forEach(idx => {
            const ex = channels[idx].extraAttrs || {};
            Object.keys(ex).forEach(k => {
                if (ex[k]) extraKeyCount[k] = (extraKeyCount[k] || 0) + 1;
            });
        });
        const extraDefs = Object.keys(extraKeyCount).sort().map(k => ({ key: 'extra:' + k, label: k, count: extraKeyCount[k] }));

        // URL 查询/锚点参数（?xxx 或 #xxx 之后的部分）
        const urlParamCount = targetIndices.filter(idx => /[?#]/.test(channels[idx].url || '')).length;
        const urlDefs = urlParamCount > 0 ? [{ key: 'urlparam', label: 'URL 查询参数 (?/# 之后)', count: urlParamCount }] : [];

        const allDefs = [...paramDefs, ...extraDefs, ...urlDefs].filter(p => p.count > 0);

        if (allDefs.length === 0) {
            this.showToast('目标频道没有可清除的参数', 'warning'); return;
        }

        const paramCheckboxes = allDefs.map(p =>
            `<label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                <input type="checkbox" class="clear-param-check" data-param="${this.escapeHtml(p.key)}"> ${this.escapeHtml(p.label)} <span style="color:var(--text-muted);font-size:11px;">(${p.count}个有值)</span>
            </label>`
        ).join('');

        content.innerHTML = `
            <h3 style="margin-bottom: 16px;">🚫 清除参数</h3>
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 12px;">目标: ${targetLabel}（属性列表自动扫描自目标频道的实际数据）</div>
            <div class="flex gap-10" style="margin-bottom: 10px;">
                <button id="clearParamSelectAllBtn" class="btn btn-outline btn-sm" style="padding:2px 10px;">全选</button>
                <button id="clearParamSelectNoneBtn" class="btn btn-outline btn-sm" style="padding:2px 10px;">全不选</button>
            </div>
            <div style="margin-bottom: 12px;">${paramCheckboxes}</div>
            <div class="modal-actions">
                <button id="doClearParamsBtn" class="btn btn-danger btn-sm">确认清除</button>
                <button id="cancelClearParamsBtn" class="btn btn-outline btn-sm">取消</button>
            </div>
        `;

        modal.appendChild(content); document.body.appendChild(modal);

        document.getElementById('clearParamSelectAllBtn').addEventListener('click', () => {
            content.querySelectorAll('.clear-param-check').forEach(c => c.checked = true);
        });
        document.getElementById('clearParamSelectNoneBtn').addEventListener('click', () => {
            content.querySelectorAll('.clear-param-check').forEach(c => c.checked = false);
        });

        document.getElementById('doClearParamsBtn').addEventListener('click', () => {
            const checks = content.querySelectorAll('.clear-param-check:checked');
            if (checks.length === 0) { this.showToast('请至少选择一个参数', 'warning'); return; }

            const params = [...checks].map(c => c.dataset.param);
            this._saveSnapshot();
            let cleared = 0;
            targetIndices.forEach(idx => {
                const ch = channels[idx];
                const update = {};
                params.forEach(p => {
                    if (p === 'urlparam') {
                        if (ch.url && /[?#]/.test(ch.url)) {
                            update.url = ch.url.replace(/[?#].*$/, '');
                        }
                    } else if (p.startsWith('extra:')) {
                        const key = p.slice(6);
                        if (ch.extraAttrs && ch.extraAttrs[key]) {
                            const newExtra = { ...ch.extraAttrs };
                            delete newExtra[key];
                            update.extraAttrs = newExtra;
                        }
                    } else if (ch[p]) {
                        update[p] = '';
                    }
                });
                if (Object.keys(update).length > 0) {
                    this.editorConfig.updateChannel(idx, update);
                    cleared++;
                }
            });

            this.renderChannelList(); this.updateStats();
            document.body.removeChild(modal);
            this.showToast(`已清除 ${cleared} 个频道的选中参数`, 'success');
        });

        document.getElementById('cancelClearParamsBtn').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    // ================================================================
    // 赋值弹窗
    // ================================================================

    showAssignFieldsModal() {
        if (document.getElementById('assignFieldsModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'assignFieldsModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '400px';

        const channels = this.editorConfig.getChannels();
        const selectedIndices = this.getSelectedChannelIndices();
        const targetLabel = selectedIndices.length > 0 ? `选中的 ${selectedIndices.length} 个频道` : `全部 ${channels.length} 个频道`;

        content.innerHTML = `
            <h3 style="margin-bottom: 16px;">📋 字段赋值</h3>
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 12px;">目标: ${targetLabel}</div>
            <div style="margin-bottom: 12px;">
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="name2tvgName" checked> 频道名称 → tvg-name
                </label>
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="name2tvgId"> 频道名称 → tvg-id
                </label>
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="tvgId2tvgName"> tvg-id → tvg-name
                </label>
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="tvgName2tvgId"> tvg-name → tvg-id
                </label>
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="tvgId2name"> tvg-id → 频道名称
                </label>
                <label style="font-size:13px;display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                    <input type="radio" name="assignAction" value="tvgName2name"> tvg-name → 频道名称
                </label>
            </div>
            <div class="modal-actions">
                <button id="doAssignBtn" class="btn btn-primary btn-sm">确认赋值</button>
                <button id="cancelAssignBtn" class="btn btn-outline btn-sm">取消</button>
            </div>
        `;

        modal.appendChild(content); document.body.appendChild(modal);

        document.getElementById('doAssignBtn').addEventListener('click', () => {
            const action = content.querySelector('input[name="assignAction"]:checked').value;
            const indices = selectedIndices.length > 0 ? selectedIndices : channels.map((_, i) => i);
            this._saveSnapshot();
            let count = 0;

            indices.forEach(idx => {
                const ch = channels[idx];
                const update = {};
                switch (action) {
                    case 'name2tvgName':
                        if (ch.name) { update.tvgName = ch.name; }
                        break;
                    case 'name2tvgId':
                        if (ch.name) { update.tvgId = ch.name; }
                        break;
                    case 'tvgId2tvgName':
                        if (ch.tvgId) { update.tvgName = ch.tvgId; }
                        break;
                    case 'tvgName2tvgId':
                        if (ch.tvgName) { update.tvgId = ch.tvgName; }
                        break;
                    case 'tvgId2name':
                        if (ch.tvgId) { update.name = ch.tvgId; }
                        break;
                    case 'tvgName2name':
                        if (ch.tvgName) { update.name = ch.tvgName; }
                        break;
                }
                if (Object.keys(update).length > 0) {
                    this.editorConfig.updateChannel(idx, update);
                    count++;
                }
            });

            this.renderChannelList(); this.updateStats();
            document.body.removeChild(modal);
            this.showToast(`已赋值 ${count} 个频道`, 'success');
        });

        document.getElementById('cancelAssignBtn').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    // ================================================================
    // 清洗tvgname
    // ================================================================

    cleanTvgName() {
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) { this.showToast('没有频道数据', 'warning'); return; }

        const selectedIndices = this.getSelectedChannelIndices();
        const indices = selectedIndices.length > 0 ? selectedIndices : channels.map((_, i) => i);

        // 先预览清洗结果
        const preview = [];
        indices.forEach(idx => {
            const ch = channels[idx];
            if (!ch.tvgName) return;
            const cleaned = this._doCleanTvgName(ch.tvgName);
            if (cleaned !== ch.tvgName && cleaned) {
                preview.push({ idx, from: ch.tvgName, to: cleaned });
            }
        });

        if (preview.length === 0) { this.showToast('没有需要清洗的tvg-name', 'info'); return; }

        // 二次确认弹窗
        if (document.getElementById('cleanTvgNameModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'cleanTvgNameModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '500px'; content.style.maxHeight = '70vh'; content.style.overflowY = 'auto';

        const previewHtml = preview.slice(0, 20).map(p =>
            `<div style="font-size:11px;padding:2px 0;border-bottom:1px solid var(--border-color);"><span style="color:var(--text-muted);">${this.escapeHtml(p.from)}</span> → <span style="color:var(--secondary-color);">${this.escapeHtml(p.to)}</span></div>`
        ).join('');
        const moreNote = preview.length > 20 ? `<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">...还有 ${preview.length - 20} 条</div>` : '';

        content.innerHTML = `
            <h3 style="margin-bottom:12px;">🧹 清洗tvg-name确认</h3>
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">将清洗 ${preview.length} 个频道，预览如下：</div>
            <div style="margin-bottom:12px;">${previewHtml}${moreNote}</div>
            <div class="modal-actions">
                <button id="doCleanBtn" class="btn btn-primary btn-sm">确认清洗</button>
                <button id="cancelCleanBtn" class="btn btn-outline btn-sm">取消</button>
            </div>
        `;
        modal.appendChild(content); document.body.appendChild(modal);

        document.getElementById('doCleanBtn').addEventListener('click', () => {
            this._saveSnapshot();
            preview.forEach(p => {
                this.editorConfig.updateChannel(p.idx, { tvgName: p.to });
            });
            this.renderChannelList(); this.updateStats();
            document.body.removeChild(modal);
            this.showToast(`已清洗 ${preview.length} 个频道的tvg-name`, 'success');
        });
        document.getElementById('cancelCleanBtn').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    _doCleanTvgName(name) {
        let cleaned = name;

        // CCTV系列专门清洗：CCTV4K, CCTV8K, CCTV5+, CCTV4欧洲, CCTV4美洲
        const cctvKMatch = cleaned.match(/^CCTV[\s\-_]*(4K|8K)/i);
        if (cctvKMatch) {
            cleaned = 'CCTV' + cctvKMatch[1].toUpperCase();
            return cleaned;
        }

        const cctvMatch = cleaned.match(/^CCTV[\s\-_]*(\d+)(.*)$/i);
        if (cctvMatch) {
            const num = cctvMatch[1];
            const rest = cctvMatch[2].replace(/[\s\-_]+/g, '').trim();
            if (num === '5' && rest.startsWith('+')) {
                cleaned = 'CCTV5+';
            } else if (num === '4' && /欧洲/i.test(rest)) {
                cleaned = 'CCTV4欧洲';
            } else if (num === '4' && /美洲/i.test(rest)) {
                cleaned = 'CCTV4美洲';
            } else {
                cleaned = 'CCTV' + num;
            }
            return cleaned;
        }

        // 去掉全角/半角括号及其内容，如（高清）、(HD)、（4K超高清）等
        // 但保留含4K的括号内容（去掉其他修饰词）
        cleaned = cleaned.replace(/[（(]\s*([^）)]*?)\s*[）)]/g, (match, inner) => {
            if (/4K/i.test(inner)) return '4K';
            return '';
        });

        // 去掉HD/高清/超高清/标清等后缀（但保留4K）
        cleaned = cleaned.replace(/\s*(HD|hd|Hd|UHD|uhd|FHD|fhd|SD|sd)\s*$/g, '');
        cleaned = cleaned.replace(/\s*(高清|超高清|标清)\s*$/g, '');
        // "清"单独出现时也去掉（如"山东卫视清"）
        cleaned = cleaned.replace(/清$/g, '');

        // 去掉码率后缀（如 -18M、-27M、_20M、 15M 等）
        cleaned = cleaned.replace(/[\s\-_]\d+M$/i, '');

        // 去掉"频道"后缀
        cleaned = cleaned.replace(/频道$/, '');

        // 去掉多余空格、连字符和下划线
        cleaned = cleaned.replace(/[\s\-_]+/g, '').trim();

        // 去掉+数字后缀（如+1 +2，但CCTV5+保留）
        cleaned = cleaned.replace(/\+(\d+)$/g, '');

        return cleaned;
    }

    // ================================================================
    // 回看配置弹窗
    // ================================================================

    showCatchupConfigModal() {
        if (document.getElementById('catchupConfigModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'catchupConfigModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '550px'; content.style.maxHeight = '80vh'; content.style.overflowY = 'auto';

        content.innerHTML = `
            <h3 style="margin-bottom: 16px;">⏪ 回看源配置</h3>
            <div class="form-group">
                <label class="form-label">回看类型</label>
                <select id="modalCatchupType" class="form-control">
                    <option value="append">append - 在直播源URL后追加回看参数</option>
                    <option value="default">default - 基于直播源URL构建回看地址</option>
                </select>
            </div>
            <div id="modalCatchupAppendSection">
                <div class="form-group">
                    <label class="form-label">追加参数（拼在直播源URL后面）</label>
                    <input type="text" id="modalCatchupAppendParam" class="form-control" placeholder="示例: ?playseek=\${(b)yyyyMMddHHmmss}-\${(e)yyyyMMddHHmmss}">
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 10px;">
                    效果：catchup="append" catchup-source="追加参数"（播放器会自动拼在直播源URL后）
                </div>
            </div>
            <div id="modalCatchupDefaultSection" class="hidden">
                <div class="form-group">
                    <label class="form-label">URL前缀替换（可选）</label>
                    <input type="text" id="modalCatchupDefaultPrefix" class="form-control" placeholder="留空则保留原直播源URL">
                </div>
                <div class="form-group">
                    <label class="form-label">回看参数后缀</label>
                    <input type="text" id="modalCatchupDefaultSuffix" class="form-control" placeholder="示例: ?tvdr=\${(b)yyyyMMddHHmmss}GMT-\${(e)yyyyMMddHHmmss}GMT">
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 10px;">
                    效果：前缀(或原URL) + 回看参数后缀 → catchup-source
                </div>
            </div>
            <div class="flex gap-10 flex-wrap" style="margin-top: 12px;">
                <button id="modalCatchupSelectedBtn" class="btn btn-secondary btn-sm">配置选中频道</button>
                <button id="modalCatchupAllBtn" class="btn btn-primary btn-sm">一键全部配置</button>
                <button id="modalCatchupClearBtn" class="btn btn-danger btn-sm">清除所有回看</button>
            </div>
            <div class="modal-actions" style="margin-top: 16px;">
                <button id="closeCatchupModal" class="btn btn-outline btn-sm">关闭</button>
            </div>
        `;

        modal.appendChild(content); document.body.appendChild(modal);

        // 类型切换
        document.getElementById('modalCatchupType').addEventListener('change', (e) => {
            const isDefault = e.target.value === 'default';
            document.getElementById('modalCatchupAppendSection').classList.toggle('hidden', isDefault);
            document.getElementById('modalCatchupDefaultSection').classList.toggle('hidden', !isDefault);
        });

        // 配置选中频道
        document.getElementById('modalCatchupSelectedBtn').addEventListener('click', () => {
            this.applyCatchupFromModal('selected');
        });

        // 一键全部配置
        document.getElementById('modalCatchupAllBtn').addEventListener('click', () => {
            this.applyCatchupFromModal('all');
        });

        // 清除所有回看
        document.getElementById('modalCatchupClearBtn').addEventListener('click', () => {
            this.clearCatchupAll();
        });

        document.getElementById('closeCatchupModal').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    applyCatchupFromModal(mode) {
        const type = document.getElementById('modalCatchupType').value;
        const channels = this.editorConfig.getChannels();
        const indices = mode === 'selected' ? this.getSelectedChannelIndices() : channels.map((_, i) => i);

        if (indices.length === 0) { this.showToast('没有选中的频道', 'warning'); return; }

        this._saveSnapshot();
        let configured = 0;
        indices.forEach(idx => {
            const ch = channels[idx];
            if (!ch.url) return;

            let catchupSource = '';
            if (type === 'append') {
                const param = document.getElementById('modalCatchupAppendParam').value.trim();
                if (!param) return;
                // append模式：catchup-source就是尾部参数本身
                catchupSource = param;
            } else {
                const prefix = document.getElementById('modalCatchupDefaultPrefix').value.trim();
                const suffix = document.getElementById('modalCatchupDefaultSuffix').value.trim();
                if (!suffix) return;
                const baseUrl = prefix || ch.url;
                catchupSource = baseUrl + suffix;
            }

            this.editorConfig.updateChannel(idx, {
                catchup: type,
                catchupSource: catchupSource
            });
            configured++;
        });

        this.renderChannelList(); this.updateStats();
        this.showToast(`已配置 ${configured} 个频道的回看`, 'success');
    }

    // ================================================================
    // 直播源末尾参数添加
    // ================================================================

    showAppendParamsModal() {
        if (document.getElementById('appendParamsModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'appendParamsModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '550px'; content.style.maxHeight = '80vh'; content.style.overflowY = 'auto';

        const channels = this.editorConfig.getChannels();
        const selectedIndices = this.getSelectedChannelIndices();
        const sampleChannel = selectedIndices.length > 0 ? channels[selectedIndices[0]] : channels.find(c => c && c.url);

        content.innerHTML = `
            <h3 style="margin-bottom: 16px;">🔗 直播源末尾参数添加</h3>
            <div class="form-group">
                <label class="form-label">追加参数（拼在直播源URL末尾）</label>
                <input type="text" id="modalAppendParamInput" class="form-control" placeholder="示例: ?playseek=\${(b)yyyyMMddHHmmss}-\${(e)yyyyMMddHHmmss}" autocomplete="off">
            </div>
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 10px;">
                智能连接符：输入以 ? 开头但URL已含 ? 时自动改为 &amp;；输入以 &amp; 开头但URL无 ? 时自动改为 ?；已包含相同参数的频道自动跳过
            </div>
            <div class="form-group">
                <label class="form-label">效果预览</label>
                <div id="modalAppendPreview" style="font-size: 12px; padding: 8px 10px; background: var(--bg-secondary, #f5f5f5); border-radius: 6px; word-break: break-all; color: var(--text-muted);">请输入参数</div>
            </div>
            <div class="flex gap-10 flex-wrap" style="margin-top: 12px;">
                <button id="modalAppendSelectedBtn" class="btn btn-secondary btn-sm">追加到选中频道</button>
                <button id="modalAppendAllBtn" class="btn btn-primary btn-sm">追加到全部频道</button>
            </div>
            <div class="modal-actions" style="margin-top: 16px;">
                <button id="closeAppendParamsModal" class="btn btn-outline btn-sm">关闭</button>
            </div>
        `;

        modal.appendChild(content); document.body.appendChild(modal);

        const paramInput = document.getElementById('modalAppendParamInput');
        const previewBox = document.getElementById('modalAppendPreview');
        const refreshPreview = () => {
            const param = paramInput.value;
            if (!param || !sampleChannel || !sampleChannel.url) {
                previewBox.textContent = param ? '（无频道数据可预览）' : '请输入参数';
                return;
            }
            previewBox.innerHTML = `原: ${this.escapeHtml(sampleChannel.url)}<br>新: <strong>${this.escapeHtml(sampleChannel.url + this.buildUrlSuffix(sampleChannel.url, param))}</strong>`;
        };
        paramInput.addEventListener('input', refreshPreview);
        refreshPreview();

        document.getElementById('modalAppendSelectedBtn').addEventListener('click', () => this.applyAppendParams('selected'));
        document.getElementById('modalAppendAllBtn').addEventListener('click', () => this.applyAppendParams('all'));
        document.getElementById('closeAppendParamsModal').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    buildUrlSuffix(url, param) {
        let suffix = param;
        if (/^[?&]/.test(suffix)) {
            const hasQuery = url.includes('?');
            if (suffix.startsWith('?') && hasQuery) suffix = '&' + suffix.slice(1);
            else if (suffix.startsWith('&') && !hasQuery) suffix = '?' + suffix.slice(1);
        }
        return suffix;
    }

    applyAppendParams(mode) {
        const param = document.getElementById('modalAppendParamInput').value.trim();
        if (!param) { this.showToast('请输入要追加的参数', 'warning'); return; }

        const channels = this.editorConfig.getChannels();
        const indices = mode === 'selected' ? this.getSelectedChannelIndices() : channels.map((_, i) => i);
        if (indices.length === 0) { this.showToast('没有选中的频道', 'warning'); return; }

        this._saveSnapshot();
        let appended = 0, skipped = 0;
        indices.forEach(idx => {
            const ch = channels[idx];
            if (!ch.url) { skipped++; return; }
            if (ch.url.includes(param)) { skipped++; return; }
            this.editorConfig.updateChannel(idx, { url: ch.url + this.buildUrlSuffix(ch.url, param) });
            appended++;
        });

        this.renderChannelList(); this.updateStats();
        this.showToast(`已追加 ${appended} 个频道${skipped ? `，跳过 ${skipped} 个（无URL或已含参数）` : ''}`, 'success');
    }

    // ================================================================
    // 组播转单播（rtp/udp/rtsp/http 协议前缀替换）
    // ================================================================

    showMulticastConvertModal() {
        if (document.getElementById('multicastConvertModal')) return;
        const modal = document.createElement('div'); modal.className = 'modal'; modal.id = 'multicastConvertModal';
        const content = document.createElement('div'); content.className = 'modal-content';
        content.style.maxWidth = '580px'; content.style.maxHeight = '80vh'; content.style.overflowY = 'auto';

        const channels = this.editorConfig.getChannels();
        const selectedIndices = this.getSelectedChannelIndices();
        const targetIndices = selectedIndices.length > 0 ? selectedIndices : channels.map((_, i) => i);
        const targetLabel = selectedIndices.length > 0 ? `选中的 ${selectedIndices.length} 个频道` : `全部 ${channels.length} 个频道`;

        // 统计各协议数量
        const protoCount = { rtp: 0, udp: 0, rtsp: 0, http: 0, https: 0 };
        const protoSample = {};
        targetIndices.forEach(idx => {
            const m = (channels[idx].url || '').match(/^(rtp|udp|rtsp|https?):\/\//i);
            if (!m) return;
            const proto = m[1].toLowerCase();
            protoCount[proto]++;
            if (!protoSample[proto]) protoSample[proto] = channels[idx].url;
        });

        const detected = Object.keys(protoCount).filter(p => protoCount[p] > 0);
        if (detected.length === 0) {
            this.showToast('目标频道中没有 rtp://、udp://、rtsp:// 或 http(s):// 协议的直播源', 'warning');
            return;
        }

        const defaultPrefix = { rtp: 'http://ip:port/rtp/', udp: 'http://ip:port/udp/', rtsp: 'http://ip:port/rtsp/', http: 'http://ip:port/http/', https: 'http://ip:port/https/' };

        const protoRows = detected.map(p => `
            <div class="form-group">
                <label style="font-size:13px;display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                    <input type="checkbox" class="mc-proto-check" data-proto="${p}" checked>
                    <code>${p}://</code> × ${protoCount[p]} 个
                </label>
                <input type="text" class="form-control mc-proto-prefix" data-proto="${p}" value="${defaultPrefix[p]}" placeholder="替换后的前缀，如 http://192.168.1.1:4022/rtp/" autocomplete="off">
                ${protoSample[p] ? `<div style="font-size:11px;color:var(--text-muted);margin-top:4px;word-break:break-all;">示例: ${this.escapeHtml(protoSample[p])} → <strong>${this.escapeHtml(defaultPrefix[p] + protoSample[p].replace(new RegExp('^' + p + ':\\/\\/', 'i'), ''))}</strong></div>` : ''}
            </div>
        `).join('');

        content.innerHTML = `
            <h3 style="margin-bottom: 16px;">📡 组播转单播</h3>
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 12px;">目标: ${targetLabel}（勾选并编辑各协议要替换成的前缀，前缀末尾自动补 /）</div>
            ${protoRows}
            <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 10px;">
                常见格式：udpxy 网关用 http://192.168.1.1:4022/rtp/ 或 /udp/；取消勾选的协议保持原样
            </div>
            <div class="flex gap-10 flex-wrap" style="margin-top: 12px;">
                <button id="mcConvertSelectedBtn" class="btn btn-secondary btn-sm">转换选中频道</button>
                <button id="mcConvertAllBtn" class="btn btn-primary btn-sm">一键全部转换</button>
            </div>
            <div class="modal-actions" style="margin-top: 16px;">
                <button id="closeMulticastConvertModal" class="btn btn-outline btn-sm">关闭</button>
            </div>
        `;

        modal.appendChild(content); document.body.appendChild(modal);

        // 示例预览随前缀输入实时更新
        content.querySelectorAll('.mc-proto-prefix').forEach(input => {
            input.addEventListener('input', () => {
                const p = input.dataset.proto;
                const sample = protoSample[p];
                if (!sample) return;
                const exampleDiv = input.parentElement.querySelector('div[style*="word-break"]');
                if (!exampleDiv) return;
                let prefix = input.value.trim();
                if (prefix && !/[/?#]$/.test(prefix)) prefix += '/';
                const rest = sample.replace(new RegExp('^' + p + ':\\/\\/', 'i'), '');
                exampleDiv.innerHTML = `示例: ${this.escapeHtml(sample)} → <strong>${this.escapeHtml(prefix + rest)}</strong>`;
            });
        });

        document.getElementById('mcConvertSelectedBtn').addEventListener('click', () => this.applyMulticastConvert('selected'));
        document.getElementById('mcConvertAllBtn').addEventListener('click', () => this.applyMulticastConvert('all'));
        document.getElementById('closeMulticastConvertModal').addEventListener('click', () => { document.body.removeChild(modal); });
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) document.body.removeChild(modal); mouseDownTarget = null; });
    }

    applyMulticastConvert(mode) {
        const modal = document.getElementById('multicastConvertModal');
        const prefixMap = {};
        modal.querySelectorAll('.mc-proto-check:checked').forEach(check => {
            const p = check.dataset.proto;
            const input = modal.querySelector(`.mc-proto-prefix[data-proto="${p}"]`);
            const prefix = input.value.trim();
            if (prefix) prefixMap[p] = prefix;
        });
        const protos = Object.keys(prefixMap);
        if (protos.length === 0) { this.showToast('请至少为一个协议填写替换前缀', 'warning'); return; }

        const channels = this.editorConfig.getChannels();
        const indices = mode === 'selected' ? this.getSelectedChannelIndices() : channels.map((_, i) => i);
        if (indices.length === 0) { this.showToast('没有选中的频道', 'warning'); return; }

        this._saveSnapshot();
        const converted = {};
        let total = 0;
        indices.forEach(idx => {
            const ch = channels[idx];
            const m = (ch.url || '').match(/^(rtp|udp|rtsp|https?):\/\//i);
            if (!m) return;
            const proto = m[1].toLowerCase();
            const prefix = prefixMap[proto];
            if (!prefix) return;
            let p = prefix;
            if (!/[/?#]$/.test(p)) p += '/';
            const rest = ch.url.slice(m[0].length);
            this.editorConfig.updateChannel(idx, { url: p + rest });
            converted[proto] = (converted[proto] || 0) + 1;
            total++;
        });

        this.renderChannelList(); this.updateStats();
        const detail = Object.entries(converted).map(([p, n]) => `${p}://${n}个`).join('、');
        this.showToast(total ? `已转换 ${total} 个频道（${detail}）` : '目标频道中没有匹配的协议', total ? 'success' : 'warning');
    }

    // ================================================================
    // 历史记录
    // ================================================================

    renderHistory() {
        this.elements.historyList.innerHTML = '';
        if (this.core.history.length === 0) {
            this.elements.historyList.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📭</div><p class="empty-state-text">没有历史记录</p></div>`;
            return;
        }
        [...this.core.history].reverse().forEach(record => {
            const item = document.createElement('div'); item.className = 'history-item';
            const timeString = new Date(record.timestamp).toLocaleString();
            item.innerHTML = `<div class="history-header"><span class="badge">${record.format.toUpperCase()}</span><span class="history-time">${timeString}</span></div><div class="history-preview">${this.escapeHtml(record.data.substring(0, 100))}${record.data.length > 100 ? '...' : ''}</div>`;
            item.addEventListener('click', () => { this.elements.outputText.value = record.data; this.elements.outputFormat.value = record.format; this.showToast('历史记录已加载', 'success'); this.switchTab('converter'); });
            this.elements.historyList.appendChild(item);
        });
    }

    // ================================================================
    // 设置
    // ================================================================

    applySettings() {
        this.elements.themePref.value = this.core.settings.theme;
        this.elements.saveHistory.checked = this.core.settings.saveHistory;
        this.elements.showNotifications.checked = this.core.settings.showNotifications;
        this.applyTheme();
    }

    applyTheme() {
        if (this.core.settings.theme === 'auto') { document.body.classList.toggle('dark-mode', window.matchMedia('(prefers-color-scheme: dark)').matches); }
        else { document.body.classList.toggle('dark-mode', this.core.settings.theme === 'dark'); }
    }

    // ================================================================
    // Toast 通知
    // ================================================================

    showToast(message, type = '') {
        if (!this.core.settings.showNotifications) return;
        const toast = this.elements.toast; toast.className = 'toast';
        const icons = { 'success': '✓', 'error': '✕', 'warning': '⚠' };
        if (type && icons[type]) { toast.innerHTML = `<span class="toast-icon">${icons[type]}</span>${message}`; toast.classList.add(type); }
        else { toast.textContent = message; }
        toast.classList.add('show');
        setTimeout(() => { toast.classList.remove('show'); }, 3000);
    }

    // ================================================================
    // 自动分类
    // ================================================================

    autoClassify() {
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) {
            this.showToast('没有频道数据，请先加载直播源', 'warning');
            return;
        }

        // 逐个分类并更新分组
        this._saveSnapshot();
        let changed = 0;
        channels.forEach((ch, idx) => {
            const name = (ch.tvgName && ch.tvgName.trim()) || ch.name;
            const result = this.classifier.classify(name);

            let category = result.category;
            const localProvince = this.classifier.localProvince;

            if (result.province) {
                if (localProvince === '通用') {
                    // 通用模式：各省频道保留"xx频道"
                    category = result.province + '频道';
                } else if (result.province === localProvince) {
                    // 本地省份归到"xx频道"
                    category = localProvince + '频道';
                } else {
                    // 非本地省份归到"其他频道"
                    category = '其他频道';
                }
            }

            if (category && ch.group !== category) {
                this.editorConfig.updateChannel(idx, { group: category });
                changed++;
            }
        });

        this.renderChannelList();
        this.updateStats();
        this.showToast(`自动分类完成，${changed} 个频道分组已更新`, 'success');
    }

    // ================================================================
    // 融合模式
    // ================================================================

    isMergeMode() {
        // 多文件自动合并，不再需要勾选框
        return true;
    }

    mergeChannels(newChannels) {
        if (!this.isMergeMode()) {
            this.mergedChannels = [...newChannels];
            return this.mergedChannels;
        }

        // 融合模式：按频道名去重，保留第一个出现的
        const existingNames = new Set(this.mergedChannels.map(ch => ch.name));
        const toAdd = newChannels.filter(ch => !existingNames.has(ch.name));
        this.mergedChannels = [...this.mergedChannels, ...toAdd];
        return this.mergedChannels;
    }

    // ================================================================
    // 加速链接
    // ================================================================

    getAccelPrefix() {
        const input = document.getElementById('logoAccelPrefix');
        return input ? input.value.trim() : (this.logoMatcher._accelPrefix || '');
    }

    applyAccelToUrl(url) {
        const prefix = this.getAccelPrefix();
        if (!prefix || !url) return url;
        // 只对GitHub raw链接加速
        if (url.includes('raw.githubusercontent.com') && !url.startsWith(prefix)) {
            return prefix + url;
        }
        return url;
    }

    applyAccelToChannels(channels) {
        const prefix = this.getAccelPrefix();
        if (!prefix) return channels;

        return channels.map(ch => ({
            ...ch,
            logo: this.applyAccelToUrl(ch.logo)
        }));
    }

    applyAccelToEpg(epgUrl) {
        return this.applyAccelToUrl(epgUrl);
    }

    // ================================================================
    // 自定义分组弹窗
    // ================================================================

    showCustomClassifyModal() {
        // 防止重复弹出
        if (document.getElementById('customClassifyModal')) return;
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) {
            this.showToast('没有频道数据', 'warning');
            return;
        }

        // 获取当前所有分组
        const groups = [...new Set(channels.map(ch => ch.group).filter(Boolean))];
        // 获取选中的频道
        const selectedIdxes = this.getSelectedChannelIndices();

        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.id = 'customClassifyModal';

        const content = document.createElement('div');
        content.className = 'modal-content';
        content.style.maxWidth = '520px';

        content.innerHTML = `
            <h3 style="margin-top:0;">🏷️ 自定义分组</h3>
            <p style="font-size:13px; color:var(--text-muted);">
                ${selectedIdxes.length > 0 ? `已选中 <b>${selectedIdxes.length}</b> 个频道` : '未选中频道'}
            </p>
            <div class="form-group" style="margin-top:12px;">
                <label class="form-label">选择或输入分组名称</label>
                <div style="display:flex; gap:8px;">
                    <select id="customGroupSelect" class="form-control" style="flex:1;">
                        <option value="">-- 选择已有分组 --</option>
                        ${groups.map(g => `<option value="${g}">${g}</option>`).join('')}
                    </select>
                    <input type="text" id="customGroupInput" class="form-control" style="flex:1;" placeholder="或输入新分组名">
                </div>
                <div style="margin-top:8px;text-align:right;">
                    <button id="customGroupApplyBtn" class="btn btn-primary btn-sm">应用分组</button>
                </div>
            </div>
            <div class="form-group" style="margin-top:12px;">
                <label class="form-label">重命名分组</label>
                <div style="display:flex; gap:8px; align-items:center;">
                    <select id="renameGroupFrom" class="form-control" style="flex:1;">
                        <option value="">-- 选择要重命名的分组 --</option>
                        ${groups.map(g => `<option value="${g}">${g} (${channels.filter(ch=>ch.group===g).length}个)</option>`).join('')}
                    </select>
                    <span style="color:var(--text-muted);">→</span>
                    <input type="text" id="renameGroupTo" class="form-control" style="flex:1;" placeholder="新名称">
                </div>
                <div style="margin-top:8px;text-align:right;">
                    <button id="renameGroupApplyBtn" class="btn btn-outline btn-sm">重命名</button>
                </div>
            </div>
            <div class="modal-actions">
                <button id="customGroupCancelBtn" class="btn btn-outline">关闭</button>
            </div>
        `;

        modal.appendChild(content);
        document.body.appendChild(modal);

        const close = () => { document.body.removeChild(modal); };
        content.querySelector('#customGroupCancelBtn').addEventListener('click', close);
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) close(); mouseDownTarget = null; });

        // 应用分组
        content.querySelector('#customGroupApplyBtn').addEventListener('click', () => {
            if (selectedIdxes.length === 0) { this.showToast('请先选择频道再应用分组', 'warning'); return; }
            const selectVal = content.querySelector('#customGroupSelect').value;
            const inputVal = content.querySelector('#customGroupInput').value.trim();
            const groupName = inputVal || selectVal;
            if (!groupName) { this.showToast('请选择或输入分组名称', 'warning'); return; }

            this._saveSnapshot();
            const targets = selectedIdxes;
            let changed = 0;
            targets.forEach(idx => {
                if (channels[idx].group !== groupName) {
                    this.editorConfig.updateChannel(idx, { group: groupName });
                    changed++;
                }
            });

            this._checkCategoryFilter();
            this.renderChannelList();
            this.updateStats();
            this.showToast(`已将 ${changed} 个频道设为"${groupName}"`, 'success');
            close();
        });

        // 重命名分组
        content.querySelector('#renameGroupApplyBtn').addEventListener('click', () => {
            const from = content.querySelector('#renameGroupFrom').value;
            const to = content.querySelector('#renameGroupTo').value.trim();
            if (!from || !to) { this.showToast('请选择原分组并输入新名称', 'warning'); return; }

            this._saveSnapshot();
            let changed = 0;
            channels.forEach((ch, idx) => {
                if (ch.group === from) {
                    this.editorConfig.updateChannel(idx, { group: to });
                    changed++;
                }
            });

            this._checkCategoryFilter();
            this.renderChannelList();
            this.updateStats();
            this.showToast(`已将"${from}"重命名为"${to}"（${changed}个频道）`, 'success');
            close();
        });
    }

    // ================================================================
    // 排序弹窗
    // ================================================================

    showSortModal() {
        // 防止重复弹出
        if (document.getElementById('sortChannelsModal')) return;
        const channels = this.editorConfig.getChannels();
        if (channels.length === 0) {
            this.showToast('没有频道数据', 'warning');
            return;
        }

        // 获取当前所有分组
        const groups = [...new Set(channels.map(ch => ch.group).filter(Boolean))];
        // 默认分类顺序
        const localProvince = this.classifier.localProvince;
        const defaultOrder = localProvince === '通用'
            ? ['央视频道', '卫视频道', '港澳台频道', '付费频道', '其他频道']
            : ['央视频道', '卫视频道', localProvince + '频道', '港澳台频道', '付费频道', '其他频道'];
        // 合并：默认顺序 + 未在默认中的分组
        const allGroups = [...new Set([...defaultOrder, ...groups])].filter(g => groups.includes(g));

        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.id = 'sortChannelsModal';

        const content = document.createElement('div');
        content.className = 'modal-content';
        content.style.maxWidth = '520px';

        content.innerHTML = `
            <h3 style="margin-top:0;">🔢 频道排序</h3>
            <div class="form-group">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
                    <label class="form-label" style="margin:0;">分组排列顺序</label>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <label style="display:flex; align-items:center; gap:4px; font-size:12px; font-weight:normal; cursor:pointer;">
                            <input type="checkbox" id="sortSelectAll"> 全选
                        </label>
                        <button id="sortMoveUpBtn" class="btn btn-outline btn-sm" title="把勾选的分组整体上移">↑ 上移</button>
                        <button id="sortMoveDownBtn" class="btn btn-outline btn-sm" title="把勾选的分组整体下移">↓ 下移</button>
                    </div>
                </div>
                <ul id="sortGroupList" style="list-style:none; padding:0; margin:0; max-height: 300px; overflow-y: auto;">
                    ${allGroups.map((g, i) => {
                        const count = channels.filter(ch => ch.group === g).length;
                        return `<li data-group="${g}" class="sort-item" style="display:flex; align-items:center; gap:8px; padding:6px 8px; margin:2px 0; background:var(--bg-secondary); border-radius:4px; cursor:pointer; user-select:none;">
                            <input type="checkbox" class="sort-check" style="margin:0; cursor:pointer;">
                            <span style="cursor:pointer; font-size:16px; color:var(--text-muted);" class="sort-up" title="上移一位">↑</span>
                            <span style="cursor:pointer; font-size:16px; color:var(--text-muted);" class="sort-down" title="下移一位">↓</span>
                            <span style="flex:1; font-size:13px;">${g} <span style="color:var(--text-muted);">(${count})</span></span>
                        </li>`;
                    }).join('')}
                </ul>
                <div style="font-size:11px; color:var(--text-muted); margin-top:6px; line-height:1.5;">
                    勾选多个分组后点「↑ 上移 / ↓ 下移」可整体移动；按住 Shift 点击可连续选择一段。
                </div>
            </div>
            <div class="form-group" style="margin-top:12px;">
                <label style="display:flex; align-items:center; gap:6px; font-size:13px; cursor:pointer;">
                    <input type="checkbox" id="sortWithinGroup" checked>
                    分组内也排序（CCTV按数字，卫视按拼音）
                </label>
            </div>
            <div class="modal-actions">
                <button id="sortApplyBtn" class="btn btn-primary">应用排序</button>
                <button id="sortCancelBtn" class="btn btn-outline">关闭</button>
            </div>
        `;

        modal.appendChild(content);
        document.body.appendChild(modal);

        const close = () => { document.body.removeChild(modal); };
        content.querySelector('#sortCancelBtn').addEventListener('click', close);
        let mouseDownTarget = null;
        modal.addEventListener('mousedown', (e) => { mouseDownTarget = e.target; });
        modal.addEventListener('mouseup', (e) => { if (mouseDownTarget === modal && e.target === modal) close(); mouseDownTarget = null; });

        // 上下移动（单个）
        const list = content.querySelector('#sortGroupList');
        content.querySelectorAll('.sort-up').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const li = btn.closest('li');
                const prev = li.previousElementSibling;
                if (prev) list.insertBefore(li, prev);
            });
        });
        content.querySelectorAll('.sort-down').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const li = btn.closest('li');
                const next = li.nextElementSibling;
                if (next) list.insertBefore(next, li);
            });
        });

        // ---------------- 多选 + 整体移动 ----------------
        const selectAllEl = content.querySelector('#sortSelectAll');
        const checkboxes = () => [...list.querySelectorAll('.sort-check')];
        const isChecked = (li) => !!li.querySelector('.sort-check').checked;
        const syncSelectAll = () => {
            const all = checkboxes();
            const checked = all.filter(cb => cb.checked).length;
            selectAllEl.checked = all.length > 0 && checked === all.length;
            selectAllEl.indeterminate = checked > 0 && checked < all.length;
        };

        // 点击整行切换勾选；Shift 点击连选一段
        let lastClickIdx = null;
        list.querySelectorAll('li').forEach((li, idx) => {
            li.addEventListener('click', (e) => {
                if (e.target.closest('.sort-up') || e.target.closest('.sort-down')) return;
                if (e.target.classList.contains('sort-check')) { syncSelectAll(); lastClickIdx = idx; return; }
                const cb = li.querySelector('.sort-check');
                const items = [...list.children];
                if (e.shiftKey && lastClickIdx !== null && lastClickIdx < items.length) {
                    const target = !cb.checked;
                    const [from, to] = [Math.min(lastClickIdx, idx), Math.max(lastClickIdx, idx)];
                    for (let i = from; i <= to; i++) items[i].querySelector('.sort-check').checked = target;
                } else {
                    cb.checked = !cb.checked;
                }
                lastClickIdx = idx;
                syncSelectAll();
            });
        });

        selectAllEl.addEventListener('change', () => {
            checkboxes().forEach(cb => { cb.checked = selectAllEl.checked; });
            syncSelectAll();
        });

        // 整体上移 / 下移：连续选中的一组会作为一个整体移动一格
        // 每移动一次就重新读取子节点，避免索引与 DOM 不同步
        const moveSelected = (dir) => {
            if (![...list.children].some(isChecked)) {
                this.showToast('请先勾选要移动的分组', 'warning');
                return;
            }
            if (dir === 'up') {
                let nodes = [...list.children];
                for (let i = 1; i < nodes.length; i++) {
                    if (isChecked(nodes[i]) && !isChecked(nodes[i - 1])) {
                        list.insertBefore(nodes[i], nodes[i - 1]);
                        nodes = [...list.children];
                    }
                }
            } else {
                let nodes = [...list.children];
                for (let i = nodes.length - 2; i >= 0; i--) {
                    if (isChecked(nodes[i]) && !isChecked(nodes[i + 1])) {
                        list.insertBefore(nodes[i + 1], nodes[i]);
                        nodes = [...list.children];
                    }
                }
            }
        };
        content.querySelector('#sortMoveUpBtn').addEventListener('click', () => moveSelected('up'));
        content.querySelector('#sortMoveDownBtn').addEventListener('click', () => moveSelected('down'));

        // 应用排序
        content.querySelector('#sortApplyBtn').addEventListener('click', () => {
            const sortWithinGroup = content.querySelector('#sortWithinGroup').checked;
            const groupOrder = [...list.querySelectorAll('li')].map(li => li.dataset.group);

            // 按分组顺序排列频道
            this._saveSnapshot();
            const sorted = [...channels];
            sorted.sort((a, b) => {
                const aIdx = groupOrder.indexOf(a.group);
                const bIdx = groupOrder.indexOf(b.group);
                const aOrder = aIdx === -1 ? 9999 : aIdx;
                const bOrder = bIdx === -1 ? 9999 : bIdx;
                if (aOrder !== bOrder) return aOrder - bOrder;

                // 分组内排序
                if (sortWithinGroup) {
                    return this.compareChannelsWithinGroup(a, b);
                }
                return 0;
            });

            this.editorConfig.setChannels(sorted);
            this.renderChannelList();
            this.updateStats();
            this.showToast('排序已应用', 'success');
            close();
        });
    }

    compareChannelsWithinGroup(a, b) {
        const nameA = a.tvgName || a.name;
        const nameB = b.tvgName || b.name;

        // CCTV按数字排序
        const cctvA = nameA.match(/^CCTV-?(\d+|5\+)/i);
        const cctvB = nameB.match(/^CCTV-?(\d+|5\+)/i);
        if (cctvA && cctvB) {
            const numA = cctvA[1] === '5+' ? 5.5 : parseInt(cctvA[1]);
            const numB = cctvB[1] === '5+' ? 5.5 : parseInt(cctvB[1]);
            return numA - numB;
        }
        if (cctvA) return -1;
        if (cctvB) return 1;

        // 其他按拼音排序
        return nameA.localeCompare(nameB, 'zh-CN');
    }

    getSelectedChannelIndices() {
        const checkboxes = this.elements.channelList.querySelectorAll('.channel-checkbox:checked');
        return [...checkboxes].map(cb => parseInt(cb.dataset.index));
    }
}
