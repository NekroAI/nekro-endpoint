# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

### 2026-09 管理自动化补充（优先于下方历史描述）

- 端点管理页支持本地二维码分享：`endpointShare.ts` 统一构建访问 URL、验证 `ep-` 密钥并懒加载 `qrcode`；`EndpointQrDialog` 仅在浏览器生成 PNG，不调用外部二维码服务。已发布且启用的端点才可分享，受保护端点复用权限组密钥选择流程。


- 管理鉴权现同时支持 `Authorization: Bearer` 的网页登录会话与 `sec-` 管理密钥；生成的管理密钥实际存于 `users.apiKey`（明文），不是未使用的 `platformApiKey` 哈希列。`ep-` 只用于已发布端点。
- `/api/auth/me` 复用鉴权中间件；不要恢复输出 OAuth/session/API 密钥的调试日志。发布激活中间件必须注册在发布处理器之前。
- `scripts/epctl.py` 是使用Python标准库的通用管理客户端，状态和凭据在仓库外；规范见 `docs/OPERATIONS.md`。
- 生产部署优先沿用 Cloudflare Workers Builds 的 Git 集成。production Worker 名称显式为 `nekro-endpoint`，不要根据环境后缀另建 Worker。
- 2026-10 前端已整体重构为 Signal 设计（`docs/REDESIGN.md`）：Tailwind v4 + Radix（`frontend/src/ui/`）+ motion，MUI/emotion/UnoCSS 已移除。工作区在 `/app/*`，旧路径只做重定向；界面显示名为 Endpoints，仓库与部署名不变。
- Signal 与 MCP（`docs/REDESIGN.md` §5）：Agent 工具在 `src/agent/tools.ts`，经 `PlatformClient` 以用户的 `sec-` 密钥在进程内调用冻结的 `/api/*`，因此 `src/routes/api.ts` 绝不能引入 `src/agent/*`。工具输出必须经过 `redact()`；只读以外的工具一律需要用户确认。对话接口 `/api/signal/chat` 无状态，MCP 在 `/mcp`（自研无状态实现，不要换回会引入 ajv 的官方 SDK）。模型 API Key 用 Worker secret `AI_CONFIG_SECRET` 加密，未设置时 Signal 关闭。
- 激活申请（`src/routes/activation.ts`，表 `activation_requests`）：未激活用户在概览、设置和发布按钮处提交申请，管理员在管理页批准（同时激活）或附备注拒绝；已激活用户的待处理申请视为已批准。仍只有发布受激活限制。
- `/demo` 是浏览器内演示：同一套工作区页面运行在 `features/demo/backend.ts` 的本地模拟后端上（`lib/api.ts` 的 `installSandbox` 接管 `apiFetch`，`AuthOverrideContext` 提供访客身份，`WorkspaceBaseContext` 把 `/app` 路径映射到 `/demo`）。工作区内跳转一律写 `/app/...` 并经 `useAppPath()` 映射，不要硬编码 `/demo`。演示 Signal 是脚本（`features/demo/signal.ts`），不调用模型；数据只存在访客浏览器。新增接口时若工作区会调用，同步在演示后端补上对应响应。
- 代理端点转发请求头前会剔除值为平台凭据（`sec-`、`ep-`、会话令牌）的 `Authorization`（`src/routes/execution.ts` 的 `forwardableHeaders`），其他值照常转发；不要回退。
- 静态资源设置了 `html_handling: "none"`，`/` 由 Worker SSR，而非 `dist/client/index.html` 开发模板。
- `pnpm test:ci` 运行平台单元测试和 API 契约测试（`pnpm test:contract`：在 workerd + 真实 D1 中冻结 `/api/*`、`/e/*` 的外部行为，规范见 `docs/REDESIGN.md` §1）；修改接口导致快照变化即视为破坏外部兼容，除非有意为之并经评审；可选`pnpm test:cli`检查通用CLI，使用Python标准库；`pnpm typecheck` 使用根配置覆盖前后端。此仓库没有 `frontend/tsconfig.json`。

**NekroEndpoint** 是一个基于 Cloudflare Workers 构建的**端点编排平台**，允许用户在全球边缘节点上创建和管理 API 端点。

### 核心功能

