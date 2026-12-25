/**
 * Abstände zwischen Medikamenten. Es wird nur nach hinten verschoben, nur die betroffene Einnahme,
 * nie eine manuell gesetzte Zeit und nie über die nächste Aufstehzeit hinaus.
 */
import { formatDuration, formatTime, fromInstant } from './time';
import type { Rule } from './types';
import type { NameOf, Occurrence } from './schedule';

/** Bis zu diesem Abstand gilt eine falsche Reihenfolge als dieselbe Einnahmegelegenheit. */
export const OCCASION_WINDOW = 120;
const MAX_PASSES = 200;

export interface Shift {
  fromInstant: number;
  fromTime: string;
  byMinutes: number;
  reason: string;
}

export interface RuleWarning {
  /** null = betrifft den ganzen Plan */
  planDay: number | null;
  medicationIds: string[];
  text: string;
}

export function describeRule(rule: Rule, nameOf: NameOf): string {
  const x = formatDuration(rule.minutes);
  if (rule.type === 'before') return `${nameOf(rule.a)} mindestens ${x} vor ${nameOf(rule.b)}`;
  if (rule.type === 'after') return `${nameOf(rule.a)} mindestens ${x} nach ${nameOf(rule.b)}`;
  return `Mindestens ${x} zwischen ${nameOf(rule.a)} und ${nameOf(rule.b)}`;
}

export function ruleError(rule: Rule): string | null {
  if (!rule.a || !rule.b) return 'Bitte zwei Medikamente wählen.';
  if (rule.a === rule.b) return 'Bitte zwei verschiedene Medikamente wählen.';
  if (!Number.isInteger(rule.minutes) || rule.minutes < 1 || rule.minutes >= 1440)
    return 'Bitte einen Abstand zwischen 1 Minute und 23 Std. 59 Min. eingeben.';
  return null;
}

/** [früher, später] für Vor-/Nach-Regeln. */
const order = (r: Rule): [string, string] | null =>
  r.type === 'before' ? [r.a, r.b] : r.type === 'after' ? [r.b, r.a] : null;

function reaches(edges: Map<string, Set<string>>, from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [...(edges.get(from) ?? [])];
  while (stack.length) {
    const node = stack.pop()!;
    if (node === to) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    stack.push(...(edges.get(node) ?? []));
  }
  return false;
}

/** Vor-/Nach-Regeln, die Teil eines Kreises (Widerspruchs) sind. */
export function findContradictions(rules: Rule[]): Set<string> {
  const edges = new Map<string, Set<string>>();
  for (const r of rules) {
    const o = order(r);
    if (!o || ruleError(r)) continue;
    if (!edges.has(o[0])) edges.set(o[0], new Set());
    edges.get(o[0])!.add(o[1]);
  }
  return new Set(
    rules
      .filter((r) => {
        const o = order(r);
        return o && !ruleError(r) && reaches(edges, o[1], o[0]);
      })
      .map((r) => r.id),
  );
}

interface Constraint {
  rule: Rule;
  /** bleibt stehen */
  anchor: string;
  /** rückt nach hinten */
  mover: string;
  ordered: boolean;
}

function toConstraints(rules: Rule[], cyclic: Set<string>): Constraint[] {
  const edges = new Map<string, Set<string>>();
  const usable = rules.filter((r) => !ruleError(r) && !cyclic.has(r.id));
  for (const r of usable) {
    const o = order(r);
    if (!o) continue;
    if (!edges.has(o[0])) edges.set(o[0], new Set());
    edges.get(o[0])!.add(o[1]);
  }
  return usable.map((rule) => {
    const o = order(rule);
    if (o) return { rule, anchor: o[0], mover: o[1], ordered: true };
    // Mindestabstand: das zweite rückt, außer andere Regeln verlangen es vor dem ersten.
    const swapped = reaches(edges, rule.b, rule.a);
    return { rule, anchor: swapped ? rule.b : rule.a, mover: swapped ? rule.a : rule.b, ordered: false };
  });
}

/** Ankerzeitpunkt, gegen den die Einnahme verstößt, sonst null. */
function conflict(c: Constraint, mover: number, anchors: number[]): number | null {
  const x = c.rule.minutes;
  let worst: number | null = null;
  // Hat die Einnahme schon einen passenden Vorgänger, zählt eine spätere Gabe als nächste Gelegenheit.
  const satisfied =
    c.ordered && anchors.some((a) => mover - a >= x && mover - a <= Math.max(x, OCCASION_WINDOW));
  for (const a of anchors) {
    const diff = mover - a;
    if (diff >= x) continue;
    const tooClose = c.ordered
      ? diff > -Math.max(x, OCCASION_WINDOW) && !(satisfied && diff < 0)
      : diff > -x;
    if (tooClose && (worst === null || a > worst)) worst = a;
  }
  return worst;
}

export function applyRules(occurrences: Occurrence[], rules: Rule[], nameOf: NameOf): RuleWarning[] {
  const warnings: RuleWarning[] = [];
  const cyclic = findContradictions(rules);
  if (cyclic.size) {
    const involved = rules.filter((r) => cyclic.has(r.id));
    warnings.push({
      planDay: null,
      medicationIds: [...new Set(involved.flatMap((r) => [r.a, r.b]))],
      text: `Widersprüchliche Regeln, sie werden nicht angewendet: ${involved.map((r) => describeRule(r, nameOf)).join('; ')}.`,
    });
  }
  const constraints = toConstraints(rules, cyclic);
  const byMed = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const list = byMed.get(o.entry.medicationId);
    if (list) list.push(o);
    else byMed.set(o.entry.medicationId, [o]);
  }
  const of = (id: string) => byMed.get(id) ?? [];

  for (let pass = 0, changed = true; changed && pass < MAX_PASSES; pass++) {
    changed = false;
    for (const c of constraints) {
      const anchors = of(c.anchor).map((o) => o.instant);
      for (const o of [...of(c.mover)].sort((a, b) => a.instant - b.instant)) {
        if (o.manual) continue;
        const anchor = conflict(c, o.instant, anchors);
        if (anchor === null) continue;
        const target = anchor + c.rule.minutes;
        if (target > o.limit || target <= o.instant) continue;
        const from = o.shift?.fromInstant ?? o.instant;
        o.shift = {
          fromInstant: from,
          fromTime: formatTime(fromInstant(from).minutes),
          byMinutes: target - from,
          reason: describeRule(c.rule, nameOf),
        };
        o.instant = target;
        changed = true;
      }
    }
  }

  // Was jetzt noch verletzt ist, deutlich melden.
  const seen = new Set<string>();
  for (const c of toConstraints(rules, new Set())) {
    if (ruleError(c.rule)) continue;
    const anchors = of(c.anchor).map((o) => o.instant);
    for (const o of of(c.mover)) {
      const anchor = conflict(c, o.instant, anchors);
      if (anchor === null) continue;
      const key = `${c.rule.id}:${o.planDay}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const at = (i: number) => formatTime(fromInstant(i).minutes);
      warnings.push({
        planDay: o.planDay,
        medicationIds: [c.rule.a, c.rule.b],
        text: `Nicht einhaltbar: ${describeRule(c.rule, nameOf)}. ${nameOf(c.anchor)} um ${at(anchor)}, ${nameOf(c.mover)} um ${at(o.instant)}.${
          o.manual ? ' Die Uhrzeit ist von Hand gesetzt und wird nicht verschoben.' : ''
        }`,
      });
    }
  }
  return warnings;
}
