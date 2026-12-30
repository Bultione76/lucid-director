# 入戏导演台（自托管版）

基于开源项目 [入戏 Lucid](https://github.com/tulai-design/lucid-screenlife-ai-director) 的自托管部署，增加了剪映式导演台 UI：电脑版宽屏直达（左分镜/中舞台+时间线/右参数与音效库，跳过 AI 对话层），手机版窄屏自动切换（`/mobile` 直达）。

- 站点：https://bultione76.github.io/lucid-director/
- 构建：GitHub Actions 拉取上游固定版本源码 + `patch/` 手机版补丁，只保留 Win7 舞台与导演台（AI 对话/作品集/其他舞台不打包）后部署到 Pages
- 后端功能（AI 剧组、发布、服务器导出、账号）不可用；舞台播放、剧本导入、本地导出可用
- 剧本文件本地导入，不在本仓库

<!-- pages enabled 2026-12-30 -->