- **三种端点类型**：
  - **静态端点**（Static）：托管文本内容、配置文件
  - **代理端点**（Proxy）：转发请求到目标 URL（如加速 GitHub raw 内容）
  - **脚本端点**（Script）：运行自定义 JavaScript 脚本（Phase 3）

- **双层密钥机制**：
  - **Platform API Key**：用户管理平台功能的凭证（创建/编辑端点、管理权限组）
  - **Endpoint Access Key**：访问已发布端点的凭证（通过权限组管理，可对外分发）

- **权限组系统**：创建权限组 → 生成访问密钥 → 端点关联权限组 → 细粒度访问控制

- **树形端点管理**：层级化组织端点，支持拖拽排序，每个节点都是完整的端点

- **用户激活制**：管理员手动激活后才能发布端点（未激活用户可创建和编辑，但不能发布）

- **管理员审查**：查看所有用户的端点树和内容，强制下线任何端点

### 技术栈

- **后端**：Hono (OpenAPI)、Cloudflare Workers、Cloudflare D1 (SQLite)
- **前端**：React 18、Tailwind CSS v4、Radix UI（shadcn 风格原语）、motion、@xyflow/react（命名空间星图）、Monaco Editor、React Router、TanStack Query、Vite
- **数据库 ORM**：Drizzle ORM
- **类型安全**：Zod（验证）、TypeScript
- **认证**：GitHub OAuth + 会话管理
- **部署**：Cloudflare Pages & Workers

## 常用开发命令

### 开发环境

```bash
# 启动全栈开发服务器（后端 :8787 + 前端 :5173）
pnpm dev

# 仅启动后端（Wrangler）
pnpm dev:backend

# 仅启动前端（Vite）
pnpm dev:frontend

# 类型检查（前后端）
pnpm typecheck
```

### 数据库操作

```bash
# 修改 schema 后生成迁移文件
pnpm db:generate

# 应用迁移（本地开发）
pnpm db:migrate

# 应用迁移（生产环境）
pnpm db:migrate:prod

# 打开 Drizzle Studio（数据库可视化工具）
pnpm db:studio

# 检查 schema 一致性
pnpm db:check

# 数据库填充（seed）
pnpm db:seed         # 本地
pnpm db:seed:prod    # 生产
```

### 构建与部署

```bash
# 构建前端（客户端 + 服务端 SSR 包）
pnpm build

# 生产构建（包含数据库迁移）
pnpm build:prod

# 部署到 Cloudflare
pnpm deploy

# 本地测试生产构建
pnpm serve:prod
```

### 测试

```bash
# 运行测试
pnpm test

# 运行特定测试文件
pnpm test <test-file-name>
```

## 核心架构原理

### 1. 混合渲染模式（开发 vs 生产）

**这是本项目最关键的架构设计，必须深刻理解。**

#### 开发模式 (`pnpm dev`)

- Hono 后端运行在 `localhost:8787`（通过 Wrangler）
- Vite 前端运行在 `localhost:5173`
- **关键机制**：所有非 API 请求到 `:8787` 都会被**代理**到 `:5173`，实现 HMR（热模块替换）
- **禁止假设**：`frontend/dist` 目录在开发环境下**不存在**

```typescript
// src/index.ts:84-97
if (c.env.NODE_ENV === "development") {
  // 代理所有前端请求到 Vite 开发服务器
  const url = new URL(c.req.url);
  url.hostname = "localhost";
  url.port = "5173";
  return fetch(url.toString());
}
```

#### 生产模式 (`pnpm deploy`)

- Vite 将前端构建到：
  - `frontend/dist/client`（静态资源）
  - `dist/server`（SSR 渲染包）
- Hono 通过 `ASSETS` binding 服务静态文件
- **动态导入**：使用 `import()` 加载构建产物，避免开发环境找不到文件导致构建失败

```typescript
// src/index.ts:116-127
const manifestModule = await import("../dist/client/.vite/manifest.json");
const { render } = await import("../dist/server/entry-server.mjs");
```

**为什么使用动态 import？** 因为这些文件只在生产构建后才存在。如果使用静态 `import`，开发环境下会立即报错导致无法启动。

### 2. 端到端类型安全（单一数据源）

**所有类型定义只在 `common/` 目录下维护一次，前后端共享。**

#### 目录结构

