import test from 'node:test';
import assert from 'node:assert/strict';
import {getFollows,toggleFollow} from '../site/store.js';

test('follow and unfollow', () => {
  const m = new Map();
  globalThis.localStorage = {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
  assert.deepEqual(toggleFollow('AAPL'), ['AAPL']);
  assert.deepEqual(toggleFollow('MSFT'), ['AAPL','MSFT']);
  assert.deepEqual(toggleFollow('AAPL'), ['MSFT']);
});

test('corrupt or blocked storage does not break', () => {
  globalThis.localStorage = {getItem:()=>'{nope',setItem:()=>{throw new Error('blocked')}};
  assert.deepEqual(getFollows(), []);
  assert.deepEqual(toggleFollow('AAPL'), ['AAPL']);
  assert.deepEqual(getFollows(), ['AAPL']);
});
