import { test } from "node:test";
import assert from "node:assert/strict";
import { t, setLanguage, getLang, countryName } from "../js/i18n.js";

test("traducao EN com interpolacao", () => {
  setLanguage("en");
  assert.equal(getLang(), "en");
  assert.equal(t("searchButton"), "Search radios");
  assert.ok(t("favAdd", { name: "Radio X" }).includes("Radio X"));
  assert.equal(countryName("BR", "Brazil"), "Brazil");
});

test("pt por defeito e fallback de chaves", () => {
  setLanguage("pt");
  assert.equal(t("searchButton"), "Buscar rádios");
  assert.equal(countryName("BR", "Brazil"), "Brasil");
  assert.equal(t("chave-que-nao-existe"), "chave-que-nao-existe");
});

test("lingua desconhecida cai para pt", () => {
  setLanguage("xx");
  assert.equal(getLang(), "pt");
});
