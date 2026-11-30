# GitHub 首次推送说明

整理日期：2026-11-30。

## 目标与内容

目标为 `Ykontheway/knowledge-workbench`，公开仓库。已通过用户本机 GitHub CLI 确认登录账号为 `Ykontheway`；准备时该账号下未查到同名仓库。

首次推送内容为 D1 基线提交 `00fc397` 及本轮文档整理，包含源码、冻结锁文件、公开样例、许可、运行说明、变更记录和验收记录。初始 `main` 与 `aime/d1-workbench-entry` 指向同一提交，后续开发继续在工作分支进行。

Git 不包含 `node_modules/`、数据库、虚拟环境、`.env`、日志及构建产物。交付目录可以附带 `web/dist-preview/` 供本地体验，GitHub 使用源码按 README 重新构建。

## 发布范围

此次是独立前端源码的首次 GitHub 推送。Pages、GitHub Release、PyPI 与 npm 发布均不在本次执行范围。D2 准备 Pages 流水线，D7 发布首个匿名样例预览。

核心仓库的 PR #16、`main` 与发布流水线继续按原项目流程管理。新仓库没有继承上游 Secret，也没有复制 `publish-pypi.yml`。

## 核对方式

首次推送结束后核对新仓库为公开、默认分支为 `main`，并比对远端两个分支与本地 `git rev-parse HEAD`。最终执行结果以当轮回复和 GitHub 可读取的实际提交为准；本文说明推送范围，不作为推送成功证明。