```
common/
├── types/index.ts              # TypeScript 类型（从 Zod 推导）
├── validators/                 # Zod Schema（验证 + 类型生成）
│   ├── endpoint.schema.ts      # 端点 Schema
│   ├── permission.schema.ts    # 权限组 Schema
│   ├── auth.schema.ts          # 认证 Schema
│   └── admin.schema.ts         # 管理员 Schema
└── config/api.ts               # 共享 API 配置
```

#### 工作流

1. **定义 Schema**（`common/validators/`）：

```typescript
export const EndpointSchema = z.object({
  id: z.string(),
  path: z.string(),
  type: z.enum(["static", "proxy", "script"]),
  // ...
});
```

2. **推导类型**（`common/types/index.ts`）：

```typescript
export type Endpoint = z.infer<typeof EndpointSchema>;
```

3. **后端使用**（`src/routes/`）：

```typescript
import { EndpointSchema } from "../../common/validators/endpoint.schema";

const route = createRoute({
  responses: {
    200: {
      content: { "application/json": { schema: EndpointSchema } },
    },
  },
});
```

4. **前端使用**（`frontend/src/hooks/`）：

```typescript
import type { Endpoint } from "../../../common/types";

export function useEndpoints() {
  return useQuery({
    queryFn: async () => {
      const res = await fetch(`${getApiBase()}/endpoints`);
      return res.json() as Promise<ApiResponse<{ tree: Endpoint[] }>>;
    },
  });
}
```

### 3. 统一路由系统

**唯一路由定义文件**：`frontend/src/routes.tsx`

客户端入口（`entry-client.tsx`）和服务端入口（`entry-server.tsx`）都使用这个文件，避免重复定义。

#### 添加新页面的步骤

1. 在 `frontend/src/features/<功能>/` 下创建页面组件（工作区页面用 `app/Page.tsx` 的 `Page` 与 `PageHeader`）
2. 在 `frontend/src/routes.tsx` 中注册：工作区页面挂在 `/app` 下并用 `lazy` 按路由拆分；公开页面挂在 `SiteLayout` 下并保持同步导入，以便完整 SSR
3. **完成** —— 无需修改任何入口文件。改动已有路径时，旧路径必须保留为 `<Navigate>` 重定向

### 4. 数据库 Schema 与迁移

**单一数据源**：`src/db/schema.ts`

#### 核心数据表

根据设计文档（`design.md`），项目包含以下数据表：

- **users**：用户表（GitHub ID、用户名、邮箱、角色、激活状态、Platform API Key）
- **userSessions**：会话表（token、过期时间）
- **endpoints**：端点表（支持树形结构，`parent_id` 字段）
  - `path`：相对路径（如 `/clash-config`）
  - `type`：`static` | `proxy` | `script`
  - `config`：JSON 配置（根据类型不同结构不同）
  - `access_control`：`public` | `authenticated`
  - `required_permission_groups`：JSON array of group IDs
  - `is_published`：是否已发布
  - `sort_order`：排序字段（支持手动拖拽排序）
- **permissionGroups**：权限组表
- **accessKeys**：访问密钥表（格式：`ep-<32位随机字符串>`）
- **envVars**：环境变量表（加密存储）
- **accessLogs**：访问日志表（统计端点访问情况）

#### 迁移工作流

```bash
# 1. 修改 src/db/schema.ts
# 2. 生成迁移文件
pnpm db:generate

# 3. 查看生成的 SQL（drizzle/ 目录）
# 4. 应用迁移
pnpm db:migrate         # 本地
pnpm db:migrate:prod    # 生产
```

### 5. 设计系统（Signal）

**令牌单一来源**：`frontend/src/design/tokens.css`（暗色 Deep Field / 亮色 Lab Paper），在 `frontend/src/styles.css` 中映射为 Tailwind 主题（`bg-surface-1`、`text-ink-2`、`text-signal`、`bg-pass-soft` 等）。

#### 规则

