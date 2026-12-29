# 入戏导演台（自托管版）

基于开源项目 [入戏 Lucid](https://github.com/tulai-design/lucid-screenlife-ai-director) 的自托管部署，增加了手机版剪映式 UI（窄屏自动切换，`/mobile` 直达）。

- 站点：https://bultione76.github.io/lucid-director/
- 构建：GitHub Actions 拉取上游固定版本源码 + `patch/` 手机版补丁，裁剪非 Win7 舞台后部署到 Pages
- 后端功能（AI 剧组、发布、服务器导出、账号）不可用；舞台播放、剧本导入、本地导出可用
- 剧本文件本地导入，不在本仓库

<!-- pages enabled 2026-12-30 -->
