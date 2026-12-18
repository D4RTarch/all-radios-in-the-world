import { test } from "node:test";
import assert from "node:assert/strict";
import { isPlayableStation } from "../js/radioApi.js";

const st = (url, extra = {}) => ({ name: "X", url_resolved: url, url, ...extra });

test("diretas mp3/aac tocam", () => {
  assert.equal(isPlayableStation(st("https://stream.example.com/live.mp3")), true);
  assert.equal(isPlayableStation(st("https://stream.example.com/live.aac")), true);
  assert.equal(isPlayableStation(st("http://stream.example.com/live")), true);
});

test("HLS toca (hls.js ou nativo Safari)", () => {
  assert.equal(isPlayableStation(st("https://stream.example.com/live.m3u8")), true);
  assert.equal(isPlayableStation(st("https://stream.example.com/live", { hls: 1 })), true);
});

test("fora: playlists, FLV, segmentos, YouTube", () => {
  assert.equal(isPlayableStation(st("https://stream.example.com/list.pls")), false);
  assert.equal(isPlayableStation(st("https://stream.example.com/list.m3u")), false);
  assert.equal(isPlayableStation(st("https://stream.example.com/live.flv")), false);
  assert.equal(isPlayableStation(st("https://stream.example.com/seg.ts")), false);
  assert.equal(isPlayableStation(st("https://www.youtube.com/watch?v=abc")), false);
  assert.equal(isPlayableStation(st("")), false);
  assert.equal(isPlayableStation(st("rtmp://stream.example.com/live")), false);
});
