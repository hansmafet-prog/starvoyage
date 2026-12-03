import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTIONS, EXPLORE_TOPICS, DIRECTION_INTERESTS } from '../app-next/js/data.js';

test('关注点六维齐全且 id 唯一', () => {
  assert.equal(EXPLORE_TOPICS.length, 6);
  const ids = EXPLORE_TOPICS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const t of EXPLORE_TOPICS) {
    assert.ok(t.label && t.hint, `${t.id} 缺少文案`);
  }
});

test('兴趣四档齐全且默认档存在', () => {
  assert.equal(DIRECTION_INTERESTS.length, 4);
  const ids = DIRECTION_INTERESTS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(DIRECTION_INTERESTS[2].id, 'know');
});

test('五条航线均覆盖全部关注点且保留原 ask', () => {
  assert.equal(DIRECTIONS.length, 5);
  for (const d of DIRECTIONS) {
    assert.ok(d.ask, `${d.id} 丢失 ask`);
    assert.ok(d.topics, `${d.id} 缺少 topics`);
    assert.deepEqual(Object.keys(d.topics).sort(), EXPLORE_TOPICS.map((t) => t.id).sort());
    for (const t of EXPLORE_TOPICS) {
      assert.equal(typeof d.topics[t.id], 'string');
      assert.ok(d.topics[t.id].length > 0, `${d.id}.${t.id} 为空`);
    }
  }
});