1. **只用语义令牌**：组件不得硬编码颜色，也**不得判断当前主题**；明暗切换只靠 `<html data-theme>` 选择 CSS 变量。唯一例外是无法读取 CSS 变量的第三方库（Monaco、sonner），通过 `useAppTheme().themeMode` 传参。
2. **语义色有含义**：`signal` = 公开/已发布，`pass` = 鉴权/通行卡/权限组，`route` = 代理与上游，`caution`/`danger` = 注意/破坏性操作。品牌渐变只用于品牌标识、通行卡和落地页。
3. **原语在 `frontend/src/ui/`**：基于 Radix 的 Button、Dialog、DropdownMenu、Select、Tabs、Switch、Segmented、Field 等。新组件优先复用，确认操作用 `useConfirm()`，提示用 `toast`。
4. **动效**：预设在 `design/motion.ts`；只表达状态变化，不做持续循环的装饰动画；组件从 `motion/react` 导入 `m as motion`（`LazyMotion strict` 会拒绝完整版 `motion`）。
5. **主题偏好**：`useAppTheme()` 提供 `preference`（dark/light/system）与 `setPreference`；首屏主题由 `src/utils/htmlTemplate.ts` 的 `THEME_BOOT_SCRIPT` 在 hydrate 前写入，避免闪烁。

### 6. 认证与权限系统

#### 认证流程

**GitHub OAuth → Session Token → Cookie 认证**

#### 后端 API（`src/routes/auth.ts`）

- `GET /api/auth/github` - 生成 GitHub OAuth 授权 URL
- `GET /api/auth/github/callback` - 处理 OAuth 回调，创建会话
- `GET /api/auth/me` - 获取当前用户信息（需认证）
- `POST /api/auth/logout` - 登出（需认证）
- `POST /api/auth/regenerate-key` - 重新生成 Platform API Key（需认证）

#### 前端 Hook（`frontend/src/hooks/useAuth.ts`）

```typescript
const { user, isAuthenticated, isLoading, login, logout, refetch } = useAuth();
```

- 跨标签页同步（通过 `localStorage` + `storage-event`）
- SSR 安全的 localStorage 封装（`utils/storage.ts`）

#### 中间件（`src/middleware/`）

1. **authMiddleware**：验证会话 token，注入用户信息到 context
2. **activationMiddleware**：检查用户是否已激活
   - **仅应用于**：`/api/endpoints/:id/publish`（发布端点）
   - **不应用于**：创建、编辑、删除端点等管理接口
3. **adminMiddleware**：验证管理员角色

#### 用户激活机制

根据设计文档：

- **未激活用户**：可以创建、编辑端点，管理权限组，查看所有界面
- **唯一限制**：无法**发布**端点（`is_published` 字段无法设为 `true`）
- **激活后**：可以发布端点，使其通过 `/e/:username/:path` 访问

### 7. API 开发标准流程

**必须遵循以下模式**：

#### Step 1：定义 Schema（`common/validators/`）

```typescript
// common/validators/feature.schema.ts
import { z } from "zod";

export const CreateFeatureSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["typeA", "typeB"]),
});

export const FeatureSchema = CreateFeatureSchema.extend({
  id: z.string(),
  createdAt: z.string().datetime(),
});
```

#### Step 2：推导类型（`common/types/index.ts`）

```typescript
export type Feature = z.infer<typeof FeatureSchema>;
export type CreateFeatureInput = z.infer<typeof CreateFeatureSchema>;
```

#### Step 3：创建路由（`src/routes/feature.ts`）

```typescript
import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import { FeatureSchema, CreateFeatureSchema } from "../../common/validators/feature.schema";

const app = new OpenAPIHono();

const createRoute = createRoute({
  method: "post",
  path: "/features",
  request: {
    body: {
      content: {
        "application/json": { schema: CreateFeatureSchema },
      },
    },
  },
  responses: {
    201: {
      content: {
        "application/json": { schema: FeatureSchema },
      },
      description: "创建成功",
    },
  },
  tags: ["Features"],
});

app.openapi(createRoute, async (c) => {
  const data = c.req.valid("json");
  const db = c.get("db");

  // 实现业务逻辑
  const result = await db.insert(features).values(data).returning();

  return c.json(result[0], 201);
});

export default app;
```

#### Step 4：注册路由（`src/routes/api.ts`）

```typescript
import feature from "./feature";

const api = new OpenAPIHono().use("*", dbMiddleware).route("/features", feature);
// ...其他路由
```

#### Step 5：创建前端数据 Hook（`frontend/src/features/<功能>/api.ts`）

```typescript
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Feature, CreateFeatureInput } from "../../../../common/types";
import { requestData } from "../../lib/api";

export function useCreateFeature() {
  const client = useQueryClient();
  return useMutation({
    // requestData 自动携带会话、解析 { success, data } 信封，失败时抛出 ApiError
    mutationFn: (input: CreateFeatureInput) =>
      requestData<{ feature: Feature }>("/features", { method: "POST", body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["signal", "features"] }),
  });
}
```

