# SD-EPG
> 時光轨車的 IPTV 指南 —— 汇聚 EPG 数据管理与 M3U 频道编辑的一站式平台

## 项目简介

SD-EPG 是一个 IPTV 电子节目指南（EPG）聚合与管理项目。它自动抓取多个来源的 EPG 数据，经清洗合并后生成标准 XMLTV 格式的 EPG 文件，供 IPTV 播放器直接订阅使用。项目通过 GitHub Actions 每日自动运行，无需服务器，前端面板部署在 GitHub Pages 上，打开即用。

## 功能特性

- **多源 EPG 聚合**：聚合 山东移动、山东广电、山东联通、海南移动、电视猫 等多源数据
- **Desc 描述注入**：提取 → 刮削 → 注入节目描述，让节目单信息更丰富
- **自动清洗**：频道名清洗、栏目前缀删除、续集编号保护等规则化处理
- **每日自动更新**：GitHub Actions 定时聚合、注入并提交

## 前端面板

主页通过自定义域名访问：**https://sggc.zz.cd/**。访问链路为 `sggc.zz.cd → Cloudflare Pages 反向代理（边缘缓存）→ GitHub Pages 源站`；源站 `https://sggc.github.io/SD-EPG/` 仍可直接访问（备用，不自动跳转）。提供四个工具入口：

| 入口 | 路径 | 说明 |
|------|------|------|
| 📺 EPG 仪表盘 | `dashboard/` | EPG 数据概览、频道列表、节目单预览、下载地址 |
| 🔄 频道管理工具 | `m3u/` | M3U 列表转换、编辑、排序、Logo 匹配、添加频道（支持 `?url=` 预填并自动解析） |
| 🔬 EPG 解析工具 | `epg-parser/` | XML/GZ 节目单解析，频道与节目数据浏览分析 |
| 📡 山东IPTV直播源 | `sdu/` | 山东移动/电信/联通直播源筛选、订阅地址复制、频道浏览（数据来自 SDU-IPTV-PRO；页面频道读取经 `/sd-iptv/*` 代理，订阅地址提供 gh-proxy / jsDelivr / GitHub 直连，本站加速暂不开放） |

### 仪表盘功能

- **总体概览**：频道总数、节目总数、匹配率、EPG 时间范围、更新时间
- **频道列表**：分组筛选（央视 / 卫视 / 收费 / 省份等）、搜索、多种排序方式
- **节目单预览**：点击频道查看详细节目单，自动定位当前播出节目
- **匹配率统计**：展示各频道 Desc 描述的匹配情况
- **间隙检测**：检测节目时间轴间隙，只统计当天
- **EPG 下载地址**：面板内提供直连与加速下载链接，一键复制 / 下载

## EPG 下载地址

> 站点部署时 `EPG/` 目录会发布到 `/epg/`（小写），随站点一起由同一域名提供；仓库路径为 `EPG/`，分支 `main`，加速前缀 `https://gh-proxy.org/`

### 带 Desc 描述（推荐）

| 方式 | 地址 |
|------|------|
| 本站域名（推荐） | `https://sggc.zz.cd/epg/sggc-desc.xml.gz` |
| GitHub 直连 | `https://github.com/sggc/SD-EPG/raw/main/EPG/sggc-desc.xml.gz` |
| GitHub 加速 | `https://gh-proxy.org/https://github.com/sggc/SD-EPG/raw/main/EPG/sggc-desc.xml.gz` |

### 不带描述

| 方式 | 地址 |
|------|------|
| 本站域名（推荐） | `https://sggc.zz.cd/epg/sggc.xml.gz` |
| GitHub 直连 | `https://github.com/sggc/SD-EPG/raw/main/EPG/sggc.xml.gz` |
| GitHub 加速 | `https://gh-proxy.org/https://github.com/sggc/SD-EPG/raw/main/EPG/sggc.xml.gz` |

### 通用地址模板

```
本站域名：https://sggc.zz.cd/epg/{文件名}
GitHub 直连：https://github.com/sggc/SD-EPG/raw/main/EPG/{文件名}
GitHub 加速：https://gh-proxy.org/https://github.com/sggc/SD-EPG/raw/main/EPG/{文件名}
```

将 `{文件名}` 替换为 `EPG/` 目录下的任意文件即可（如 `sdm.xml.gz`、`tvmao.xml.gz` 等）。

## Cloudflare Pages 反向代理（sggc.zz.cd）

- 项目：`sdepg`（`https://sdepg.pages.dev`），源码在仓库 `cloudflare-pages/_worker.js`，为 Pages 高级模式 Worker。
- DNS：`sggc.zz.cd` 由 Yunamo 托管，`CNAME @ → sdepg.pages.dev`。
- 行为：所有请求代理到 `https://sggc.github.io/SD-EPG/`；`GET` 请求走边缘缓存（EPG 与仪表盘数据 5 分钟、静态资源 1 小时、HTML 2 分钟）。过期后先向源站发条件请求（`If-None-Match` / `If-Modified-Since`）：源站未变化（304）只刷新缓存时间戳、不重传文件，变化（200）则换用新文件；校验失败或超时 4 秒内无结果时返回旧缓存（`X-EPG-Cache: STALE`），`X-EPG-Cache` 取值为 `HIT` / `REVALIDATED` / `REFRESHED` / `MISS` / `STALE`；支持 `Range` 下载。
- `/sd-iptv/*` 例外：代理到 `sggc/SDU-IPTV-PRO` 仓库原始文件（主回源 `raw.githubusercontent.com`，超时/5xx/429/网络异常时切 `cdn.jsdelivr.net`，单项 8 秒超时），共用同一套边缘缓存（`.m3u`/台标/JSON 1 小时、浏览器 10 分钟）、ETag 304 校验与 STALE 兜底；仅允许 GET/HEAD，拒绝 `..` 路径。示例：`https://sggc.zz.cd/sd-iptv/SDM-Unicast.m3u`、`https://sggc.zz.cd/sd-iptv/SDM-Multicast-Huawei/SDM-Multicast-Huawei-Jinan.m3u`。
- 更新 Worker：需用有 `Cloudflare Pages: Edit` 权限的 API Token，在 `cloudflare-pages/` 目录执行
  `npx wrangler pages deploy . --project-name=sdepg --branch=main`（执行前设置 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`）。
- GitHub Pages 不再绑定自定义域（避免回源跳转循环），`sggc.github.io/SD-EPG/` 作为源站与备用入口。

## 文件结构

```
EPG/                 # EPG 输出文件
  sggc-desc.xml.gz      # 带描述（推荐）
  sggc.xml.gz           # 不带描述
dashboard/            # EPG 仪表盘前端
m3u/                  # 频道管理工具前端
epg-parser/           # EPG 解析工具前端
sdu/                  # 山东IPTV直播源前端（配置/页面逻辑，数据经 /sd-iptv/* 代理读取）
database/             # Desc 数据库与匹配日志
config/               # 清洗规则配置
scripts/              # 处理脚本
cloudflare-pages/     # Cloudflare Pages Worker（sggc.zz.cd 反向代理 + 缓存）
.github/workflows/    # GitHub Actions 工作流
```
