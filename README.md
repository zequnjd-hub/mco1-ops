# MCO1 出库运营中心 / MCO1 Outbound Hub

**在线地址 / Live:** https://zequnjd-hub.github.io/mco1-ops/

单文件网页，面向 MCO1 出库班次 Lead，包含两个模块：

- **看板与报表**：总览、开班（7AM / 8AM / 9PM 独立数据）、风险评估（汇总 + Picking / Packing / Shipping 各部门页）、白班日报、夜班日报。报表可一键复制；人数按 OB 本部门 + IB 支援 + INV 支援拆分，可现场微调并实时重算。Picking 支持「12:00 前（固定 180 单/h）」与「12:00 后（按汇波类型分算，按单）」两种算法。
- **PDA 登记**：开班发放、回收闭环、历史留痕、人员名单，可选通过 Google Apps Script 同步到 Google Sheet。

A single-file web app for MCO1 outbound shift leads: a reports dashboard (overview, shift-opening, risk assessment split by department, day/night reports, one-click copy) and the PDA checkout log.

## 数据 / Data

目前报表数字为示例数据（2026-12-19），调整保存在本浏览器。人员名单只预置示例员工，不含真实员工信息。
Report figures are currently sample data (2026-12-19); adjustments are stored in the browser. Only sample staff are pre-loaded.

## Files

- `index.html` — the whole app (no build step).