### 8. SSR 兼容性（Cloudflare Workers 专属）

#### 关键配置（`frontend/vite.config.mts`）

`ssr.noExternal` 列出需要被 Vite 打进 SSR 包的 React UI 库（当前为 react-router-dom、radix-ui、motion、sonner、cmdk、lucide-react）。新增在 SSR 路径上渲染的 React 库时加入此列表；只在客户端懒加载的库（Monaco、@xyflow/react）无需加入。

#### Assets Binding（`wrangler.jsonc`）

```jsonc
{
  "assets": {
    "binding": "ASSETS",
    "directory": "./dist/client",
    "html_handling": "none",
  },
}
```

- 使用现代化的 `assets` binding（**禁止**使用已废弃的 `site.bucket`）
- 生产环境通过 `c.env.ASSETS.fetch()` 服务静态文件

### 9. 树形端点管理（NekroEndpoint 特色功能）

根据设计文档，端点采用**纯粹的层次结构**：

#### 数据模型

```typescript
// endpoints 表
{
  id: string,
  parent_id: string | null,  // null 表示根节点
  path: string,              // 相对路径，如 /api/config
  name: string,              // 显示名称
  type: 'static' | 'proxy' | 'script',
  sort_order: number,        // 手动排序
  // ...
}
```

#### 排序规则

1. **优先**：按 `sort_order` 字段排序（用户手动拖拽后更新）
2. **其次**：按名称字母顺序（中文按拼音）

#### 树结构特点

- **每个节点都是完整的端点**，无论是否有子节点
- 有子节点的端点（容器节点）：既可以配置自己的内容，也可以包含子端点
- 无子节点的端点（叶子节点）：仅配置自己的内容
- 类型只是端点的属性，与树结构无关

#### 前端实现（`frontend/src/features/endpoints/`）

- 命名空间由**路径前缀**推导（`namespace.ts`），目录是路径段而不是端点；列表视图（`ListView`）与星图视图（`MapView`，@xyflow/react + d3-hierarchy 放射布局）共享选中与筛选状态
- 选中状态由 URL 决定：`/app/endpoints/<端点路径>?tab=content|settings|share`
- Focus Sheet 中编辑内容（草稿 + ⌘S 保存）、设置与分享；列表/创建/更新返回的 `config` 是 JSON 字符串、详情返回对象，统一在 `model.ts` 的 `toView` 中解析

### 10. 权限组与访问密钥系统

根据设计文档，这是 Phase 2 的核心功能。

#### 数据流

```
用户 → 权限组 → 访问密钥
           ↓
         端点
```

#### 使用流程

1. **创建权限组**：如 "VIP客户"、"免费试用"
2. **生成访问密钥**：
   - 格式：`ep-<32位随机字符串>`
   - 支持备注（`description`）
   - 支持到期时间（`expires_at`）
   - 明文存储于 `access_keys.key_value`；创建响应和密钥列表接口都会返回明文 `keyValue`（分享功能依赖它，属于兼容契约）
3. **端点关联权限组**：在端点的 `required_permission_groups` 字段中指定
4. **客户端访问**：携带密钥访问端点
   - HTTP Header: `X-Access-Key: ep-xxx`
   - 或 Query 参数: `?access_key=ep-xxx`
   - 不支持 `Authorization: Bearer ep-xxx` 或 `?token=`（契约测试已锁定）

#### API 设计（参考 design.md）

- `GET /api/permission-groups` - 列出权限组
- `POST /api/permission-groups` - 创建权限组
- `POST /api/permission-groups/:groupId/keys` - 生成访问密钥
- `POST /api/access-keys/:id/revoke` - 撤销密钥

### 11. 端点执行层（公开访问）

#### 访问路径

```
/e/:username/:path/*
```

例如：`https://ep.nekro.ai/e/alice/clash-config`

#### 执行逻辑（`src/routes/execution.ts`）

1. 解析用户名和路径
2. 查询数据库获取端点配置
3. 检查发布状态（`is_published`）
4. 验证访问控制：
   - `public`：直接返回
   - `authenticated`：验证 Access Key
