import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem: () => {} };

class FakeAudio {
  constructor() {
    this.listeners = {};
    this.paused = true;
    this.readyState = 0;
    this.volume = 1;
    this.loads = 0;
    this.src = "";
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  load() { this.loads += 1; }
  play() { this.paused = false; return new Promise(() => {}); } // pendurado: nunca toca
  pause() { this.paused = true; }
  removeAttribute() { this.src = ""; }
}

const { Player } = await import("../js/player.js");

test("stream pendurado e dado como bugado pelo watchdog (com retry)", async () => {
  const audio = new FakeAudio();
  let errors = 0;
  const player = new Player(audio, {
    onError: () => { errors += 1; },
    onStateChange: () => {},
    watchdogMs: 30,
  });
  player.playStation({ stationuuid: "fake-1", name: "Fake", url_resolved: "https://stream.example.invalid/live" });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(errors >= 1, true);
  assert.equal(player.isBroken("fake-1"), true);
  assert.ok(audio.loads >= 2, `esperava retry (loads>=2), loads=${audio.loads}`);
});
