/* 山东IPTV直播源 - 页面逻辑 */
(function () {
    'use strict';

    const { OPERATORS, CITIES, ROUTES, DEFAULT_STATE, getOperator, getVariant, playlistPath, routeUrl } = window.SDU;

    const $ = (id) => document.getElementById(id);
    const el = {
        opTabs: $('op-tabs'),
        typeTabs: $('type-tabs'),
        cityChips: $('city-chips'),
        cityNote: $('city-note'),
        selTitle: $('sel-title'),
        selMeta: $('sel-meta'),
        selBadges: $('sel-badges'),
        routeTabs: $('route-tabs'),
        subUrl: $('sub-url'),
        btnCopySub: $('btn-copy-sub'),
        btnDownloadSub: $('btn-download-sub'),
        btnOpenM3u: $('btn-open-m3u'),
        notice: $('intranet-notice'),
        noticeText: $('notice-text'),
        chCount: $('ch-count'),
        chStats: $('ch-stats'),
        chSearch: $('ch-search'),
        groupFilter: $('group-filter'),
        channelGrid: $('channel-grid'),
        chState: $('ch-state'),
        toast: $('toast'),
    };

    const DEFAULT_NOTICE = el.noticeText.textContent;
    const DEPRECATED_NOTICE = '该清单已在源仓库标记为已失效（仅作历史留档），频道地址可能无法播放，不建议作为订阅使用。';

    const state = loadState();
    const channelCache = new Map();
    let loadToken = 0;
    let currentData = null;

    /* ── 状态读写 ── */
    function loadState() {
        const params = new URLSearchParams(location.search);
        const opParam = (params.get('op') || '').toUpperCase();
        const op = OPERATORS.find((o) => o.id === opParam) || getOperator(DEFAULT_STATE.op);
        const typeParam = params.get('type');
        const variant = op.variants.find((v) => v.id === typeParam) || getVariant(op, DEFAULT_STATE.type);
        let city = 'general';
        const cityParam = params.get('city');
        if (cityParam && cityParam !== 'general') {
            const match = Object.keys(CITIES).find((k) => k.toLowerCase() === cityParam.toLowerCase());
            if (match && variant.cities.includes(match)) city = match;
        }
        const routeParam = params.get('route');
        const route = ROUTES.some((r) => r.id === routeParam) ? routeParam : DEFAULT_STATE.route;
        return { op: op.id, type: variant.id, city, route };
    }

    function saveState() {
        const params = new URLSearchParams();
        params.set('op', state.op);
        params.set('type', state.type);
        if (state.city !== 'general') params.set('city', state.city);
        if (state.route !== DEFAULT_STATE.route) params.set('route', state.route);
        const qs = params.toString();
        try {
            history.replaceState(null, '', qs ? '?' + qs : location.pathname);
        } catch (_) { /* file:// 等场景忽略 */ }
    }

    function currentVariant() {
        const op = getOperator(state.op);
        return { op, variant: getVariant(op, state.type) };
    }

    function currentPath() {
        const { variant } = currentVariant();
        return playlistPath(variant, state.city);
    }

    /* ── 渲染：选择器 ── */
    function renderOperators() {
        el.opTabs.innerHTML = '';
        OPERATORS.forEach((op) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'op-btn' + (op.id === state.op ? ' active' : '');
            btn.dataset.op = op.id;
            btn.setAttribute('role', 'tab');
            btn.setAttribute('aria-selected', String(op.id === state.op));

            const icon = document.createElement('span');
            icon.className = 'op-icon';
            if (op.icon) {
                const img = document.createElement('img');
                img.src = op.icon;
                img.alt = op.name + '图标';
                img.draggable = false;
                icon.appendChild(img);
            } else {
                icon.textContent = op.shortName.slice(0, 1);
            }

            const info = document.createElement('span');
            info.className = 'op-info';

            const nameRow = document.createElement('span');
            nameRow.className = 'op-name-row';
            const name = document.createElement('span');
            name.className = 'op-name';
            name.textContent = op.name;
            const code = document.createElement('span');
            code.className = 'op-code';
            code.textContent = op.code;
            nameRow.append(name, code);

            const desc = document.createElement('span');
            desc.className = 'op-desc';
            desc.textContent = op.desc;

            info.append(nameRow, desc);
            btn.append(icon, info);
            btn.addEventListener('click', () => selectOperator(op.id));
            el.opTabs.appendChild(btn);
        });
    }

    function renderTypes() {
        const { op } = currentVariant();
        el.typeTabs.innerHTML = '';
        op.variants.forEach((variant) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'type-btn' + (variant.id === state.type ? ' active' : '');
            btn.dataset.type = variant.id;
            btn.setAttribute('role', 'tab');
            btn.setAttribute('aria-selected', String(variant.id === state.type));

            const name = document.createElement('span');
            name.className = 'type-name';
            name.textContent = variant.label;
            if (variant.status === 'deprecated') {
                const tag = document.createElement('span');
                tag.className = 'type-tag';
                tag.textContent = '已失效';
                name.appendChild(tag);
            }

            const desc = document.createElement('span');
            desc.className = 'type-desc';
            desc.textContent = variant.desc;

            btn.append(name, desc);
            btn.addEventListener('click', () => selectType(variant.id));
            el.typeTabs.appendChild(btn);
        });
    }

    function renderCities() {
        const { variant } = currentVariant();
        el.cityChips.innerHTML = '';

        const chips = [{ key: 'general', label: variant.rootLabel || '通用' }].concat(
            variant.cities.map((key) => ({ key, label: CITIES[key] }))
        );

        chips.forEach(({ key, label }) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'city-chip' + (state.city === key ? ' active' : '');
            btn.dataset.city = key;
            btn.setAttribute('aria-pressed', String(state.city === key));
            btn.textContent = label;
            btn.addEventListener('click', () => selectCity(key));
            el.cityChips.appendChild(btn);
        });

        // 说明文字
        const notes = [];
        if (variant.rootNote) notes.push(variant.rootNote);
        if (variant.cities.length < 16 && variant.status !== 'deprecated') {
            notes.push('当前线路提供 ' + variant.cities.length + ' 个地市版本：' + variant.cities.map((c) => CITIES[c]).join('、') + '。');
        }
        el.cityNote.textContent = notes.join(' ');
        el.cityNote.classList.toggle('warn', variant.status === 'deprecated');
    }

    /* ── 渲染：摘要与订阅 ── */
    function renderSummary() {
        const { op, variant } = currentVariant();
        const path = playlistPath(variant, state.city);
        const tail = state.city === 'general' ? (variant.rootLabel || '通用版') : CITIES[state.city] + '版';

        el.selTitle.textContent = op.name + ' · ' + variant.label + ' · ' + tail;

        el.selMeta.innerHTML = '';
        const pathChip = document.createElement('span');
        pathChip.className = 'meta-chip mono';
        pathChip.textContent = path;
        const protoChip = document.createElement('span');
        protoChip.className = 'meta-chip';
        protoChip.textContent = (variant.kind === 'multicast' ? '组播' : '单播') + ' · ' + variant.protocol;
        el.selMeta.append(pathChip, protoChip);

        el.selBadges.innerHTML = '';
        if (variant.status === 'deprecated') {
            el.selBadges.appendChild(makeBadge('badge-danger', '已失效 · 仅留档', true));
        } else {
            el.selBadges.appendChild(makeBadge('badge-ok', '可用', true));
            el.selBadges.appendChild(makeBadge('badge-info', '内置本站 EPG', false));
        }
        el.selBadges.appendChild(makeBadge('badge-gray', '内网专用', false));

        const deprecated = variant.status === 'deprecated';
        el.notice.classList.toggle('danger', deprecated);
        el.noticeText.textContent = deprecated ? DEPRECATED_NOTICE : DEFAULT_NOTICE;

        updateSubUrl();
    }

    function makeBadge(className, text, withDot) {
        const span = document.createElement('span');
        span.className = 'badge ' + className;
        if (withDot) {
            const dot = document.createElement('span');
            dot.className = 'dot-sm';
            span.appendChild(dot);
        }
        span.appendChild(document.createTextNode(text));
        return span;
    }

    function renderRouteTabs() {
        el.routeTabs.innerHTML = '';
        ROUTES.forEach((route) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'route-pill' + (state.route === route.id ? ' active' : '');
            btn.dataset.route = route.id;
            btn.setAttribute('role', 'tab');
            btn.setAttribute('aria-selected', String(state.route === route.id));
            btn.textContent = route.label;
            btn.addEventListener('click', () => {
                if (state.route === route.id) return;
                state.route = route.id;
                saveState();
                renderRouteTabs();
                updateSubUrl();
            });
            el.routeTabs.appendChild(btn);
        });
    }

    function updateSubUrl() {
        const url = routeUrl(state.route, currentPath());
        el.subUrl.value = url;
        el.btnDownloadSub.href = url;
        el.btnOpenM3u.href = '../m3u/?url=' + encodeURIComponent(url);
    }

    /* ── 选择动作 ── */
    function selectOperator(opId) {
        if (opId === state.op) return;
        const op = getOperator(opId);
        const variant = op.variants.find((v) => v.status !== 'deprecated') || op.variants[0];
        state.op = opId;
        state.type = variant.id;
        state.city = 'general';
        saveState();
        renderAll();
        loadChannels();
    }

    function selectType(typeId) {
        if (typeId === state.type) return;
        const { op } = currentVariant();
        const variant = op.variants.find((v) => v.id === typeId);
        if (!variant) return;
        state.type = typeId;
        if (!variant.cities.includes(state.city)) state.city = 'general';
        saveState();
        renderAll();
        loadChannels();
    }

    function selectCity(cityKey) {
        if (cityKey === state.city) return;
        state.city = cityKey;
        saveState();
        renderAll();
        loadChannels();
    }

    function renderAll() {
        renderOperators();
        renderTypes();
        renderCities();
        renderSummary();
        renderRouteTabs();
    }

    /* ── 频道加载与解析 ── */
    function setChannelState(kind, html) {
        const box = el.chState;
        box.className = 'ch-state' + (kind === 'hidden' ? ' hidden' : kind === 'error' ? ' error' : '');
        box.innerHTML = html || '';
    }

    function resetChannelUi() {
        currentData = null;
        el.channelGrid.innerHTML = '';
        el.chCount.textContent = '--';
        el.chStats.innerHTML = '';
        el.chSearch.value = '';
        el.groupFilter.innerHTML = '<option value="all">全部分组</option>';
    }

    function parseM3U(text) {
        const lines = text.split(/\r?\n/);
        const channels = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('#EXTINF')) continue;

            const attrs = {};
            const attrRe = /([A-Za-z0-9_-]+)="([^"]*)"/g;
            let m;
            while ((m = attrRe.exec(line))) attrs[m[1].toLowerCase()] = m[2];

            const cleaned = line.replace(/([A-Za-z0-9_-]+)="([^"]*)"/g, '');
            const comma = cleaned.indexOf(',');
            let name = comma >= 0 ? cleaned.slice(comma + 1).trim() : '';
            if (!name) name = attrs['tvg-name'] || '未命名频道';

            let url = '';
            let j = i + 1;
            while (j < lines.length) {
                const nxt = lines[j].trim();
                if (nxt && !nxt.startsWith('#')) { url = nxt; break; }
                if (nxt.startsWith('#EXTINF')) break;
                j++;
            }
            if (url) i = j;

            const group = (attrs['group-title'] || '').trim() || '未分组';
            channels.push({
                name,
                tvgName: attrs['tvg-name'] || '',
                group,
                url,
                catchup: !!(attrs['catchup'] || attrs['catchup-source']),
                fcc: /[?&]fcc=/i.test(url),
            });
        }

        const groups = [];
        const seen = new Set();
        let catchup = 0;
        let fcc = 0;
        let rtsp = 0;
        let rtp = 0;
        channels.forEach((ch) => {
            if (!seen.has(ch.group)) { seen.add(ch.group); groups.push(ch.group); }
            if (ch.catchup) catchup++;
            if (ch.fcc) fcc++;
            if (/^rtsp:\/\//i.test(ch.url)) rtsp++;
            else if (/\/rtp\//i.test(ch.url)) rtp++;
        });

        return {
            channels,
            groups,
            stats: { total: channels.length, groups: groups.length, catchup, fcc, rtsp, rtp },
        };
    }

    async function fetchPlaylist(path) {
        const candidates = [window.SDU.DATA_BASE + path];
        if (window.SDU.DATA_BASE.indexOf(window.SDU.SITE_ORIGIN) !== 0) {
            candidates.push(window.SDU.SITE_ORIGIN + '/sd-iptv/' + path);
        }
        candidates.push('https://cdn.jsdelivr.net/gh/sggc/SDU-IPTV-PRO@main/' + path);

        let lastError;
        for (const url of candidates) {
            try {
                const resp = await fetch(url, { redirect: 'follow' });
                if (!resp.ok) throw new Error('HTTP ' + resp.status);
                const text = await resp.text();
                if (!text.trim()) throw new Error('内容为空');
                const parsed = parseM3U(text);
                if (!parsed.channels.length) throw new Error('未解析到频道');
                return parsed;
            } catch (err) {
                lastError = err;
            }
        }
        throw lastError || new Error('网络异常');
    }

    async function loadChannels() {
        const { variant } = currentVariant();
        const path = currentPath();
        const token = ++loadToken;

        resetChannelUi();
        setChannelState('loading', '<span class="spinner"></span><span>正在加载频道列表...</span>');

        let data = channelCache.get(path);
        if (!data) {
            try {
                data = await fetchPlaylist(path);
                channelCache.set(path, data);
            } catch (err) {
                if (token !== loadToken) return;
                showLoadError(err && err.message ? err.message : '未知错误');
                return;
            }
        }
        if (token !== loadToken) return;

        currentData = data;
        renderGroupOptions(data);
        renderStats(data, variant);
        applyChannelFilter();
    }

    function showLoadError(message) {
        el.chCount.textContent = '--';
        setChannelState('error',
            '<div>频道列表加载失败：' + escapeHtml(message) + '</div>' +
            '<div style="color:#94a3b8;font-size:12px">可能是网络波动或上游暂不可用，可点击重试</div>');
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'retry-btn';
        retry.textContent = '重新加载';
        retry.addEventListener('click', () => loadChannels());
        el.chState.appendChild(retry);
    }

    function renderGroupOptions(data) {
        const counts = new Map();
        data.channels.forEach((ch) => counts.set(ch.group, (counts.get(ch.group) || 0) + 1));
        el.groupFilter.innerHTML = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = '全部分组（' + data.channels.length + '）';
        el.groupFilter.appendChild(allOpt);
        data.groups.forEach((g) => {
            const opt = document.createElement('option');
            opt.value = g;
            opt.textContent = g + '（' + (counts.get(g) || 0) + '）';
            el.groupFilter.appendChild(opt);
        });
    }

    function renderStats(data, variant) {
        const s = data.stats;
        const chips = [
            ['blue', '共 ' + s.total + ' 个频道'],
            ['gray', s.groups + ' 个分组'],
        ];
        if (s.catchup) chips.push(['green', '回看支持 ' + s.catchup]);
        if (s.fcc) chips.push(['amber', 'FCC 支持 ' + s.fcc]);
        const protoCount = variant.protocol === 'RTSP' ? s.rtsp : variant.protocol === 'RTP' ? s.rtp : (s.total - s.rtsp - s.rtp);
        if (protoCount > 0) chips.push(['gray', variant.protocol + ' 流 ' + protoCount]);
        el.chStats.innerHTML = '';
        chips.forEach(([tone, text]) => {
            const chip = document.createElement('span');
            chip.className = 'stat-chip ' + tone;
            chip.textContent = text;
            el.chStats.appendChild(chip);
        });
    }

    /* ── 频道渲染（头像用首字母，避免每人加载数百张台标请求） ── */
    function avatarText(name) {
        const n = (name || '').trim();
        const cctv = n.match(/^CCTV[-\s]?([0-9]{1,2}\+?)/i);
        if (cctv) return 'C' + cctv[1];
        const cn = n.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
        return (cn || n || '?').slice(0, 2).toUpperCase();
    }

    function avatarColorIndex(text) {
        let hash = 0;
        for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
        return hash % 6;
    }

    function channelProtocol(url) {
        if (/^rtsp:\/\//i.test(url)) return 'RTSP';
        if (/\/rtp\//i.test(url)) return 'RTP';
        return 'HTTP';
    }

    function applyChannelFilter() {
        if (!currentData) return;
        const keyword = el.chSearch.value.trim().toLowerCase();
        const group = el.groupFilter.value;

        const list = currentData.channels.filter((ch) => {
            if (group !== 'all' && ch.group !== group) return false;
            if (keyword) {
                const hay = (ch.name + ' ' + ch.tvgName + ' ' + ch.group).toLowerCase();
                if (!hay.includes(keyword)) return false;
            }
            return true;
        });

        renderChannels(list);

        const total = currentData.channels.length;
        el.chCount.textContent = (keyword || group !== 'all')
            ? list.length + ' / ' + total
            : String(total);

        if (!list.length) {
            setChannelState('empty', '没有匹配的频道，试试更换关键词或分组');
        } else {
            setChannelState('hidden', '');
        }
    }

    function renderChannels(list) {
        const frag = document.createDocumentFragment();
        list.forEach((ch) => {
            const card = document.createElement('div');
            card.className = 'ch-card';

            const avatarTextValue = avatarText(ch.name);
            const logo = document.createElement('div');
            logo.className = 'ch-logo av-' + avatarColorIndex(avatarTextValue);
            const fallback = document.createElement('span');
            fallback.className = 'ch-logo-fallback';
            fallback.textContent = avatarTextValue;
            logo.appendChild(fallback);

            const info = document.createElement('div');
            info.className = 'ch-info';

            const name = document.createElement('div');
            name.className = 'ch-name';
            name.textContent = ch.name;
            name.title = ch.name + (ch.tvgName ? '（' + ch.tvgName + '）' : '');

            const meta = document.createElement('div');
            meta.className = 'ch-meta';
            const group = document.createElement('span');
            group.className = 'ch-group';
            group.textContent = ch.group;
            const tags = document.createElement('span');
            tags.className = 'ch-tags';
            if (ch.catchup) tags.appendChild(makeMiniTag('catchup', '回看'));
            if (ch.fcc) tags.appendChild(makeMiniTag('fcc', 'FCC'));
            tags.appendChild(makeMiniTag('proto', channelProtocol(ch.url)));
            meta.append(group, tags);

            info.append(name, meta);

            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'ch-copy';
            copyBtn.textContent = '复制';
            copyBtn.title = '复制该频道播放地址（仅内网可用）';
            copyBtn.addEventListener('click', () => {
                copyText(ch.url).then((ok) => {
                    showToast(ok ? '已复制频道播放地址（仅内网可用）' : '复制失败，请手动复制');
                });
            });

            card.append(logo, info, copyBtn);
            frag.appendChild(card);
        });
        el.channelGrid.innerHTML = '';
        el.channelGrid.appendChild(frag);
    }

    function makeMiniTag(kind, text) {
        const tag = document.createElement('span');
        tag.className = 'mini-tag ' + kind;
        tag.textContent = text;
        return tag;
    }

    /* ── 工具函数 ── */
    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
        }
        return Promise.resolve(legacyCopy(text));
    }

    function legacyCopy(text) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (_) {
            return false;
        }
    }

    let toastTimer = null;
    function showToast(message) {
        el.toast.textContent = message;
        el.toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
    }

    /* ── 事件绑定与启动 ── */
    el.btnCopySub.addEventListener('click', () => {
        const url = el.subUrl.value;
        if (!url) return;
        copyText(url).then((ok) => {
            const route = ROUTES.find((r) => r.id === state.route);
            showToast(ok ? '已复制订阅链接（' + (route ? route.label : '') + '）' : '复制失败，请长按/手动复制');
        });
    });

    el.chSearch.addEventListener('input', applyChannelFilter);
    el.groupFilter.addEventListener('change', applyChannelFilter);

    renderAll();
    loadChannels();
})();
