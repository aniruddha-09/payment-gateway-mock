function parseKey(key: string): string[] {
  const parts: string[] = [];
  const matcher = /([^[\]]+)|\[(.*?)\]/g;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(key)) !== null) {
    const part = match[1] ?? match[2];
    if (part !== undefined && part !== "") {
      parts.push(part);
    }
  }
  return parts.length > 0 ? parts : [key];
}

function assignPath(
  target: Record<string, unknown>,
  path: string[],
  value: unknown,
): void {
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < path.length; i += 1) {
    const segment = path[i]!;
    const last = i === path.length - 1;
    if (last) {
      cursor[segment] = value;
      return;
    }
    const next = cursor[segment];
    if (!next || typeof next !== "object" || Array.isArray(next)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  }
}

export function expandFormBody(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }

  const source = input as Record<string, unknown>;
  const hasBracketKeys = Object.keys(source).some((key) => key.includes("["));
  if (!hasBracketKeys) {
    return source;
  }

  const expanded: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    assignPath(expanded, parseKey(key), value);
  }
  return expanded;
}
