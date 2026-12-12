import { describe, expect, it } from "vitest";
import {
  getMonthRef,
  isValidMonthRef,
  monthRefsForYear,
  nameSimilarity,
  normalizeName,
} from "./normalize.js";

describe("normalizeName", () => {
  it("remove acentos, caixa e espaços extras", () => {
    expect(normalizeName("  JOSÉ   da   Silva ")).toBe("jose da silva");
    expect(normalizeName("Máría-Clara Souza")).toBe("maria clara souza");
  });
});

describe("nameSimilarity", () => {
  it("é 1 para nomes idênticos normalizados", () => {
    expect(nameSimilarity("ana souza", "ana souza")).toBe(1);
  });
  it("reconhece variação pequena de grafia", () => {
    expect(nameSimilarity("ana souza", "ana sousa")).toBeGreaterThanOrEqual(0.85);
  });
  it("baixa para pessoas diferentes", () => {
    expect(nameSimilarity("ana souza", "pedro lima")).toBeLessThan(0.75);
  });
});

describe("getMonthRef com fuso", () => {
  it("não vira o mês em UTC antes da meia-noite em São Paulo", () => {
    // 2026-12-01T01:30Z = 2026-11-30 22:30 em America/Sao_Paulo
    expect(getMonthRef(new Date("2026-12-01T01:30:00Z"), "America/Sao_Paulo")).toBe("2026-11");
    expect(getMonthRef(new Date("2026-12-01T04:00:00Z"), "America/Sao_Paulo")).toBe("2026-12");
  });
  it("valida formato YYYY-MM", () => {
    expect(isValidMonthRef("2026-12")).toBe(true);
    expect(isValidMonthRef("2026-13")).toBe(false);
    expect(monthRefsForYear(2026)).toHaveLength(12);
  });
});
