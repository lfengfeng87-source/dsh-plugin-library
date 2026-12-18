# dsh-plugin-library

DeepSeek Harness（dsh）的**实时插件库**插件：把社区插件索引聚合到一个可搜索、可分类的库里，提供 Web 设置页和 HTTP API，每条插件都带一键安装命令。

## 实时数据源

| 源 | 地址 | 说明 |
|---|---|---|
| `awesome` | `https://dshmarket.com/index.json`（备用 `awesome-dsh-plugin.com/index.json`） | Awesome DSH Plugin 精选索引，含中英描述、分类、版本与 `engines.dsh` |
| `yuyu` | `https://fan-geo.com/private-idx-c313ab939797161134412515e07558ebd4ae6fc0/index.json` | **鱼鱼市场**索引（与 `@yuyu/plugin-market` 预置源一致），含 `self`/`curated` 分组；git 源带固定 commit，安装命令形如 `dsh plugin --profile web add "https://fan-geo.com/plugins-git/<repo>.git#<commit>"`，npm 源走公共 registry |
| `npm` | `https://registry.npmjs.org/-/v1/search?text=keywords:dsh-plugin` | npm 上带 `dsh-plugin` 关键字的包，含周下载量、许可证、版本 |
| `github` | `https://api.github.com/search/repositories?q=topic:dsh-plugin` | GitHub `dsh-plugin` 标签仓库，含 Star、更新时间、许可证；**建议配置 `GITHUB_TOKEN`**，未认证时受共享 IP 限流（10 次/分钟） |

四个源并行拉取、按 id / 仓库 / npm 包名 / git 地址多键合并去重；任一源失败时保留该源上一次的数据并标记 `stale`，不影响其他源。安装命令优先级：npm 包名 > 锁定 commit 的 git 源 > `github:owner/repo`。

- 缓存文件：`$DSH_HOME/plugin-library/cache.json`
- 默认 TTL 10 分钟（过期后请求自动刷新）；后台每 30 分钟检查一次；页面「刷新索引」按钮立即全量拉取。

## 安装

本地路径（开发调试）：

```bash
dsh plugin --profile web add file:C:/path/to/dsh-plugin-library -w
```

GitHub（发布后）：

```bash
dsh plugin --profile web add github:lfengfeng87-source/dsh-plugin-library -w
```

重启 DeepSeek Harness 后，进入 **设置 → 插件库**，即可搜索、按分类与来源（鱼鱼市场 / Awesome / npm / GitHub）筛选、排序、复制安装命令；鱼鱼市场的条目还会显示「鱼鱼自研 / 鱼鱼精选」和锁定 commit 标签。

## 配置（环境变量）

| 变量 | 默认 | 说明 |
|---|---|---|
| `DSH_HOME` | `~/.dsh` | 缓存目录所在根 |
| `DSH_PLUGIN_LIBRARY_TTL_MS` | `600000` | 缓存有效期（毫秒） |
| `DSH_PLUGIN_LIBRARY_AUTO_MS` | `1800000` | 后台自动刷新间隔（毫秒） |
| `DSH_PLUGIN_LIBRARY_TIMEOUT_MS` | `30000` | 单个源请求超时 |
| `DSH_PLUGIN_LIBRARY_NPM_PAGES` | `2` | npm 搜索拉取页数（每页 250） |
| `DSH_PLUGIN_LIBRARY_GITHUB_PAGES` | `2` | GitHub 搜索拉取页数（每页 100） |
| `DSH_PLUGIN_LIBRARY_YUYU_URLS` | 鱼鱼预置索引 | 逗号分隔，覆盖鱼鱼市场索引地址（镜像 / 自建源） |
| `GITHUB_TOKEN` | — | 可选，提高 GitHub API 限额并拿到 Star 数据 |

## HTTP API

基址 `/plugin-library/api`，全部要求宿主认证（`auth: required`）。

| 方法与路径 | 说明 |
|---|---|
| `GET /health` | 健康检查 |
| `GET /status` | 索引时间、总数、各源状态、分类统计 |
| `GET /categories` | 分类及数量 |
| `GET /plugins?q=&category=&source=&sort=&page=&pageSize=&refresh=1` | 搜索/筛选/分页；`sort` 支持 `stars`（默认）、`downloads`、`updated`、`name`、`relevance`（有关键词时默认） |
| `GET /plugins/:id` | 插件详情（`id` 通常是 `owner/repo` 小写；纯 git 源为 `git:<host>/<path>`，纯 npm 源为 `npm:<name>`） |
| `POST /refresh` | 立即重新拉取，可传 `{"sources":["awesome","yuyu","npm","github"]}` 只刷指定源 |

## 开发与验证

```bash
npm run check        # 语法检查
npm run build:client # 由 client/index.js 生成 client/bundle.js
npm test             # 单元测试（node:test，无需网络）
npm run sync -- --refresh   # 命令行直接拉取一次
npm run sync -- --q memory --limit 10
```

## 目录结构

```text
dsh-plugin-library/
├─ package.json          # dsh.bundle.patch / dsh.client 声明
├─ cordis.patch.yml      # insert 一行 plugin-library
├─ src/
│  ├─ index.js           # 宿主插件：注册 /plugin-library/api 路由
│  └─ sync.js            # 实时拉取、归一化、合并去重、查询与缓存
├─ client/
│  ├─ index.js           # 设置页 UI（React.createElement）
│  └─ bundle.js          # 构建产物
├─ scripts/
│  ├─ build-client.mjs
│  └─ sync-cli.mjs
└─ test/smoke.test.mjs
```

## 许可

MIT
