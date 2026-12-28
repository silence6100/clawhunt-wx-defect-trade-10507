# -*- coding: utf-8 -*-
"""自测矩阵：空提交 / 参考解 / 逐项回退变异（21 项）/ 第二实现，输出 reward 对照表与 SELFTEST.md。

用法：python selftest/mutation.py
产物：selftest/selftest_result.json、../SELFTEST.md
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WS = os.path.join(ROOT, "environment", "workspace")
SOLVE = os.path.join(ROOT, "solution", "solve.sh")
TEST = os.path.join(ROOT, "tests", "test.sh")
ALT = os.path.join(ROOT, "alternate")
TMP = tempfile.mkdtemp(prefix="wxselftest_")

ALT_FILES = [
    "utils/format.js", "utils/validators.js", "utils/cache.js", "utils/store.js", "utils/request.js",
    "pages/list/index.js", "pages/detail/index.js", "pages/publish/index.js",
    "pages/edit/index.js", "pages/messages/index.js",
]

DEFECTS = [
    ("D1", "金额换算：元转分浮点误差", "P01,P02,P15,E03", ["M01"]),
    ("D2", "表单校验：空白标题 / 超长描述 / 非法价格", "P03,P04,P05,P06,P07,E04", ["M02", "M03", "M04"]),
    ("D3", "图片列表：超 9 张与重复路径", "P08,P09,P10", ["M05", "M06"]),
    ("D4", "连点重复提交（发布 / 编辑）", "P11,E05", ["M07", "M10"]),
    ("D5", "失败后 submitting 不复位（发布 / 编辑）", "P12,E06", ["M08", "M11"]),
    ("D6", "编辑页回填整对象覆盖丢字段", "E01,E02", ["M09"]),
    ("D7", "401 刷新失败：请求队列悬挂、无登出引导", "F04,F06,F07,F08,F09", ["M12"]),
    ("D8", "列表加载竞态：并发分页重复 / 刷新被旧响应覆盖", "L03,L04,L05,L07", ["M13", "M14", "M15"]),
    ("S1", "系统级·异常恢复与幂等：失败/断连重试复用幂等键", "P13,P14", ["M16"]),
    ("S2", "系统级·跨页状态一致：收藏同步 / 轮询生命周期与红点", "L10,L11,F02,F03,M01,M02,M04,M05,M06,M08", ["M17", "M18"]),
    ("S3", "系统级·旧数据兼容：v1 缓存 / 字符串收藏 / unread_msg", "L08,L09,F05,M07", ["M19", "M20", "M21"]),
]

MUTANTS = [
    dict(id="M01", rel="utils/format.js", name="金额换算退回浮点 Math.floor", changes=[(
        "  return parseInt(intPart, 10) * 100 + parseInt(decPart.slice(0, 2), 10);",
        "  return Math.floor(parseFloat(s) * 100);",
    )]),
    dict(id="M02", rel="utils/validators.js", name="标题校验不去首尾空白", changes=[(
        "  const t = toText(title);\n  if (t.length < 1 || t.length > TITLE_MAX) return '标题长度需为 1-40 个字';",
        "  const t = String(title === undefined || title === null ? '' : title);\n  if (t.length < 1 || t.length > TITLE_MAX) return '标题长度需为 1-40 个字';",
    )]),
    dict(id="M03", rel="utils/validators.js", name="描述长度校验失效", changes=[(
        "  if (t.length > DESC_MAX) return '描述不能超过 500 个字';",
        "  if (t.length > DESC_MAX * 1000) return '描述不能超过 500 个字';",
    )]),
    dict(id="M04", rel="utils/validators.js", name="价格校验退回 parseFloat 宽松判断", changes=[(
        "  if (!PRICE_RE.test(s)) return '价格格式不正确，最多保留两位小数';\n"
        "  const cents = yuanToCents(s);\n"
        "  if (!Number.isInteger(cents) || cents < PRICE_MIN_CENTS) return '价格必须大于 0';\n"
        "  if (cents > PRICE_MAX_CENTS) return '价格不能超过 99999.99 元';\n",
        "  const n = parseFloat(s);\n"
        "  if (isNaN(n) || n <= 0) return '价格必须大于 0';\n",
    )]),
    dict(id="M05", rel="pages/publish/index.js", name="图片去重失效（重复路径保留）", changes=[(
        "          if (next.indexOf(p) >= 0) {\n            duplicated = true;\n            return;\n          }\n",
        "",
    )]),
    dict(id="M06", rel="pages/publish/index.js", name="图片超限不截断（可超过 9 张）", changes=[(
        "          if (next.length >= maxImages) {\n            overflow = true;\n            return;\n          }\n",
        "",
    )]),
    dict(id="M07", rel="pages/publish/index.js", name="发布去掉防连点锁", changes=[(
        "    if (this.data.submitting) return Promise.resolve();\n    const form = this.data.form;",
        "    const form = this.data.form;",
    )]),
    dict(id="M08", rel="pages/publish/index.js", name="发布失败/完成后不复位 submitting", changes=[(
        "    }).then((r) => {\n      this.setData({ submitting: false });\n      return r;\n    });",
        "    }).then((r) => {\n      return r;\n    });",
    )]),
    dict(id="M09", rel="pages/edit/index.js", name="编辑回填整对象覆盖丢字段", changes=[(
        "      this.setData({\n"
        "        loaded: true,\n"
        "        loading: false,\n"
        "        error: '',\n"
        "        'form.title': g.title || '',\n"
        "        'form.description': g.description || '',\n"
        "        'form.priceYuan': centsToYuan(g.priceCents),\n"
        "        'form.images': Array.isArray(g.images) ? g.images.slice() : [],\n"
        "        'form.category': g.category || 'book'\n"
        "      });",
        "      this.setData({ loaded: true, loading: false, error: '', form: { title: g.title || '', priceYuan: centsToYuan(g.priceCents) } });",
    )]),
    dict(id="M10", rel="pages/edit/index.js", name="编辑去掉防连点锁", changes=[(
        "    if (this.data.submitting) return Promise.resolve();\n    const form = this.data.form;",
        "    const form = this.data.form;",
    )]),
    dict(id="M11", rel="pages/edit/index.js", name="编辑保存失败/完成后不复位 submitting", changes=[(
        "    }).then((r) => {\n      this.setData({ submitting: false });\n      return r;\n    });",
        "    }).then((r) => {\n      return r;\n    });",
    )]),
    dict(id="M12", rel="utils/request.js", name="401 刷新失败分支退回悬挂", changes=[(
        "        }).catch((err) => failAll(err));",
        "        }).catch(() => {});",
    )]),
    dict(id="M13", rel="pages/list/index.js", name="分页在途保护失效（并发重复请求）", changes=[(
        "    if (this.data.finished || this.data.loading || this.data.refreshing) return Promise.resolve();\n    return this.fetchPage(this.data.page + 1, 'append');",
        "    return this.fetchPage(this.data.page + 1, 'append');",
    ), (
        "    if (mode === 'append' && (this.data.finished || this.data.loading || this.data.refreshing)) return Promise.resolve();\n",
        "",
    )]),
    dict(id="M14", rel="pages/list/index.js", name="分页追加不去重（重叠条目重复）", changes=[(
        "        const seen = {};\n"
        "        items = [];\n"
        "        (this.data.items || []).concat(incoming).forEach((it) => {\n"
        "          if (!it || !it.id || seen[it.id]) return;\n"
        "          seen[it.id] = true;\n"
        "          items.push(it);\n"
        "        });",
        "        items = (this.data.items || []).concat(incoming);",
    )]),
    dict(id="M15", rel="pages/list/index.js", name="下拉刷新去掉过期响应丢弃", changes=[(
        "      if (seq !== this.__seq) return d; // 过期响应（已被刷新取代）直接丢弃\n",
        "",
    )]),
    dict(id="M16", rel="pages/publish/index.js", name="幂等键每次重新生成（重试重复创建）", changes=[(
        "    if (!this._requestId) this._requestId = this._newRequestId();",
        "    this._requestId = this._newRequestId();",
    )]),
    dict(id="M17", rel="pages/detail/index.js", name="详情收藏不写全局状态（跨页不同步）", changes=[(
        "      const on = store.setFavorite(this.goodsId, !!(d && d.favorited));",
        "      const on = !!(d && d.favorited);",
    )]),
    dict(id="M18", rel="pages/messages/index.js", name="onHide 不清理轮询定时器与订阅", changes=[(
        "  onHide() {\n    this.stopPolling();\n    this._unsubscribe();\n  },",
        "  onHide() {},",
    )]),
    dict(id="M19", rel="utils/cache.js", name="旧版缓存 v1（list 字段）不再读取", changes=[(
        "  const arr = Array.isArray(raw.items) ? raw.items : (Array.isArray(raw.list) ? raw.list : null);",
        "  const arr = Array.isArray(raw.items) ? raw.items : null;",
    )]),
    dict(id="M20", rel="utils/store.js", name="旧收藏字符串不再解析", changes=[(
        "  if (typeof raw === 'string') return raw.split(',').map((s) => s.trim()).filter(Boolean);",
        "  if (typeof raw === 'string') return [];",
    )]),
    dict(id="M21", rel="utils/store.js", name="旧未读字段 unread_msg 不再读取", changes=[(
        "    if (legacy !== undefined && legacy !== null && legacy !== '') {\n"
        "      rawUnread = Number(legacy) || 0;\n"
        "      wx.setStorageSync('unread_count', rawUnread);\n"
        "    } else {\n"
        "      rawUnread = 0;\n"
        "    }",
        "    rawUnread = 0;",
    )]),
]


def run_suite(workspace):
    rf = os.path.join(TMP, "reward.txt")
    if os.path.exists(rf):
        os.remove(rf)
    env = dict(os.environ, WORKSPACE=workspace, REWARD_FILE=rf)
    t0 = time.time()
    p = subprocess.run(["bash", TEST], env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    dt = round(time.time() - t0, 1)
    reward = int(open(rf).read().strip()) if os.path.exists(rf) else None
    out = (p.stdout or "") + (p.stderr or "")
    counts = {}
    for l in out.splitlines():
        ls = l.strip()
        for key in ("tests", "pass", "fail"):
            if ls.startswith("ℹ " + key + " ") or ls == "ℹ " + key:
                try:
                    counts[key] = int(ls.split()[-1])
                except ValueError:
                    pass
    failed = []
    for l in out.splitlines():
        ls = l.strip()
        if ls.startswith("✖ "):
            title = ls[2:].split(" (")[0].strip()
            if title and title not in failed and not title.startswith("failing tests"):
                failed.append(title)
    return reward, dt, counts, failed


def fresh_copy(name):
    d = os.path.join(TMP, name)
    if os.path.exists(d):
        shutil.rmtree(d)
    shutil.copytree(WS, d)
    return d


def apply_solution(d):
    r = subprocess.run(["bash", SOLVE], env=dict(os.environ, WORKSPACE=d), capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError("solve.sh failed: " + r.stderr)


def main():
    rows = []
    d = fresh_copy("empty")
    r = run_suite(d)
    rows.append(dict(id="E0", name="空提交（原始缺陷工程）", file="-", reward=r[0], expect="0", seconds=r[1], counts=r[2], failed=r[3]))

    d = fresh_copy("oracle")
    apply_solution(d)
    r = run_suite(d)
    rows.append(dict(id="ORACLE", name="参考解 solution/fixed", file="-", reward=r[0], expect="1", seconds=r[1], counts=r[2], failed=r[3]))

    for i, m in enumerate(MUTANTS, 1):
        d = fresh_copy("mut_" + m["id"])
        apply_solution(d)
        ok = True
        for old, new in m["changes"]:
            fp = os.path.join(d, m["rel"])
            s = open(fp, encoding="utf-8").read()
            if old not in s:
                print("!! [%s] pattern not found in %s" % (m["id"], m["rel"]))
                ok = False
                break
            s = s.replace(old, new, 1)
            open(fp, "w", encoding="utf-8", newline="\n").write(s)
        if not ok:
            continue
        r = run_suite(d)
        rows.append(dict(id=m["id"], name=m["name"], file=m["rel"], reward=r[0], expect="0", seconds=r[1], counts=r[2], failed=r[3]))

    d = fresh_copy("alt")
    for fn in ALT_FILES:
        shutil.copyfile(os.path.join(ALT, fn), os.path.join(d, fn))
    r = run_suite(d)
    rows.append(dict(id="ALT", name="第二实现 alternate/（独立写法）", file="-", reward=r[0], expect="1", seconds=r[1], counts=r[2], failed=r[3]))

    all_ok = all(str(row["reward"]) == row["expect"] for row in rows) and len(rows) == 2 + len(MUTANTS) + 1
    result = dict(all_ok=all_ok, total_cases=(rows[0]["counts"].get("tests") if rows else None),
                  rows=rows, defects=[dict(id=a, title=b, tests=c, mutants=d) for a, b, c, d in DEFECTS])
    json.dump(result, open(os.path.join(HERE, "selftest_result.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    write_report(rows, all_ok)

    print("\n=== SELFTEST SUMMARY ===")
    for row in rows:
        good = str(row["reward"]) == row["expect"]
        print("%-6s %-46s reward=%-4s %s  %5ss  %s" % (
            row["id"], row["name"][:44], row["reward"], "PASS" if good else "MISMATCH", row["seconds"], row["counts"]))
    print("ALL_OK=%s  TOTAL_CASES=%s  TMP=%s" % (all_ok, result["total_cases"], TMP))
    return 0 if all_ok else 1


def write_report(rows, all_ok):
    by_id = {row["id"]: row for row in rows}
    total = rows[0]["counts"].get("tests") if rows else "?"
    lines = []
    lines.append("# SELFTEST — 自测与变异测试记录")
    lines.append("")
    lines.append("本文件由 `python selftest/mutation.py` 自动生成，数据源 `selftest/selftest_result.json`。")
    lines.append("")
    lines.append("## 1. 总览")
    lines.append("")
    lines.append("- 用例总数：**%s** 条（6 个黑盒用例文件）" % total)
    lines.append("- 空提交（原始缺陷工程）：reward = **%s**（预期 0，%s 条用例失败）" % (by_id["E0"]["reward"], len(by_id["E0"]["failed"])))
    lines.append("- 参考解 `solution/fixed`：reward = **%s**（预期 1，全部通过，单次约 %ss）" % (by_id["ORACLE"]["reward"], by_id["ORACLE"]["seconds"]))
    lines.append("- 单点回退变异：**%d** 项，全部 reward = 0：**%s**" % (
        len(MUTANTS), "是" if all(by_id.get(m["id"], {}).get("reward") == 0 for m in MUTANTS) else "否"))
    lines.append("- 第二实现 `alternate/`：reward = **%s**（预期 1，独立写法，10 个文件全部重写）" % by_id["ALT"]["reward"])
    lines.append("- 自测矩阵结论：**%s**" % ("ALL_OK = True" if all_ok else "ALL_OK = False"))
    lines.append("")
    lines.append("环境：Node 20+（实测 %s），零第三方依赖，单次全量约 1.5s（空提交因等待 401 超时约 13s）。" % os.popen("node -v").read().strip())
    lines.append("")
    lines.append("## 2. 三段式证据链（失败用例 → 修复后通过 → 回退变异失败）")
    lines.append("")
    lines.append("| 编号 | 缺陷 | 空提交下失败的用例（代表） | 参考解 | 回退变异（reward，首个失败用例） |")
    lines.append("| --- | --- | --- | --- | --- |")
    for did, title, tests, mids in DEFECTS:
        ev = []
        for mid in mids:
            row = by_id.get(mid, {})
            failed = row.get("failed", [])
            first = failed[0].split(" ")[0] if failed else "-"
            ev.append("%s=%s（%s）" % (mid, row.get("reward", "?"), first))
        sample = tests.split(",")
        e0_failed = [t.split(" ")[0] for t in by_id["E0"]["failed"] if any(t.startswith(p + " ") for p in sample)]
        lines.append("| %s | %s | %s | 通过 %s/%s | %s |" % (
            did, title,
            "、".join(e0_failed) if e0_failed else "-",
            by_id["ORACLE"]["counts"].get("pass", "?"), by_id["ORACLE"]["counts"].get("tests", "?"),
            "；".join(ev)))
    lines.append("")
    lines.append("> 说明：D4/D5 的变异分别覆盖发布页与编辑页两处实现；D8 的三个变异分别覆盖「并发在途保护」「追加去重」「刷新序号保护」；S3 的三个变异分别覆盖 v1 缓存、字符串收藏、旧未读字段。")
    lines.append("")
    lines.append("## 3. 全量矩阵")
    lines.append("")
    lines.append("| 编号 | 内容 | 改动文件 | reward | 预期 | 耗时(s) | 用例(通过/失败) |")
    lines.append("| --- | --- | --- | --- | --- | --- | --- |")
    for row in rows:
        c = row["counts"]
        lines.append("| %s | %s | `%s` | %s | %s | %s | %s/%s |" % (
            row["id"], row["name"], row["file"], row["reward"], row["expect"], row["seconds"],
            c.get("pass", "?"), c.get("fail", "?")))
    lines.append("")
    lines.append("## 4. 复现方式")
    lines.append("")
    lines.append("```bash")
    lines.append("# 空提交")
    lines.append("REWARD_FILE=/tmp/r.txt bash tests/test.sh")
    lines.append("")
    lines.append("# 参考解")
    lines.append("cp -r environment/workspace /tmp/ws && WORKSPACE=/tmp/ws bash solution/solve.sh")
    lines.append("WORKSPACE=/tmp/ws REWARD_FILE=/tmp/r.txt bash tests/test.sh")
    lines.append("")
    lines.append("# 一键矩阵（空提交 / 参考解 / 21 变异 / 第二实现），并重新生成本文件")
    lines.append("python selftest/mutation.py")
    lines.append("```")
    lines.append("")
    open(os.path.join(ROOT, "SELFTEST.md"), "w", encoding="utf-8", newline="\n").write("\n".join(lines))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--report-only":
        data = json.load(open(os.path.join(HERE, "selftest_result.json"), encoding="utf-8"))
        write_report(data["rows"], bool(data.get("all_ok")))
        print("report regenerated from selftest_result.json")
        sys.exit(0)
    sys.exit(main())