5. 根据端点类型执行：
   - **static**：返回 `config.content`
   - **proxy**：转发到 `config.target_url_template`
   - **script**：执行沙箱脚本（Phase 3）
6. 记录访问日志（`accessLogs` 表）

## 常见开发任务

### 添加新的 API 端点

1. 在 `src/db/schema.ts` 中定义数据表（如需要）
2. 运行 `pnpm db:generate && pnpm db:migrate`
3. 在 `common/validators/` 中创建 Zod Schema
4. 在 `common/types/index.ts` 中推导类型
5. 在 `src/routes/` 中创建路由文件，使用 `createRoute`
6. 在 `src/routes/api.ts` 中注册路由
7. 在 `frontend/src/hooks/` 中创建 React Query hook
8. 访问 `http://localhost:8787/doc` 查看 Swagger 文档

### 添加新页面

见上文「统一路由系统」：页面放在 `frontend/src/features/<功能>/`，在 `frontend/src/routes.tsx` 注册。数据请求统一用 `frontend/src/lib/api.ts` 的 `request` / `requestData`。

### 保护路由（需要认证）

**后端**：

```typescript
import { authMiddleware } from "../middleware/auth";

protectedRoutes.use("/*", authMiddleware);
```

**前端**：

```typescript
const { isAuthenticated } = useAuth();
if (!isAuthenticated) return <Navigate to="/" />;
```

### 仅限管理员访问

**后端**：

```typescript
import { adminMiddleware } from "../middleware/admin";

adminRoutes.use("/*", adminMiddleware);
```

### 调试生产构建

```bash
# 本地模拟生产环境
pnpm serve:prod

# 或手动执行
pnpm build
wrangler dev --env production
```

## 环境变量配置

### 本地开发（`.dev.vars`）

```bash
GITHUB_CLIENT_ID=your_github_oauth_client_id
GITHUB_CLIENT_SECRET=your_github_oauth_client_secret
APP_BASE_URL=http://localhost:8787
SESSION_SECRET=your_session_secret
ENCRYPTION_KEY=your_encryption_key
```

### 生产环境（Cloudflare Dashboard 或 `wrangler.jsonc`）

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `APP_BASE_URL`
- `SESSION_SECRET`
- `ENCRYPTION_KEY`
- `NODE_ENV`（自动设为 "production"）

## 项目特定规则

### 必须遵守

1. **更新文档**：架构变更后，立即更新 `.cursor/rules/global.mdc`
2. **统一路由**：始终使用 `frontend/src/routes.tsx` 定义路由
3. **Schema 优先**：先在 `common/validators/` 定义 Zod Schema，再实现 API
4. **禁止直接操作 DOM**：使用 React 声明式编程（入口文件除外）
5. **使用设计令牌**：只用 `design/tokens.css` 的语义令牌，禁止在组件中判断主题
6. **类型导入**：从 `common/types/` 导入类型，从 `common/validators/` 导入 Schema
7. **统一响应格式**：

```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: { code?: string; message?: string; details?: unknown };
}
```

8. **禁止 Hacky 修复**：不使用 `@ts-ignore`，从根源解决问题
9. **SSR 安全**：所有 `localStorage` 操作使用 `utils/storage.ts` 封装
10. **激活中间件**：仅对发布端点应用 `activationMiddleware`，不阻止管理操作
11. **PR 与外部留痕操作需授权**：未经开发者明确允许，不得对任何仓库（fork 或上游）的 PR 执行创建、关闭、重开、合并、编辑、评论等操作；删除远程分支、强推、部署等不可逆远程操作同理。PR 开关与评论会在仓库时间线留下任何人都无法删除的永久记录。

### 禁止行为

1. ❌ 假设开发环境下 `frontend/dist` 存在
2. ❌ 使用废弃的 `site.bucket` 配置
3. ❌ 在前端 hooks 中重复定义类型
4. ❌ 硬编码 API 基础路径（使用 `getApiBase()`）
5. ❌ 遗漏 `ssr.noExternal` 声明；在客户端代码中运行时引入 `common/validators`（会把 zod 与 OpenAPI 生成器打进前端包，只用 `import type`）
6. ❌ 跳过 Schema 生成直接修改数据库
7. ❌ 阻止未激活用户创建/编辑端点（仅限制发布）

### 遇到构建问题时

