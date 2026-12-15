/** A local lexer: source is always text, never HTML or executable JavaScript. */
export const codeLanguages = [
  "javascript",
  "typescript",
  "python",
  "json",
  "html",
  "css",
  "sql",
  "bash",
  "plain",
] as const;
export type CodeLanguage = typeof codeLanguages[number];
export type TokenKind =
  | "text"
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "function"
  | "operator";
export type CodeToken = { text: string; kind: TokenKind };
const keywords: Partial<Record<CodeLanguage, string>> = {
  javascript:
    "async await break case catch class const continue debugger default delete do else export extends false finally for from function get if import in instanceof let new null of return set static super switch this throw true try typeof undefined var void while with yield",
  typescript:
    "abstract any as asserts boolean constructor declare enum implements infer interface is keyof module namespace never number private protected public readonly require satisfies string symbol type unknown",
  python:
    "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield",
  sql: "select from where join left right inner outer on as insert into values update set delete create table drop alter primary key foreign references not null and or order by group having limit distinct union case when then else end true false asc desc",
  bash: "if then else elif fi for while do done case esac in function export local return exit echo cd source set",
  json: "true false null",
  css: "important inherit initial unset auto none solid relative absolute flex grid block",
};
const wordSets = Object.fromEntries(
  codeLanguages.map((language) => [
    language,
    new Set(
      `${keywords[language] ?? ""} ${
        language === "typescript" ? keywords.javascript : ""
      }`.split(/\s+/),
    ),
  ]),
);
export const highlightCode = (
  source: string,
  language: CodeLanguage,
): CodeToken[] => {
  if (language === "plain") {
    return [{ text: source, kind: "text" }];
  }
  const tokens: CodeToken[] = [];
  const hashComments = language === "python" || language === "bash";
  const slashComments = ["javascript", "typescript", "css"].includes(language);
  const comments = [
    language === "html" ? "<!--[\\s\\S]*?(?:-->|$)" : "",
    slashComments ? "\\/\\*[\\s\\S]*?(?:\\*\\/|$)" : "",
    slashComments && language !== "css" ? "\\/\\/[^\\n]*" : "",
    hashComments ? "#[^\\n]*" : "",
    language === "sql" ? "--[^\\n]*" : "",
  ].filter(Boolean);
  const core =
    /"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|`(?:\\[\s\S]|[^`\\])*`?|\b(?:0x[\da-f]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b|[\p{L}_$][\p{L}\p{N}_$]*|[+*=<>!&|%?:~^/-]+|[\s\S]/giu;
  const matches = new RegExp([...comments, core.source].join("|"), core.flags);
  for (const match of source.matchAll(matches)) {
    const text = match[0];
    let kind: TokenKind = "text";
    if (
      (hashComments && text.startsWith("#")) ||
      (slashComments && (text.startsWith("/*") || text.startsWith("//"))) ||
      (language === "sql" && text.startsWith("--")) ||
      (language === "html" && text.startsWith("<!--"))
    ) {
      kind = "comment";
    } else if (/^["'`]/.test(text)) {
      kind = "string";
    } else if (/^\d/.test(text)) {
      kind = "number";
    } else if (
      wordSets[language].has(language === "sql" ? text.toLowerCase() : text)
    ) {
      kind = "keyword";
    } else if (
      /^[\p{L}_$]/u.test(text) &&
      /^\s*\(/.test(source.slice(match.index! + text.length))
    ) {
      kind = "function";
    } else if (/^[+*=<>!&|%?:~^/-]+$/.test(text)) {
      kind = "operator";
    }
    const previous = tokens.at(-1);
    if (previous?.kind === kind) {
      previous.text += text;
    } else {
      tokens.push({ text, kind });
    }
  }
  return tokens;
};
