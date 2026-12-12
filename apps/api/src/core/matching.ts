import { nameSimilarity, normalizeName } from "@ai-comprovantes/shared";

export const MIN_CONFIDENCE_AUTO_MATCH = 0.75;
export const FUZZY_THRESHOLD = 0.85;

export interface MemberLike {
  id: string;
  fullName: string;
}

export interface AliasLike {
  memberId: string;
  aliasName: string;
}

export type PayerResolution =
  | { kind: "member"; memberId: string; via: "member" | "alias" | "fuzzy"; score: number }
  | { kind: "unresolved"; reason: string; score: number; suggestionMemberId?: string };

export function resolvePayer(
  payerRaw: string | null | undefined,
  members: MemberLike[],
  aliases: AliasLike[],
): PayerResolution {
  if (!payerRaw || !payerRaw.trim()) {
    return { kind: "unresolved", reason: "missing_payer", score: 0 };
  }
  const norm = normalizeName(payerRaw);

  const exactMember = members.find((m) => normalizeName(m.fullName) === norm);
  if (exactMember) {
    return { kind: "member", memberId: exactMember.id, via: "member", score: 1 };
  }

  const exactAlias = aliases.find((a) => normalizeName(a.aliasName) === norm);
  if (exactAlias) {
    return { kind: "member", memberId: exactAlias.memberId, via: "alias", score: 1 };
  }

  const scored = members
    .map((m) => ({ member: m, score: nameSimilarity(norm, normalizeName(m.fullName)) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  const second = scored[1];
  if (best && best.score >= FUZZY_THRESHOLD) {
    const gap = second ? best.score - second.score : best.score;
    if (gap >= 0.07 || best.score >= 0.95) {
      return { kind: "member", memberId: best.member.id, via: "fuzzy", score: best.score };
    }
    return {
      kind: "unresolved",
      reason: "ambiguous_fuzzy_match",
      score: best.score,
      suggestionMemberId: best.member.id,
    };
  }

  return {
    kind: "unresolved",
    reason: "unknown_payer",
    score: best?.score ?? 0,
  };
}