1. **开发环境失败**：检查 Wrangler 日志，确认代理到 `:5173` 正常
2. **生产 SSR 失败**：检查 `dist/server/` 是否存在，验证 `ssr.noExternal` 配置
3. **资源加载失败**：检查 `wrangler.jsonc` 的 `assets` binding，验证 MIME 类型
4. **类型错误**：运行 `pnpm typecheck`

### Cloudflare Workers 特性

1. **无 Node.js API**：不能使用 `fs`、`path`、`process`（除非通过 `nodejs_compat` flag）
2. **冷启动优化**：保持 bundle 体积小，使用动态 import
3. **静态资源**：通过 `ASSETS` binding 服务 `dist/client` 文件
4. **数据库**：D1 基于 SQLite，使用 Drizzle ORM
5. **Bindings**：通过 `c.env.DB`、`c.env.ASSETS` 访问

## 文档体系

- **README.md**：快速开始（5分钟）
- **docs/INSTALLATION.md**：详细安装指南
- **docs/AUTHENTICATION.md**：GitHub OAuth 集成
- **docs/DEVELOPMENT.md**：日常开发流程
- **docs/API_GUIDE.md**：完整 API 开发指南
- **docs/THEMING.md**：主题系统定制
- **docs/DEPLOYMENT.md**：生产部署
- **docs/PROJECT_STRUCTURE.md**：代码架构和类型系统
- **docs/SEO_GUIDE.md**：SEO 配置
- **.cursor/trace/design.md**：NekroEndpoint 产品设计文档（总设计规范）
- **.cursor/rules/global.mdc**：AI 助手工作指导手册

添加新功能时，同步更新相关文档。

## 系统初始化

**首次部署后，必须访问 `/init` 页面完成管理员分配。**

#### 初始化流程

1. 访问 `http://localhost:8787/init`（或生产环境 `/init`）
2. 系统检查是否存在管理员
3. 如果无用户：点击 "使用 GitHub 登录" 注册
4. 从用户列表中选择一个用户，点击 "设置为管理员"
5. 系统设置用户为管理员（`role='admin'`）并激活（`is_activated=true`）
6. 3秒后自动跳转到首页
7. 初始化完成后，`/init` 端点被禁用（安全措施）

这种可视化方式替代了手动执行 SQL 命令。

## API 基础路径配置

**集中化配置**（`common/config/api.ts`）：

- 生产环境（SSR）：`/api`
- 开发环境：`http://localhost:8787/api`

**始终**使用 `getApiBase()` 获取基础路径，**禁止**硬编码。

## 关键文件索引

- **入口**：`src/index.ts` - Hono 应用主入口
- **API 注册**：`src/routes/api.ts` - 所有 API 路由在此注册
- **数据库 Schema**：`src/db/schema.ts` - 数据库结构唯一定义
- **路由配置**：`frontend/src/routes.tsx` - 统一路由定义
- **认证 Hook**：`frontend/src/hooks/useAuth.ts` - 认证状态管理
- **设计令牌**：`frontend/src/design/tokens.css` - 亮/暗主题与语义色
- **工作区外壳**：`frontend/src/app/AppShell.tsx` - 侧栏、命令面板、Signal Line
- **契约测试**：`test/contract/` - `/api/*` 与 `/e/*` 的兼容性快照
- **Wrangler 配置**：`wrangler.jsonc` - Cloudflare Workers 配置
- **Vite 配置**：`frontend/vite.config.mts` - 前端构建配置
- **设计文档**：`.cursor/trace/design.md` - 产品设计总规范
- **工作手册**：`.cursor/rules/global.mdc` - AI 助手工作指南

## OpenAPI 文档

开发环境访问 Swagger UI：`http://localhost:8787/doc`

所有使用 `createRoute` 定义的路由自动生成 API 文档。

---

**重要提醒**：这是一个生产级的边缘端点编排平台，强调类型安全、开发体验和可维护性。遇到问题时，优先查阅 `src/routes/` 和 `frontend/src/features/` 中的现有模式，遵循既定架构。

## 平台与个人运维边界

本项目是通用端点编排平台。鉴权、端点CRUD、发布与二维码分享属于平台；机场获取、代理配置转换、客户端适配、特定网络分流和定时汇聚属于外部运维工具。不要把某个账号的端点布局、家里云端口、Claude出口或客户端策略写成平台要求。二维码界面仅解释访问地址与权限，不按个人路径推断内容格式。
