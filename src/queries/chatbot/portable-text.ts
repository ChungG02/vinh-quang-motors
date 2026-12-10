// Chuyển Portable Text thành nội dung phù hợp cho AI

/**
 * Server-side plain-text extraction for Vinh Quang's Portable Text.
 * Handles scientific articles, tables, MathML and references.
 *
 * No HTML/JS execution or remote image fetching.
 */

export interface ScientificSection {
  heading: string;
  text: string;
}

type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  minus: "−",
  times: "×",
  divide: "÷",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  mu: "μ",
  pi: "π",
  omega: "ω",
  Omega: "Ω",
  theta: "θ",
  lambda: "λ",
  Delta: "Δ",
  deg: "°",
  plusmn: "±",
  le: "≤",
  ge: "≥",
  hellip: "…",
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z][a-z\d]+);/gi,
    (full, raw: string) => {
      if (raw.startsWith("#")) {
        const hex = raw.charAt(1).toLowerCase() === "x";
        const code = Number.parseInt(raw.slice(hex ? 2 : 1), hex ? 16 : 10);

        return Number.isInteger(code) &&
          code > 0 &&
          code <= 0x10ffff &&
          !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : full;
      }

      return ENTITIES[raw] ?? full;
    },
  );
}

function clean(text: string): string {
  return decodeEntities(text)
    .replace(/[\t\r ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface MathNode {
  tag: string;
  children: Array<MathNode | string>;
}

/**
 * Convert MathML into searchable textual expressions.
 * Preserve operators, fractions, superscripts and subscripts.
 */
function mathToText(source: string): string {
  const root: MathNode = {
    tag: "root",
    children: [],
  };

  const stack: MathNode[] = [root];

  for (const token of source.match(/<[^>]*>|[^<]+/g) ?? []) {
    if (
      token.startsWith("<!--") ||
      token.startsWith("<?") ||
      token.startsWith("<!")
    ) {
      continue;
    }

    if (!token.startsWith("<")) {
      stack[stack.length - 1].children.push(decodeEntities(token));
      continue;
    }

    if (/^<\//.test(token)) {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const name = token.match(/^<([a-zA-Z][\w:-]*)/)?.[1]?.toLowerCase();

    if (!name) continue;

    const item: MathNode = {
      tag: name,
      children: [],
    };

    stack[stack.length - 1].children.push(item);

    if (!/\/\s*>$/.test(token)) {
      stack.push(item);
    }
  }

  const render = (node: MathNode | string): string => {
    if (typeof node === "string") {
      return node;
    }

    const args = node.children.map(render);
    const joined = args.join("").trim();

    switch (node.tag) {
      case "mfrac":
        return `(${args[0] ?? ""})/(${args[1] ?? ""})`;

      case "msup":
        return `${args[0] ?? ""}^(${args[1] ?? ""})`;

      case "msub":
        return `${args[0] ?? ""}_(${args[1] ?? ""})`;

      case "msubsup":
        return `${args[0] ?? ""}_(${args[1] ?? ""})^(${args[2] ?? ""})`;

      case "msqrt":
        return `sqrt(${joined})`;

      case "mroot":
        return `root[${args[1] ?? ""}](${args[0] ?? ""})`;

      case "semantics":
        return args[0] ?? "";

      case "annotation":
      case "annotation-xml":
        return "";

      case "mtr":
        return `${args.join(" | ")}\n`;

      case "mtable":
        return `\n${joined}\n`;

      default:
        return joined;
    }
  };

  return clean(render(root));
}

/**
 * Convert HTML blocks to searchable text.
 * Scripts, styles and iframes are excluded.
 */
function htmlToScientificText(html: string): string {
  const withoutCode = html.replace(
    /<(script|style|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi,
    " ",
  );

  const withMath = withoutCode.replace(
    /<math\b[^>]*>[\s\S]*?<\/math>/gi,
    (match) => `\n[Formula: ${mathToText(match)}]\n`,
  );

  return clean(
    withMath
      .replace(/<\s*br\s*\/?\s*>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|table)\s*>/gi, "\n")
      .replace(/<\s*(?:td|th)\b[^>]*>/gi, " | ")
      .replace(/<[^>]*>/g, " "),
  );
}

/**
 * Read text spans from Portable Text nodes.
 */
function spanText(input: unknown): string {
  if (typeof input === "string") {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map(spanText).join("");
  }

  if (!isRecord(input)) {
    return "";
  }

  if (input._type === "span") {
    return typeof input.text === "string" ? input.text : "";
  }

  if (input._type === "hardBreak") {
    return "\n";
  }

  return Array.isArray(input.children)
    ? input.children.map(spanText).join("")
    : "";
}

/**
 * Main function:
 * Portable Text JSON -> ScientificSection[]
 */
export function extractScientificSections(input: unknown): ScientificSection[] {
  let value = input;

  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return input.trim() ? [{ heading: "Nội dung", text: clean(input) }] : [];
    }
  }

  if (!Array.isArray(value)) {
    return [];
  }

  const sections: ScientificSection[] = [];
  let heading = "Tổng quan";

  const append = (text: string) => {
    const trimmed = clean(text);

    if (trimmed) {
      sections.push({
        heading,
        text: trimmed,
      });
    }
  };

  for (const node of value) {
    if (!isRecord(node)) continue;

    switch (node._type) {
      case "block": {
        const text = clean(spanText(node.children));

        if (!text) break;

        if (typeof node.style === "string" && /^h[1-6]$/.test(node.style)) {
          heading = text;
        } else {
          const prefix =
            node.listItem === "number"
              ? "1. "
              : node.listItem === "bullet"
                ? "• "
                : "";

          append(prefix + text);
        }

        break;
      }

      case "htmlBlock": {
        if (typeof node.html === "string") {
          append(htmlToScientificText(node.html));
        }

        break;
      }

      case "table": {
        if (!Array.isArray(node.rows)) break;

        const rows = node.rows
          .map((row) => {
            if (!isRecord(row) || !Array.isArray(row.cells)) {
              return "";
            }

            return row.cells
              .map((cell) => {
                if (!isRecord(cell)) return "";

                return clean(spanText(cell.content));
              })
              .join(" | ");
          })
          .filter(Boolean);

        if (rows.length) {
          append(`[Bảng dữ liệu — mỗi dòng là một hàng]\n${rows.join("\n")}`);
        }

        break;
      }

      case "image": {
        const alt = typeof node.alt === "string" ? clean(node.alt) : "";

        const caption =
          typeof node.caption === "string" ? clean(node.caption) : "";

        if (caption || (alt && !/^figure from /i.test(alt))) {
          append(`[Figure] ${caption || alt}`);
        }

        break;
      }
    }
  }

  return sections;
}
