import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvironment, parseEnvironment } from '../src/server/env.js';

test('parseEnvironment 支持注释、export、引号并忽略无效行', () => {
  const values = parseEnvironment(`
    # 注释
    PORT=4173
    export HOST = "0.0.0.0"
    HUAWEI_CLOUD_API_KEY='test-only-value'
    EMPTY=
    INVALID LINE
    1INVALID=value
  `);
  assert.deepEqual(values, {
    PORT: '4173',
    HOST: '0.0.0.0',
    HUAWEI_CLOUD_API_KEY: 'test-only-value',
    EMPTY: ''
  });
  assert.deepEqual(parseEnvironment(null), {});
});

test('loadEnvironment 加载文件但不覆盖已经存在的进程环境变量', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'zhiya-env-test-'));
  const filePath = join(directory, '.env');
  await writeFile(filePath, 'ZHIYA_TEST_EXISTING=from-file\nZHIYA_TEST_NEW="loaded-value"\n', 'utf8');
  const previousExisting = process.env.ZHIYA_TEST_EXISTING;
  const previousNew = process.env.ZHIYA_TEST_NEW;
  process.env.ZHIYA_TEST_EXISTING = 'from-process';
  delete process.env.ZHIYA_TEST_NEW;
  t.after(async () => {
    if (previousExisting === undefined) delete process.env.ZHIYA_TEST_EXISTING;
    else process.env.ZHIYA_TEST_EXISTING = previousExisting;
    if (previousNew === undefined) delete process.env.ZHIYA_TEST_NEW;
    else process.env.ZHIYA_TEST_NEW = previousNew;
    await rm(directory, { recursive: true, force: true });
  });

  loadEnvironment(filePath);
  assert.equal(process.env.ZHIYA_TEST_EXISTING, 'from-process');
  assert.equal(process.env.ZHIYA_TEST_NEW, 'loaded-value');
});

test('loadEnvironment 在配置文件不存在时安静使用进程环境', () => {
  const missingPath = join(tmpdir(), `zhiya-missing-${Date.now()}-${Math.random()}`, '.env');
  assert.equal(loadEnvironment(missingPath), undefined);
});