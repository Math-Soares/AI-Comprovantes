import { describe, expect, it } from "vitest";
import { resolvePayer } from "./matching.js";

const members = [
  { id: "1", fullName: "Ana Souza" },
  { id: "2", fullName: "Bruno Lima" },
  { id: "3", fullName: "José Silva" },
];
const aliases = [{ memberId: "1", aliasName: "Maria Souza" }];

describe("resolvePayer", () => {
  it("match exato ignorando acentos e caixa", () => {
    expect(resolvePayer("JOSE SILVA", members, aliases)).toEqual({
      kind: "member",
      memberId: "3",
      via: "member",
      score: 1,
    });
    expect(resolvePayer("ana  souza", members, aliases).kind).toBe("member");
  });

  it("match exato via alias de terceiro", () => {
    const r = resolvePayer("Maria Souza", members, aliases);
    expect(r.kind).toBe("member");
    if (r.kind === "member") {
      expect(r.memberId).toBe("1");
      expect(r.via).toBe("alias");
    }
  });

  it("match aproximado (fuzzy) com vencedor claro", () => {
    const r = resolvePayer("Ana Sousa", members, aliases);
    expect(r.kind).toBe("member");
    if (r.kind === "member") expect(r.via).toBe("fuzzy");
  });

  it("pagador desconhecido fica unresolved", () => {
    expect(resolvePayer("Fernanda Lima", members, aliases).kind).toBe("unresolved");
    expect(resolvePayer(null, members, aliases).kind).toBe("unresolved");
    expect(resolvePayer("", members, aliases).kind).toBe("unresolved");
  });
});
