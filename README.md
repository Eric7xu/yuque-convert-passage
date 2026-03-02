# yuque-convert-passage

语雀文档导出工具（Linux 通用，WSL2 可直接使用）。  
核心能力是: 先单篇验收 PDF 效果，再全量导出，且尽量清理点赞栏、评论区、页眉等非正文元素。

## 适用场景

- 你想把语雀文档批量导出为 PDF 或 Markdown。
- 你不使用语雀官方 Token 导出方案，改为浏览器自动化导出。
- 你在 Linux 或 WSL2 环境运行命令。

## 第一次使用: 完整流程

### 1. 准备依赖

需要这些命令:

- `git`
- `node`（建议 Node 18+）
- `corepack`
- `python3`

自检:

```bash
git --version
node -v
corepack --version
python3 --version
```

### 2. 初始化项目

在项目根目录执行:

```bash
bash scripts/setup.sh
```

`setup.sh` 会自动做这些事:

- 拉取上游仓库到 `.vendor/yuque-pdf-exporter`
- 安装上游依赖（yarn）
- 应用本仓库 `overrides/` 里的修复补丁

### 3. 创建配置文件

```bash
cp .env.yuque.example .env.yuque
```

说明:

- `.env.yuque.example` 是模板，供复制参考，不直接使用。
- 真正运行读取的是 `.env.yuque`。
- `.env.yuque` 已被 `.gitignore` 忽略，不会进入 Git 提交。

编辑 `.env.yuque`，首次至少填这 3 项:

- `YUQUE_USER`: 语雀登录手机号（纯数字，不加 `+86`）
- `YUQUE_PASSWORD`: 语雀登录密码
- `EXPORT_PATH`: 导出目录

推荐示例（WSL2 导出到 Windows D 盘）:

```bash
YUQUE_USER=13800138000
YUQUE_PASSWORD=your_password
EXPORT_PATH=/mnt/d/yuque-export-20260302
MODE=pdf
```

### 4. 先做单篇验收（强烈推荐）

```bash
bash scripts/export-single-doc.sh 'https://www.yuque.com/<owner>/<book_slug>/<doc_slug>' '单篇验收'
```

验收项:

- PDF 能打开
- 页面只有正文，没有明显遮挡 UI
- 图片加载正常

### 5. 全量导出

```bash
bash scripts/export.sh
```

如果只想导出某个知识库，在 `.env.yuque` 里加:

```bash
TARGET_BOOK_URL=https://www.yuque.com/<owner>/<book_slug>
```

## 日常使用

- 第二次开始通常不用再填账号密码（cookie 生效）。
- 直接执行 `bash scripts/export.sh` 即可。
- 每次导出都会自动把最新 cookie 回写到 `COOKIE_FILE`。

## 模式说明

- `MODE=pdf`: 导出 PDF（默认）
- `MODE=md`: 导出 Markdown
- `MODE=image`: 下载 Markdown 图片并可替换图片链接

`MODE=image` 常用变量:

- `DOWNLOAD_IMAGE=true`
- `UPDATE_MDIMG_URL=true`
- `REPLACE_IMAGE_HOST=https://your-image-host/`

## 常见问题

1. `Could not find Chromium`

- 设置 `PUPPETEER_EXECUTABLE_PATH` 为浏览器可执行路径。
- Linux 常见路径: `/usr/bin/google-chrome`
- WSL2 可指向 Windows Chrome: `/mnt/c/Program Files/Google/Chrome/Application/chrome.exe`

2. 登录失败或停留在登录页

- 确认 `YUQUE_USER` 是手机号纯数字，不要 `+86`。
- 先手动删除 cookie 再重试: `rm -f .runtime/cookies.json`
- 如果出现验证码，按页面完成后再继续。

3. 导出报“页面迷路了”或 404

- 通常是文档权限问题或链接错误。
- 先用单篇命令验证目标链接可访问。

4. PDF 仍有非正文元素

- 先执行 `bash scripts/setup.sh`，确保 `overrides` 已重新覆盖。
- 再做单篇验收确认效果，再全量导出。

5. WSL2 写入 D 盘报权限错误

- 优先使用你有写权限的目录，例如 `/mnt/d/yuque-export-20260302`。
- 避免导出到被其他程序占用或受限目录。

## 输出与日志

- PDF/MD 默认输出到 `EXPORT_PATH`
- 日志在 `logs/<mode>-<timestamp>.log`
- 运行时 cookie 在 `.runtime/cookies.json`

## 项目结构

- `scripts/setup.sh`: 初始化和补丁覆盖
- `scripts/export.sh`: 统一导出入口
- `scripts/export-single-doc.sh`: 单篇验收入口
- `overrides/yuque-pdf-exporter/`: 对上游代码的修复

## 开源发布前脱敏

不要提交这些内容:

- `.env.yuque`
- `.runtime/`
- `logs/`
- `output/`
- `.vendor/`

一键清理命令:

```bash
rm -f .env.yuque
rm -rf .runtime/* logs/* output/*
```

## 许可证与上游来源

- 本项目以 `GPL-2.0` 许可证发布，完整条款见 `LICENSE`。
- 本项目基于以下上游项目进行二次开发:
- `learner0904/yuque-pdf-exporter`
- `renyunkang/yuque-exporter`
- 上游来源与本地改动说明见 `NOTICE`。
