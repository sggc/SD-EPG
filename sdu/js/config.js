/* 山东IPTV直播源 - 静态配置（数据源：github.com/sggc/SDU-IPTV-PRO） */
(function () {
    'use strict';

    const CITY_ALL = [
        'Jinan', 'Qingdao', 'Zibo', 'Zaozhuang', 'Dongying', 'Yantai', 'Weifang', 'Jining',
        'Taian', 'Weihai', 'Rizhao', 'Linyi', 'Dezhou', 'Liaocheng', 'Binzhou', 'Heze',
    ];

    const CITIES = {
        Jinan: '济南', Laiwu: '莱芜', Qingdao: '青岛', Zibo: '淄博', Zaozhuang: '枣庄',
        Dongying: '东营', Yantai: '烟台', Weifang: '潍坊', Jining: '济宁', Taian: '泰安',
        Weihai: '威海', Rizhao: '日照', Linyi: '临沂', Dezhou: '德州', Liaocheng: '聊城',
        Binzhou: '滨州', Heze: '菏泽',
    };

    const SITE_ORIGIN = 'https://sggc.zz.cd';

    // 页面同源代理前缀：正式域名走 /sd-iptv/；GitHub Pages 备用入口 / 本地预览直接走本站域名
    const DATA_BASE = (location.hostname === 'sggc.zz.cd' ? '/sd-iptv/' : SITE_ORIGIN + '/sd-iptv/');

    const REPO_RAW = 'https://raw.githubusercontent.com/sggc/SDU-IPTV-PRO/main/';

    // 仅保留第三方线路；“本站加速”（/sd-iptv/）暂不对订阅链接开放，避免订阅流量消耗 Cloudflare Worker 每日配额
    const ROUTES = [
        { id: 'ghproxy', label: 'gh-proxy', build: (p) => 'https://gh-proxy.org/' + REPO_RAW + p },
        { id: 'jsdelivr', label: 'jsDelivr', build: (p) => 'https://cdn.jsdelivr.net/gh/sggc/SDU-IPTV-PRO@main/' + p },
        { id: 'github', label: 'GitHub 直连', build: (p) => REPO_RAW + p },
    ];

    const HUAWEI_CITIES = ['Jinan', 'Zibo', 'Zaozhuang', 'Dongying', 'Jining', 'Taian', 'Linyi', 'Dezhou', 'Liaocheng', 'Binzhou', 'Heze'];
    const ZTE_CITIES = ['Qingdao', 'Yantai', 'Weifang', 'Weihai', 'Rizhao'];
    const SDU_MULTICAST_CITIES = ['Jinan', 'Laiwu'].concat(CITY_ALL.filter((c) => c !== 'Jinan'));

    const OPERATORS = [
        {
            id: 'SDU',
            code: 'SDU',
            name: '山东联通',
            shortName: '联通',
            icon: 'img/unicom.png',
            desc: '联通宽带内网 · 组播（各地市独立维护）',
            variants: [
                {
                    id: 'multicast', label: '组播', desc: '独立维护 · 含莱芜', kind: 'multicast', protocol: 'RTP',
                    root: 'SDU-Multicast.m3u', dir: 'SDU-Multicast', prefix: 'SDU-Multicast',
                    rootLabel: '通用（潍坊版）',
                    rootNote: '通用清单为潍坊版；其余地市为独立维护版本，频道与组播地址各地市不同。',
                    cities: SDU_MULTICAST_CITIES.slice(),
                },
                {
                    id: 'unicast', label: '单播', desc: '已失效 · 仅留档', kind: 'unicast', protocol: 'RTSP',
                    status: 'deprecated',
                    root: 'SDU-Unicast.m3u', dir: 'SDU-Unicast', prefix: 'SDU-Unicast',
                    rootLabel: '通用（已失效）',
                    rootNote: '源仓库已标注该单播源失效，仅作历史留档，不建议用于播放。',
                    cities: ['Yantai'],
                },
            ],
        },
        {
            id: 'SDT',
            code: 'SDT',
            name: '山东电信',
            shortName: '电信',
            icon: 'img/telecom.png',
            desc: '电信宽带内网 · 单播 / RTSP / 组播',
            variants: [
                {
                    id: 'unicast', label: '单播 HTTP', desc: '16 地市', kind: 'unicast', protocol: 'HTTP',
                    root: 'SDT-Unicast.m3u', dir: 'SDT-Unicast', prefix: 'SDT-Unicast',
                    cities: CITY_ALL.slice(),
                },
                {
                    id: 'unicast-rtsp', label: '单播 RTSP', desc: '16 地市', kind: 'unicast', protocol: 'RTSP',
                    root: 'SDT-Unicast-Rtsp.m3u', dir: 'SDT-Unicast-Rtsp', prefix: 'SDT-Unicast-Rtsp',
                    cities: CITY_ALL.slice(),
                },
                {
                    id: 'multicast', label: '组播', desc: '16 地市', kind: 'multicast', protocol: 'RTP',
                    root: 'SDT-Multicast.m3u', dir: 'SDT-Multicast', prefix: 'SDT-Multicast',
                    cities: CITY_ALL.slice(),
                },
            ],
        },
        {
            id: 'SDM',
            code: 'SDM',
            name: '山东移动',
            shortName: '移动',
            icon: 'img/mobile.png',
            desc: '移动宽带内网 · 单播 / 组播（华为·中兴）',
            variants: [
                {
                    id: 'unicast', label: '单播 HTTP', desc: '16 地市', kind: 'unicast', protocol: 'HTTP',
                    root: 'SDM-Unicast.m3u', dir: 'SDM-Unicast', prefix: 'SDM-Unicast',
                    cities: CITY_ALL.slice(),
                },
                {
                    id: 'unicast-rtsp', label: '单播 RTSP', desc: '16 地市', kind: 'unicast', protocol: 'RTSP',
                    root: 'SDM-Unicast-Rtsp.m3u', dir: 'SDM-Unicast-Rtsp', prefix: 'SDM-Unicast-Rtsp',
                    cities: CITY_ALL.slice(),
                },
                {
                    id: 'multicast-huawei', label: '组播 · 华为', desc: '华为平台 · 11 地市', kind: 'multicast', protocol: 'RTP',
                    root: 'SDM-Multicast-Huawei.m3u', dir: 'SDM-Multicast-Huawei', prefix: 'SDM-Multicast-Huawei',
                    cities: HUAWEI_CITIES.slice(),
                },
                {
                    id: 'multicast-zte', label: '组播 · 中兴', desc: '中兴平台 · 5 地市', kind: 'multicast', protocol: 'RTP',
                    root: 'SDM-Multicast-ZTE.m3u', dir: 'SDM-Multicast-ZTE', prefix: 'SDM-Multicast-ZTE',
                    cities: ZTE_CITIES.slice(),
                },
            ],
        },
    ];

    const DEFAULT_STATE = { op: 'SDU', type: 'multicast', city: 'general', route: 'ghproxy' };

    function getOperator(opId) {
        return OPERATORS.find((op) => op.id === opId) || OPERATORS[0];
    }

    function getVariant(op, typeId) {
        return op.variants.find((v) => v.id === typeId) || op.variants[0];
    }

    function playlistPath(variant, city) {
        if (city === 'general') return variant.root;
        return variant.dir + '/' + variant.prefix + '-' + city + '.m3u';
    }

    function routeUrl(routeId, path) {
        const route = ROUTES.find((r) => r.id === routeId) || ROUTES[0];
        return route.build(path);
    }

    window.SDU = {
        CITY_ALL,
        CITIES,
        SITE_ORIGIN,
        DATA_BASE,
        ROUTES,
        OPERATORS,
        DEFAULT_STATE,
        getOperator,
        getVariant,
        playlistPath,
        routeUrl,
    };
})();
