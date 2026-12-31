#!/usr/bin/env node
// 版本号由三部分拼成：`年份-v大版本.修订号`
//   年份   —— 取当前提交所在年份，自动
//   大版本 —— 由人维护，写在仓库根目录 VERSION 文件（如 `1`）
//   修订号 —— 由 Git 计算：该年份内的提交数（第几次修订）
// 输出形如 `2026-v1.8`，供 CI 作为 APP_VERSION 注入前后端镜像。
//
// 用法：
//   node scripts/version.mjs          打印版本号
//   node scripts/version.mjs --github 追加写入 $GITHUB_OUTPUT，供工作流使用
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function readMajor() {
  const file = path.join(root, 'VERSION');
  if (!fs.existsSync(file)) {
    throw new Error('缺少 VERSION 文件：请在仓库根目录写入大版本号，例如 1');
  }
  const major = fs.readFileSync(file, 'utf8').trim().replace(/^v/i, '');
  if (!/^\d+$/.test(major)) {
    throw new Error(`VERSION 文件格式应为纯数字大版本号（如 1），当前为：${major}`);
  }
  return major;
}

function computeVersion() {
  // 优先用最新提交日期定年份，保证同一次构建在任何机器/时区下结果一致；
  // 没有 git 信息（例如从打包源码构建）时退回构建当天。
  let year = String(new Date().getUTCFullYear());
  let revision = 0;
  try {
    year = git(['log', '-1', '--format=%cd', '--date=format:%Y']) || year;
    // 该年份内的提交数 = 本年度第几次修订
    revision = Number(git(['rev-list', '--count', 'HEAD', '--since', `${year}-01-01T00:00:00Z`])) || 0;
  } catch {
    revision = Number(process.env.VERSION_REVISION) || 0;
  }
  const major = readMajor();
  // 首个提交也算一次修订，至少显示 .1
  return `${year}-v${major}.${Math.max(1, revision)}`;
}

const version = computeVersion();

if (process.argv.includes('--github')) {
  const output = process.env.GITHUB_OUTPUT;
  if (!output) throw new Error('未设置 GITHUB_OUTPUT 环境变量');
  fs.appendFileSync(output, `version=${version}\n`);
} else {
  process.stdout.write(`${version}\n`);
}
