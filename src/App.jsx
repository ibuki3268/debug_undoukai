import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";

/* ---------------------------------------------------------
   Whitespace parser: turns Space/Tab/LF into instructions
--------------------------------------------------------- */

const OP_INFO = {
  PUSH: { label: "PUSH", desc: (a) => `スタックに ${a} を積む` },
  DUP: { label: "DUP", desc: () => "スタック最上段を複製" },
  SWAP: { label: "SWAP", desc: () => "スタック上位2つを入れ替え" },
  DISCARD: { label: "DISCARD", desc: () => "スタック最上段を捨てる" },
  COPY: { label: "COPY", desc: (a) => `上から${a}番目を複製 (拡張命令)` },
  SLIDE: { label: "SLIDE", desc: (a) => `最上段を残し下${a}個を捨てる (拡張命令)` },
  ADD: { label: "ADD", desc: () => "上位2つを加算" },
  SUB: { label: "SUB", desc: () => "上位2つを減算" },
  MUL: { label: "MUL", desc: () => "上位2つを乗算" },
  DIV: { label: "DIV", desc: () => "上位2つを除算" },
  MOD: { label: "MOD", desc: () => "上位2つの剰余" },
  STORE: { label: "STORE", desc: () => "ヒープに値を保存" },
  RETRIEVE: { label: "RETRIEVE", desc: () => "ヒープから値を取得" },
  LABEL: { label: "LABEL", desc: (a) => `ラベル定義 #${a}` },
  CALL: { label: "CALL", desc: (a) => `サブルーチン呼び出し #${a}` },
  JUMP: { label: "JUMP", desc: (a) => `無条件ジャンプ #${a}` },
  JZ: { label: "JZ", desc: (a) => `0なら #${a} へジャンプ` },
  JN: { label: "JN", desc: (a) => `負なら #${a} へジャンプ` },
  RETURN: { label: "RETURN", desc: () => "呼び出し元に戻る" },
  END: { label: "END", desc: () => "プログラム終了" },
  OUTC: { label: "OUTC", desc: () => "文字として出力" },
  OUTN: { label: "OUTN", desc: () => "数値として出力" },
  READC: { label: "READC", desc: () => "文字を読み込む (未対応)" },
  READN: { label: "READN", desc: () => "数値を読み込む (未対応)" },
};

class ParseError extends Error {}
class RuntimeIssue extends Error {}

function parseWhitespace(source) {
  const chars = Array.from(source).filter((c) => c === " " || c === "\t" || c === "\n");
  let i = 0;
  const eof = () => i >= chars.length;
  const next = () => {
    if (i >= chars.length) throw new ParseError("プログラムが途中で終了しています(命令が不完全です)");
    return chars[i++];
  };
  const readNumber = () => {
    const sign = next() === "\t" ? -1 : 1;
    let bits = "";
    while (true) {
      const c = next();
      if (c === "\n") break;
      bits += c === "\t" ? "1" : "0";
    }
    return sign * (bits.length ? parseInt(bits, 2) : 0);
  };
  const readLabel = () => {
    let bits = "";
    while (true) {
      const c = next();
      if (c === "\n") break;
      bits += c === "\t" ? "1" : "0";
    }
    return bits || "0";
  };

  const instructions = [];
  while (!eof()) {
    const start = i;
    const imp1 = next();
    let op = null;
    let arg;

    if (imp1 === " ") {
      const c = next();
      if (c === " ") { arg = readNumber(); op = "PUSH"; }
      else if (c === "\n") {
        const c2 = next();
        if (c2 === " ") op = "DUP";
        else if (c2 === "\t") op = "SWAP";
        else if (c2 === "\n") op = "DISCARD";
        else throw new ParseError("不明なスタック操作命令です");
      } else if (c === "\t") {
        const c2 = next();
        if (c2 === " ") { arg = readNumber(); op = "COPY"; }
        else if (c2 === "\n") { arg = readNumber(); op = "SLIDE"; }
        else throw new ParseError("不明なスタック操作命令です");
      } else throw new ParseError("不明なスタック操作命令です");
    } else if (imp1 === "\t") {
      const imp2 = next();
      if (imp2 === " ") {
        const key = next() + next();
        const map = { "  ": "ADD", " \t": "SUB", " \n": "MUL", "\t ": "DIV", "\t\t": "MOD" };
        op = map[key];
        if (!op) throw new ParseError("不明な算術命令です");
      } else if (imp2 === "\t") {
        const c = next();
        if (c === " ") op = "STORE";
        else if (c === "\t") op = "RETRIEVE";
        else throw new ParseError("不明なヒープ操作命令です");
      } else if (imp2 === "\n") {
        const key = next() + next();
        const map = { "  ": "OUTC", " \t": "OUTN", "\t ": "READC", "\t\t": "READN" };
        op = map[key];
        if (!op) throw new ParseError("不明な入出力命令です");
      } else throw new ParseError("不明な命令です");
    } else if (imp1 === "\n") {
      const c1 = next();
      if (c1 === " ") {
        const c2 = next();
        if (c2 === " ") { arg = readLabel(); op = "LABEL"; }
        else if (c2 === "\t") { arg = readLabel(); op = "CALL"; }
        else if (c2 === "\n") { arg = readLabel(); op = "JUMP"; }
        else throw new ParseError("不明なフロー制御命令です");
      } else if (c1 === "\t") {
        const c2 = next();
        if (c2 === " ") { arg = readLabel(); op = "JZ"; }
        else if (c2 === "\t") { arg = readLabel(); op = "JN"; }
        else if (c2 === "\n") op = "RETURN";
        else throw new ParseError("不明なフロー制御命令です");
      } else if (c1 === "\n") {
        const c2 = next();
        if (c2 === "\n") op = "END";
        else throw new ParseError("不明なフロー制御命令です");
      } else throw new ParseError("不明なフロー制御命令です");
    }

    instructions.push({ op, arg, start, end: i });
  }
  return instructions;
}

/* ---------------------------------------------------------
   Simulator: runs the parsed instructions, reconstructs
   whatever text/numbers the program would print
--------------------------------------------------------- */

function simulate(instructions, { maxSteps = 200000 } = {}) {
  const labelMap = {};
  instructions.forEach((ins, idx) => {
    if (ins.op === "LABEL") labelMap[ins.arg] = idx;
  });

  const stack = [];
  const heap = new Map();
  const callStack = [];
  const output = [];
  const outputTrace = [];
  const notes = [];
  let pc = 0;
  let steps = 0;

  const pop = (why) => {
    if (stack.length === 0) throw new RuntimeIssue(`スタックが空の状態で値を取り出そうとしました (${why})`);
    return stack.pop();
  };
  const gotoLabel = (label, why) => {
    if (!(label in labelMap)) throw new RuntimeIssue(`ラベル #${label} が見つかりません (${why})`);
    return labelMap[label];
  };

  const describeValue = (value) => {
    const num = Number(value);
    if (Number.isInteger(num) && num >= 0 && num <= 127) {
      if (num === 10) return "'\\n'";
      if (num >= 32 && num <= 126) return `'${String.fromCharCode(num)}'`;
      return `コード ${num}`;
    }
    return String(value);
  };

  while (pc < instructions.length) {
    if (steps++ > maxSteps) {
      notes.push("実行ステップが上限に達したため停止しました(無限ループの可能性があります)");
      break;
    }
    const ins = instructions[pc];
    let jumped = false;

    switch (ins.op) {
      case "PUSH": {
        stack.push(ins.arg);
        const next = instructions[pc + 1];
        if (next && (next.op === "OUTC" || next.op === "OUTN")) {
          const target = next.op === "OUTC" ? "文字" : "数値";
          outputTrace.push({
            instruction: pc,
            kind: "prepare",
            summary: `#${pc} PUSH ${ins.arg} → 次の ${next.op} で ${target} ${describeValue(ins.arg)} を出力する準備`,
          });
        }
        break;
      }
      case "DUP": stack.push(stack.length ? stack[stack.length - 1] : (() => { throw new RuntimeIssue("空のスタックを複製しようとしました"); })()); break;
      case "SWAP": {
        const b = pop("SWAP"); const a = pop("SWAP");
        stack.push(b, a); break;
      }
      case "DISCARD": pop("DISCARD"); break;
      case "COPY": {
        const n = ins.arg;
        const idx = stack.length - 1 - n;
        if (idx < 0) throw new RuntimeIssue("COPYの参照先がスタック範囲外です");
        stack.push(stack[idx]); break;
      }
      case "SLIDE": {
        const top = pop("SLIDE");
        for (let k = 0; k < ins.arg; k++) pop("SLIDE");
        stack.push(top); break;
      }
      case "ADD": { const n2 = pop("ADD"); const n1 = pop("ADD"); stack.push(n1 + n2); break; }
      case "SUB": { const n2 = pop("SUB"); const n1 = pop("SUB"); stack.push(n1 - n2); break; }
      case "MUL": { const n2 = pop("MUL"); const n1 = pop("MUL"); stack.push(n1 * n2); break; }
      case "DIV": {
        const n2 = pop("DIV"); const n1 = pop("DIV");
        if (n2 === 0) throw new RuntimeIssue("0で割ろうとしました");
        stack.push(Math.floor(n1 / n2)); break;
      }
      case "MOD": {
        const n2 = pop("MOD"); const n1 = pop("MOD");
        if (n2 === 0) throw new RuntimeIssue("0で剰余を取ろうとしました");
        stack.push(((n1 % n2) + n2) % n2); break;
      }
      case "STORE": { const v = pop("STORE"); const addr = pop("STORE"); heap.set(addr, v); break; }
      case "RETRIEVE": { const addr = pop("RETRIEVE"); stack.push(heap.has(addr) ? heap.get(addr) : 0); break; }
      case "LABEL": break;
      case "CALL": { callStack.push(pc + 1); pc = gotoLabel(ins.arg, "CALL"); jumped = true; break; }
      case "JUMP": { pc = gotoLabel(ins.arg, "JUMP"); jumped = true; break; }
      case "JZ": { const v = pop("JZ"); if (v === 0) { pc = gotoLabel(ins.arg, "JZ"); jumped = true; } break; }
      case "JN": { const v = pop("JN"); if (v < 0) { pc = gotoLabel(ins.arg, "JN"); jumped = true; } break; }
      case "RETURN": {
        if (callStack.length === 0) throw new RuntimeIssue("呼び出し元がない状態でRETURNしました");
        pc = callStack.pop(); jumped = true; break;
      }
      case "END": pc = instructions.length; jumped = true; break;
      case "OUTC": {
        const v = pop("OUTC");
        const ch = String.fromCharCode(v);
        output.push({ type: "char", value: ch });
        outputTrace.push({ instruction: pc, kind: "char", summary: `#${pc} OUTC → 文字「${ch}」として出力` });
        break;
      }
      case "OUTN": {
        const v = pop("OUTN");
        output.push({ type: "num", value: v });
        outputTrace.push({ instruction: pc, kind: "num", summary: `#${pc} OUTN → 数値 ${v} として出力` });
        break;
      }
      case "READC": case "READN":
        notes.push(`${ins.op} は今回のデモでは未対応のため 0 を読み込んだものとして扱いました`);
        stack.push(0);
        break;
      default: throw new RuntimeIssue("不明な命令に到達しました");
    }
    if (!jumped) pc++;
  }

  return { output, notes, outputTrace };
}

/* ---------------------------------------------------------
   Tiny built-in dictionary + typo suggestion (demo scale)
--------------------------------------------------------- */

const DICTIONARY = new Set(
  ("hello world goodbye hi hey yes no ok okay please thank thanks you your the a an is are am was were " +
   "be been being have has had do does did will would can could should shall may might must not and or but " +
   "if then else for while to of in on at by with from up down out over under again further once here there " +
   "all any both each few more most other some such nor only own same so than too very just now good bad big " +
   "small new old high low right left true false error warning success fail failed hello world foo bar baz " +
   "test testing program code number string array stack heap loop count value input output result total sum " +
   "add subtract multiply divide modulo push pop swap dup label jump call return end print char digit letter " +
   "word sentence line file data list item name label counter index start finish begin done ready set get make " +
   "run stop go come see look find keep let put say tell ask work call try need feel become leave move live " +
   "believe bring happen write provide sit stand lose pay meet include continue learn change lead understand " +
   "watch follow stop create speak read allow add spend grow open walk win offer remember love consider appear " +
   "buy wait serve die send expect build stay fall cut reach kill remain foxes quick brown jumps lazy dog cat " +
   "morning evening night day week month year time home school friend family school teacher student computer " +
   "keyboard screen mouse language space tab newline"
  ).split(/\s+/)
);

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[m][n];
}

function closestSuggestion(word) {
  const lower = word.toLowerCase();
  let best = null;
  let bestDist = Infinity;
  for (const cand of DICTIONARY) {
    if (Math.abs(cand.length - lower.length) > 2) continue;
    const d = levenshtein(lower, cand);
    if (d < bestDist) { bestDist = d; best = cand; }
  }
  return bestDist <= 2 ? best : null;
}

/* ---------------------------------------------------------
   Example programs (generated, not hand-typed whitespace)
--------------------------------------------------------- */

function encodeNumber(n) {
  const sign = n < 0 ? "\t" : " ";
  const mag = Math.abs(n);
  const bits = mag === 0 ? "" : mag.toString(2);
  const bitStr = bits.split("").map((b) => (b === "1" ? "\t" : " ")).join("");
  return sign + bitStr + "\n";
}

function buildPrintProgram(text) {
  let src = "";
  for (const ch of text) {
    src += " " + " " + encodeNumber(ch.charCodeAt(0)); // PUSH charcode
    src += "\t\n" + "  "; // OUTC
  }
  src += "\n" + "\n\n"; // END
  return src;
}

const EXAMPLE_OK = buildPrintProgram("Hello, World!");
const EXAMPLE_BUG = buildPrintProgram("Hallo, World!");

/* ---------------------------------------------------------
   Rendering helpers
--------------------------------------------------------- */

function VisiblePreview({ source }) {
  const pieces = [];
  let key = 0;
  for (const ch of source) {
    if (ch === " ") pieces.push(<span key={key++} className="mark mark-space" title="Space">&middot;</span>);
    else if (ch === "\t") pieces.push(<span key={key++} className="mark mark-tab" title="Tab">&#8677;</span>);
    else if (ch === "\n") pieces.push(<React.Fragment key={key++}><span className="mark mark-nl" title="Line feed">&#8629;</span>{"\n"}</React.Fragment>);
    else pieces.push(<span key={key++} className="mark mark-ignored">{ch}</span>);
  }
  return <>{pieces}</>;
}

function OutputWithTypos({ output }) {
  const text = output.map((o) => (o.type === "char" ? o.value : String(o.value))).join("");
  const parts = text.split(/([a-zA-Z]+)/);
  return (
    <>
      {parts.map((part, idx) => {
        if (!/^[a-zA-Z]+$/.test(part) || part.length < 2) return <React.Fragment key={idx}>{part}</React.Fragment>;
        const known = DICTIONARY.has(part.toLowerCase());
        if (known) return <React.Fragment key={idx}>{part}</React.Fragment>;
        const suggestion = closestSuggestion(part);
        return (
          <span
            key={idx}
            className="typo"
            title={suggestion ? `辞書に見つかりません。もしかして: ${suggestion} ?` : "辞書に見つかりません"}
          >
            {part}
          </span>
        );
      })}
    </>
  );
}

function encodeWhitespaceNumber(n) {
  const sign = n < 0 ? "\t" : " ";
  const mag = Math.abs(n);
  const bits = mag === 0 ? "" : mag.toString(2);
  const bitStr = bits.split("").map((b) => (b === "1" ? "\t" : " ")).join("");
  return sign + bitStr + "\n";
}

function encodeWhitespaceChar(ch) {
  const code = ch.charCodeAt(0);
  return encodeWhitespaceNumber(code);
}

/* =====================================================================
   Mini language core: shared tokenizer + recursive-descent parser +
   tree-walking interpreter for a C subset and a JS subset.
   Supports: variable decls, assignment (incl. += -= *= /= %=), ++/--,
   if/else, while, for, blocks, return/break/continue, printf / console.log,
   arithmetic, comparison, logical &&/||/!, parentheses.
===================================================================== */

const C_TYPE_KEYWORDS = new Set(["int", "float", "double", "char", "bool", "long", "short", "unsigned", "void"]);
const KEYWORDS = new Set([
  "if", "else", "for", "while", "return", "break", "continue", "true", "false",
  "let", "const", "var", "function",
  ...C_TYPE_KEYWORDS,
]);

function escapeChar(ch) {
  switch (ch) {
    case "n": return "\n";
    case "t": return "\t";
    case "\\": return "\\";
    case '"': return '"';
    case "'": return "'";
    case "0": return "\0";
    default: return ch;
  }
}

class CompileError extends Error {
  constructor(message, line, code, suggestion, column) {
    super(message);
    this.line = line;
    this.code = code || "";
    this.suggestion = suggestion || "";
    this.column = column || null;
  }
}

class RunError extends Error {
  constructor(message, line, suggestion) {
    super(message);
    this.line = line;
    this.suggestion = suggestion || "";
  }
}

class BreakSignal {}
class ContinueSignal {}
class ReturnSignal { constructor(value) { this.value = value; } }

/* --------------------------- Tokenizer --------------------------- */

function tokenize(source) {
  const tokens = [];
  const directives = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  const n = source.length;
  let curCol = 1;
  const push = (type, value) => tokens.push({ type, value, line, column: curCol });

  while (i < n) {
    const c = source[i];
    if (c === "\n") { line++; i++; lineStart = i; continue; }
    if (/\s/.test(c)) { i++; continue; }

    if (c === "/" && source[i + 1] === "/") { while (i < n && source[i] !== "\n") i++; continue; }
    if (c === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) { if (source[i] === "\n") { line++; lineStart = i + 1; } i++; }
      i += 2;
      continue;
    }
    // C preprocessor directives (#include, #define, ...) — not implemented, just skipped
    if (c === "#") {
      let j = i;
      while (j < n && source[j] !== "\n") j++;
      directives.push({ line, text: source.slice(i, j).trim() });
      i = j;
      continue;
    }
    curCol = i - lineStart + 1;

    if (c === '"' || c === "'") {
      const quote = c;
      let j = i + 1;
      let str = "";
      const startLine = line;
      const startCol = curCol;
      while (j < n && source[j] !== quote) {
        if (source[j] === "\\" && j + 1 < n) { str += escapeChar(source[j + 1]); j += 2; }
        else { if (source[j] === "\n") { line++; lineStart = j + 1; } str += source[j]; j++; }
      }
      if (j >= n) throw new CompileError("文字列リテラルが閉じられていません", startLine, "", "対応する引用符を追加してください", startCol);
      push("str", str);
      i = j + 1;
      continue;
    }

    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(source[i + 1] || ""))) {
      let j = i;
      let numStr = "";
      while (j < n && /[0-9.]/.test(source[j])) { numStr += source[j]; j++; }
      push("num", parseFloat(numStr));
      i = j;
      continue;
    }

    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      let idStr = "";
      while (j < n && /[A-Za-z0-9_$]/.test(source[j])) { idStr += source[j]; j++; }
      push(KEYWORDS.has(idStr) ? "keyword" : "ident", idStr);
      i = j;
      continue;
    }

    const three = source.slice(i, i + 3);
    if (three === "===" || three === "!==") { push("punct", three === "===" ? "==" : "!="); i += 3; continue; }
    const two = source.slice(i, i + 2);
    if (["==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "++", "--"].includes(two)) {
      push("punct", two); i += 2; continue;
    }
    if ("+-*/%<>=!(){}[];,.".includes(c)) { push("punct", c); i++; continue; }

    throw new CompileError(`不明な文字です: '${c}'`, line, "", "使用できない記号が含まれています", curCol);
  }
  push("eof", null);
  return { tokens, directives };
}

/* --------------------------- Parser --------------------------- */

function isTypeKeyword(t) { return t.type === "keyword" && C_TYPE_KEYWORDS.has(t.value); }

function parseProgram(tokens, lines, dialect) {
  let pos = 0;
  const peek = (o = 0) => tokens[pos + o];
  const at = (type, value) => { const t = peek(); return t.type === type && (value === undefined || t.value === value); };
  const atKeyword = (kw) => at("keyword", kw);
  const atPunct = (p) => at("punct", p);
  const advance = () => tokens[pos++];
  const curLine = () => peek().line;
  const curCol = () => peek().column || 1;
  const lineText = (ln) => lines[ln - 1] || "";
  const describeToken = (t) => {
    if (t.type === "eof") return "入力の終わり(そこでコードが尽きています)";
    if (t.value !== undefined && t.value !== null) return `'${t.value}'`;
    return t.type;
  };
  const throwHere = (message, suggestion) => {
    const ln = curLine();
    const col = curCol();
    const finalSuggestion = suggestion || `実際には ${describeToken(peek())} が見つかりました。この付近の記述を確認してください。`;
    throw new CompileError(message, ln, lineText(ln), finalSuggestion, col);
  };
  const expectPunct = (p, msg) => {
    if (!atPunct(p)) {
      throwHere(
        msg || `'${p}' が必要です`,
        `ここには '${p}' が必要ですが、実際には ${describeToken(peek())} が見つかりました。`
      );
    }
    return advance();
  };
  const consumeSemi = () => { if (atPunct(";")) advance(); };

  function parseArrayInitializerBraces() {
    expectPunct("{", "配列の初期化子は '{' で始める必要があります");
    const elements = [];
    if (!atPunct("}")) {
      elements.push(parseAssignExpr());
      while (atPunct(",")) { advance(); if (atPunct("}")) break; elements.push(parseAssignExpr()); }
    }
    expectPunct("}", "配列の初期化子を閉じる '}' が必要です");
    return elements;
  }

  function parseVarDecl(consumeSemicolon = true) {
    const startLine = curLine();
    let kind = "";
    if (dialect === "js") {
      kind = advance().value;
    } else {
      while (isTypeKeyword(peek())) kind += (kind ? " " : "") + advance().value;
      if (!kind) throwHere("型名が必要です", "int, float, double, char, bool などを指定してください");
    }
    const declarations = [];
    do {
      if (peek().type !== "ident") throwHere("変数名が必要です", "正しい識別子を指定してください");
      const name = advance().value;
      let init = null;
      let isArray = false;
      let sizeExpr = null;
      let initList = null;
      if (dialect === "c" && atPunct("[")) {
        isArray = true;
        advance();
        if (!atPunct("]")) sizeExpr = parseAssignExpr();
        expectPunct("]", "配列の宣言を閉じる ']' が必要です");
      }
      if (atPunct("=")) {
        advance();
        if (isArray) initList = parseArrayInitializerBraces();
        else init = parseAssignExpr();
      }
      declarations.push({ name, init, isArray, sizeExpr, initList });
    } while (atPunct(",") && advance());
    if (consumeSemicolon) {
      if (!atPunct(";")) throwHere("文の終わりに ';' が必要です", "各文の末尾にセミコロンを付けてください");
      advance();
    }
    return { type: "VarDecl", kind, declarations, line: startLine };
  }

  function parseBlock() {
    expectPunct("{", "ブロックの開始 '{' が必要です");
    const body = [];
    while (!atPunct("}") && !at("eof")) body.push(parseStatement());
    expectPunct("}", "ブロックを閉じる '}' が必要です(開き括弧と数が合っていません)");
    return { type: "Block", body };
  }

  function parseIf() {
    const ln = curLine();
    advance();
    expectPunct("(", "if の条件式は '(' で始める必要があります");
    const test = parseExpression();
    expectPunct(")", "if の条件式を閉じる ')' が必要です");
    const consequent = parseStatement();
    let alternate = null;
    if (atKeyword("else")) { advance(); alternate = parseStatement(); }
    return { type: "If", test, consequent, alternate, line: ln };
  }

  function parseWhile() {
    const ln = curLine();
    advance();
    expectPunct("(", "while の条件式は '(' で始める必要があります");
    const test = parseExpression();
    expectPunct(")", "while の条件式を閉じる ')' が必要です");
    const body = parseStatement();
    return { type: "While", test, body, line: ln };
  }

  function parseFor() {
    const ln = curLine();
    advance();
    expectPunct("(", "for の後には '(' が必要です");
    let init = null;
    if (!atPunct(";")) {
      if ((dialect === "js" && (atKeyword("let") || atKeyword("const") || atKeyword("var"))) ||
          (dialect === "c" && isTypeKeyword(peek()))) {
        init = parseVarDecl(false);
      } else {
        init = { type: "ExpressionStatement", expression: parseExpression() };
      }
    }
    expectPunct(";", "for の初期化式の後に ';' が必要です");
    let test = null;
    if (!atPunct(";")) test = parseExpression();
    expectPunct(";", "for の条件式の後に ';' が必要です");
    let update = null;
    if (!atPunct(")")) update = parseExpression();
    expectPunct(")", "for の更新式の後に ')' が必要です");
    const body = parseStatement();
    return { type: "For", init, test, update, body, line: ln };
  }

  function parseReturn() {
    const ln = curLine();
    advance();
    let argument = null;
    if (!atPunct(";") && !atPunct("}")) argument = parseExpression();
    consumeSemi();
    return { type: "Return", argument, line: ln };
  }

  function parseStatement() {
    if (atPunct("{")) return parseBlock();
    if (atKeyword("if")) return parseIf();
    if (atKeyword("while")) return parseWhile();
    if (atKeyword("for")) return parseFor();
    if (atKeyword("return")) return parseReturn();
    if (atKeyword("break")) { const ln = curLine(); advance(); consumeSemi(); return { type: "Break", line: ln }; }
    if (atKeyword("continue")) { const ln = curLine(); advance(); consumeSemi(); return { type: "Continue", line: ln }; }
    if (dialect === "js" && (atKeyword("let") || atKeyword("const") || atKeyword("var"))) return parseVarDecl();
    if (dialect === "c" && isTypeKeyword(peek())) return parseVarDecl();
    if (atPunct(";")) { advance(); return { type: "Empty" }; }
    const ln = curLine();
    const expr = parseExpression();
    if (!atPunct(";")) throwHere("文の終わりに ';' が必要です", "各文の末尾にセミコロンを付けてください");
    advance();
    return { type: "ExpressionStatement", expression: expr, line: ln };
  }

  function parseCallArgs(callee, line) {
    advance(); // (
    const args = [];
    if (!atPunct(")")) {
      args.push(parseAssignExpr());
      while (atPunct(",")) { advance(); args.push(parseAssignExpr()); }
    }
    expectPunct(")", "関数呼び出しを閉じる ')' が必要です");
    return { type: "Call", callee, arguments: args, line };
  }

  function parsePrimary() {
    const t = peek();
    if (t.type === "num") { advance(); return { type: "NumericLiteral", value: t.value, line: t.line }; }
    if (t.type === "str") { advance(); return { type: "StringLiteral", value: t.value, line: t.line }; }
    if (t.type === "keyword" && t.value === "true") { advance(); return { type: "BooleanLiteral", value: true, line: t.line }; }
    if (t.type === "keyword" && t.value === "false") { advance(); return { type: "BooleanLiteral", value: false, line: t.line }; }
    if (atPunct("(")) { advance(); const e = parseExpression(); expectPunct(")", "対応する ')' がありません"); return e; }
    if (dialect === "js" && atPunct("[")) {
      advance();
      const elements = [];
      if (!atPunct("]")) {
        elements.push(parseAssignExpr());
        while (atPunct(",")) { advance(); if (atPunct("]")) break; elements.push(parseAssignExpr()); }
      }
      expectPunct("]", "配列リテラルを閉じる ']' が必要です");
      return { type: "ArrayLiteral", elements, line: t.line };
    }
    if (t.type === "ident") {
      advance();
      let node = { type: "Identifier", name: t.value, line: t.line };
      while (atPunct("[")) {
        advance();
        const indexExpr = parseExpression();
        expectPunct("]", "配列の添字を閉じる ']' が必要です");
        node = { type: "Index", object: node, index: indexExpr, line: t.line };
      }
      if (atPunct(".")) {
        let object = node;
        while (atPunct(".")) {
          advance();
          if (peek().type !== "ident") throwHere("プロパティ名が必要です");
          const prop = advance().value;
          object = { type: "Member", object, property: prop, line: t.line };
        }
        if (atPunct("(")) return parseCallArgs(object, t.line);
        return object;
      }
      if (atPunct("(")) return parseCallArgs(node, t.line);
      return node;
    }
    throwHere(`予期しないトークンです: ${t.value ?? t.type}`, "式の記述を確認してください(演算子や括弧の対応など)");
  }

  function parsePostfix() {
    let expr = parsePrimary();
    if (atPunct("++") || atPunct("--")) {
      const op = advance().value;
      expr = { type: "Update", operator: op, argument: expr, prefix: false, line: expr.line };
    }
    return expr;
  }

  function parseUnary() {
    if (atPunct("!") || atPunct("-") || atPunct("+")) {
      const ln = curLine();
      const op = advance().value;
      const argument = parseUnary();
      return { type: "Unary", operator: op, argument, line: ln };
    }
    if (atPunct("++") || atPunct("--")) {
      const ln = curLine();
      const op = advance().value;
      const argument = parseUnary();
      return { type: "Update", operator: op, argument, prefix: true, line: ln };
    }
    return parsePostfix();
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (atPunct("*") || atPunct("/") || atPunct("%")) {
      const op = advance().value;
      const right = parseUnary();
      left = { type: "Binary", operator: op, left, right, line: left.line };
    }
    return left;
  }
  function parseAdditive() {
    let left = parseMultiplicative();
    while (atPunct("+") || atPunct("-")) {
      const op = advance().value;
      const right = parseMultiplicative();
      left = { type: "Binary", operator: op, left, right, line: left.line };
    }
    return left;
  }
  function parseRelational() {
    let left = parseAdditive();
    while (atPunct("<") || atPunct(">") || atPunct("<=") || atPunct(">=")) {
      const op = advance().value;
      const right = parseAdditive();
      left = { type: "Binary", operator: op, left, right, line: left.line };
    }
    return left;
  }
  function parseEquality() {
    let left = parseRelational();
    while (atPunct("==") || atPunct("!=")) {
      const op = advance().value;
      const right = parseRelational();
      left = { type: "Binary", operator: op, left, right, line: left.line };
    }
    return left;
  }
  function parseLogicalAnd() {
    let left = parseEquality();
    while (atPunct("&&")) { advance(); const right = parseEquality(); left = { type: "Logical", operator: "&&", left, right, line: left.line }; }
    return left;
  }
  function parseLogicalOr() {
    let left = parseLogicalAnd();
    while (atPunct("||")) { advance(); const right = parseLogicalAnd(); left = { type: "Logical", operator: "||", left, right, line: left.line }; }
    return left;
  }
  function parseAssignExpr() {
    const left = parseLogicalOr();
    if (atPunct("=") || atPunct("+=") || atPunct("-=") || atPunct("*=") || atPunct("/=") || atPunct("%=")) {
      const op = advance().value;
      if (left.type !== "Identifier" && left.type !== "Index") throwHere("代入の左辺には変数または配列要素を指定してください", "リテラルや式には代入できません");
      const right = parseAssignExpr();
      return { type: "Assignment", operator: op, left, right, line: left.line };
    }
    return left;
  }
  function parseExpression() { return parseAssignExpr(); }

  function parseParamList() {
    const params = [];
    if (!atPunct(")")) {
      do {
        let ptype = "";
        if (dialect === "c") {
          while (isTypeKeyword(peek())) ptype += (ptype ? " " : "") + advance().value;
          if (ptype === "void" && atPunct(")")) break;
        }
        if (peek().type !== "ident") throwHere("引数名が必要です", "関数の引数には識別子を指定してください");
        const pname = advance().value;
        let isArray = false;
        if (atPunct("[")) {
          isArray = true;
          advance();
          if (!atPunct("]")) parseAssignExpr();
          expectPunct("]", "配列引数を閉じる ']' が必要です");
        }
        params.push({ name: pname, isArray });
      } while (atPunct(",") && advance());
    }
    return params;
  }

  function parseFunctionDeclJS() {
    const ln = curLine();
    advance(); // 'function'
    if (peek().type !== "ident") throwHere("関数名が必要です", "function の後に関数名を書いてください");
    const name = advance().value;
    expectPunct("(", "関数の引数リストは '(' で始める必要があります");
    const params = parseParamList();
    expectPunct(")", "引数リストを閉じる ')' が必要です");
    const body = parseBlock();
    return { type: "FunctionDecl", name, params, body, line: ln };
  }

  const functions = new Map();
  const body = [];
  while (!at("eof")) {
    if (dialect === "js" && atKeyword("function")) {
      const fn = parseFunctionDeclJS();
      functions.set(fn.name, fn);
      continue;
    }
    if (dialect === "c" && isTypeKeyword(peek())) {
      const save = pos;
      let kind = "";
      while (isTypeKeyword(peek())) kind += (kind ? " " : "") + advance().value;
      if (peek().type === "ident") {
        const nameTok = peek();
        const name = advance().value;
        if (atPunct("(")) {
          advance();
          const params = parseParamList();
          expectPunct(")", "引数リストを閉じる ')' が必要です");
          if (atPunct("{")) {
            const fnBody = parseBlock();
            functions.set(name, { type: "FunctionDecl", name, params, body: fnBody, line: nameTok.line });
            continue;
          }
          // function prototype declaration (e.g. `int sum(int arr[], int n);`) — not needed at runtime
          consumeSemi();
          continue;
        }
      }
      pos = save;
      body.push(parseStatement());
      continue;
    }
    body.push(parseStatement());
  }
  return { type: "Program", functions, body };
}

/* --------------------------- Interpreter --------------------------- */

function createScope(parent) { return { vars: new Map(), parent }; }
function scopeHas(scope, name) { let s = scope; while (s) { if (s.vars.has(name)) return true; s = s.parent; } return false; }
function scopeGet(scope, name) { let s = scope; while (s) { if (s.vars.has(name)) return s.vars.get(name); s = s.parent; } return undefined; }
function scopeSet(scope, name, value) { let s = scope; while (s) { if (s.vars.has(name)) { s.vars.set(name, value); return; } s = s.parent; } }
function scopeDeclare(scope, name, value) { scope.vars.set(name, value); }

function truthy(v) { return !!v; }
function formatVal(v) {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v === undefined) return "undefined";
  if (Array.isArray(v)) return `[${v.map(formatVal).join(", ")}]`;
  return String(v);
}

function calleeName(node) {
  if (node.type === "Identifier") return node.name;
  if (node.type === "Member") return `${calleeName(node.object)}.${node.property}`;
  return "?";
}

function applyBinary(op, l, r, dialect, line) {
  switch (op) {
    case "+": return (typeof l === "string" || typeof r === "string") ? String(l) + String(r) : l + r;
    case "-": return l - r;
    case "*": return l * r;
    case "/":
      if (r === 0) throw new RunError("0で割ろうとしました", line);
      if (dialect === "c" && Number.isInteger(l) && Number.isInteger(r)) return Math.trunc(l / r);
      return l / r;
    case "%":
      if (r === 0) throw new RunError("0で剰余を取ろうとしました", line);
      return l % r;
    case "<": return l < r;
    case ">": return l > r;
    case "<=": return l <= r;
    case ">=": return l >= r;
    case "==": return l === r;
    case "!=": return l !== r;
    default: throw new RunError(`不明な演算子です: ${op}`, line);
  }
}

function evalExpr(node, scope, ctx) {
  switch (node.type) {
    case "NumericLiteral": return node.value;
    case "StringLiteral": return node.value;
    case "BooleanLiteral": return node.value;
    case "ArrayLiteral": return node.elements.map((el) => evalExpr(el, scope, ctx));
    case "Identifier":
      if (!scopeHas(scope, node.name)) throw new RunError(`未定義の変数 '${node.name}' を使用しています`, node.line, "先に変数を宣言してください");
      return scopeGet(scope, node.name);
    case "Index": {
      const obj = evalExpr(node.object, scope, ctx);
      if (!Array.isArray(obj)) throw new RunError("配列ではない値に添字 [] でアクセスしようとしています", node.line, "配列型の変数にのみ [] でアクセスできます");
      const idx = evalExpr(node.index, scope, ctx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= obj.length) {
        throw new RunError(`配列の範囲外アクセスです (添字=${idx}, 配列の長さ=${obj.length})`, node.line, "添字が 0 以上、配列の長さ未満になっているか確認してください");
      }
      return obj[idx];
    }
    case "Member": {
      const obj = evalExpr(node.object, scope, ctx);
      if (node.property === "length" && (Array.isArray(obj) || typeof obj === "string")) return obj.length;
      throw new RunError(`サポートされていないプロパティアクセスです: .${node.property}`, node.line, "配列・文字列の .length のみ対応しています");
    }
    case "Assignment": {
      const rightVal = evalExpr(node.right, scope, ctx);
      if (node.left.type === "Identifier") {
        const name = node.left.name;
        if (!scopeHas(scope, name)) throw new RunError(`未定義の変数 '${name}' に代入しようとしています`, node.line, `先に '${name}' を宣言してください`);
        const newVal = node.operator === "=" ? rightVal : applyBinary(node.operator[0], scopeGet(scope, name), rightVal, ctx.dialect, node.line);
        scopeSet(scope, name, newVal);
        ctx.trace.push({ line: node.line, action: "代入", detail: `${name} = ${formatVal(newVal)}` });
        return newVal;
      }
      if (node.left.type === "Index") {
        const arr = evalExpr(node.left.object, scope, ctx);
        if (!Array.isArray(arr)) throw new RunError("配列ではない値に添字で代入しようとしています", node.line, "配列型の変数にのみ [] で代入できます");
        const idx = evalExpr(node.left.index, scope, ctx);
        if (!Number.isInteger(idx) || idx < 0 || idx >= arr.length) {
          throw new RunError(`配列の範囲外アクセスです (添字=${idx}, 配列の長さ=${arr.length})`, node.line, "添字が 0 以上、配列の長さ未満になっているか確認してください");
        }
        const newVal = node.operator === "=" ? rightVal : applyBinary(node.operator[0], arr[idx], rightVal, ctx.dialect, node.line);
        arr[idx] = newVal;
        ctx.trace.push({ line: node.line, action: "配列要素へ代入", detail: `[${idx}] = ${formatVal(newVal)}` });
        return newVal;
      }
      throw new RunError("代入できない式です", node.line);
    }
    case "Update": {
      if (node.argument.type === "Identifier") {
        const name = node.argument.name;
        if (!scopeHas(scope, name)) throw new RunError(`未定義の変数 '${name}' を使用しています`, node.line);
        const cur = scopeGet(scope, name);
        const newVal = node.operator === "++" ? cur + 1 : cur - 1;
        scopeSet(scope, name, newVal);
        ctx.trace.push({ line: node.line, action: node.prefix ? "前置更新" : "後置更新", detail: `${name} = ${formatVal(newVal)}` });
        return node.prefix ? newVal : cur;
      }
      if (node.argument.type === "Index") {
        const arr = evalExpr(node.argument.object, scope, ctx);
        if (!Array.isArray(arr)) throw new RunError("配列ではない値を更新しようとしています", node.line);
        const idx = evalExpr(node.argument.index, scope, ctx);
        if (!Number.isInteger(idx) || idx < 0 || idx >= arr.length) throw new RunError(`配列の範囲外アクセスです (添字=${idx}, 配列の長さ=${arr.length})`, node.line);
        const cur = arr[idx];
        const newVal = node.operator === "++" ? cur + 1 : cur - 1;
        arr[idx] = newVal;
        ctx.trace.push({ line: node.line, action: node.prefix ? "前置更新" : "後置更新", detail: `[${idx}] = ${formatVal(newVal)}` });
        return node.prefix ? newVal : cur;
      }
      throw new RunError("更新できない式です", node.line);
    }
    case "Unary": {
      const val = evalExpr(node.argument, scope, ctx);
      if (node.operator === "!") return !truthy(val);
      if (node.operator === "-") return -val;
      return +val;
    }
    case "Binary": {
      const l = evalExpr(node.left, scope, ctx);
      const r = evalExpr(node.right, scope, ctx);
      return applyBinary(node.operator, l, r, ctx.dialect, node.line);
    }
    case "Logical": {
      const l = evalExpr(node.left, scope, ctx);
      if (node.operator === "&&") return truthy(l) ? evalExpr(node.right, scope, ctx) : l;
      return truthy(l) ? l : evalExpr(node.right, scope, ctx);
    }
    case "Call": return evalCall(node, scope, ctx);
    default: throw new RunError(`未対応の式です: ${node.type}`, node.line);
  }
}

function callUserFunction(name, args, node, ctx) {
  const fn = ctx.functions.get(name);
  if (args.length !== fn.params.length) {
    throw new RunError(
      `関数 '${name}' の引数の数が一致しません (定義: ${fn.params.length}個, 呼び出し: ${args.length}個)`,
      node.line,
      "関数定義の引数リストと呼び出し時の引数の数を合わせてください"
    );
  }
  ctx.callDepth = (ctx.callDepth || 0) + 1;
  if (ctx.callDepth > ctx.maxCallDepth) {
    ctx.callDepth--;
    throw new RunError(`関数 '${name}' の呼び出しが深くなりすぎました`, node.line, "再帰呼び出しの終了条件を確認してください(無限再帰の可能性があります)");
  }
  const fnScope = createScope(ctx.rootScope);
  fn.params.forEach((p, idx) => scopeDeclare(fnScope, p.name, args[idx]));
  ctx.trace.push({ line: node.line, action: "関数呼び出し", detail: `${name}(${args.map(formatVal).join(", ")})` });
  let result;
  try {
    execStmt(fn.body, fnScope, ctx);
    result = undefined;
  } catch (e) {
    if (e instanceof ReturnSignal) {
      result = e.value;
    } else {
      ctx.callDepth--;
      throw e;
    }
  }
  ctx.callDepth--;
  ctx.trace.push({ line: node.line, action: "関数から復帰", detail: `${name} → ${formatVal(result)}` });
  return result;
}

function evalCall(node, scope, ctx) {
  const name = calleeName(node.callee);
  const args = node.arguments.map((a) => evalExpr(a, scope, ctx));

  if (ctx.functions.has(name)) return callUserFunction(name, args, node, ctx);

  if (ctx.dialect === "c" && name === "printf") {
    const fmt = args[0];
    const rest = args.slice(1);
    if (typeof fmt !== "string") throw new RunError("printf の最初の引数は文字列である必要があります", node.line, 'printf("%d", x); のように書いてください');
    let argIdx = 0;
    let out = fmt.replace(/%d|%f|%c|%s/g, (m) => {
      if (argIdx >= rest.length) throw new RunError("フォーマット文字列に対して引数が不足しています", node.line, "printf の第2引数以降に十分な数の引数を指定してください");
      const v = rest[argIdx++];
      if (m === "%c") return String.fromCharCode(v);
      return String(v);
    });
    out = out.replace(/\\n/g, "\n");
    ctx.output.push(out);
    ctx.trace.push({ line: node.line, action: "出力", detail: out });
    return undefined;
  }
  if (ctx.dialect === "js" && name === "console.log") {
    const out = args.map(formatVal).join(" ");
    ctx.output.push(out + "\n");
    ctx.trace.push({ line: node.line, action: "出力", detail: out });
    return undefined;
  }
  throw new RunError(
    `未対応または未定義の関数呼び出しです: ${name}`,
    node.line,
    ctx.dialect === "c" ? "定義済みの関数名を確認するか、printf のみが組み込みで利用できます" : "定義済みの関数名を確認するか、console.log のみが組み込みで利用できます"
  );
}

function execStmt(node, scope, ctx) {
  switch (node.type) {
    case "Empty": return;
    case "VarDecl": {
      for (const d of node.declarations) {
        let val;
        if (d.isArray) {
          const initVals = d.initList ? d.initList.map((e) => evalExpr(e, scope, ctx)) : null;
          const size = d.sizeExpr ? evalExpr(d.sizeExpr, scope, ctx) : (initVals ? initVals.length : 0);
          if (initVals && initVals.length > size) {
            throw new RunError(`配列 '${d.name}' の初期化子の数(${initVals.length})が宣言サイズ(${size})より多いです`, node.line);
          }
          val = new Array(size).fill(0);
          if (initVals) for (let k = 0; k < initVals.length; k++) val[k] = initVals[k];
        } else {
          val = d.init ? evalExpr(d.init, scope, ctx) : (ctx.dialect === "js" ? undefined : 0);
        }
        scopeDeclare(scope, d.name, val);
        ctx.trace.push({ line: node.line, action: `変数 ${d.name} を初期化`, detail: `${d.name} = ${formatVal(val)}` });
      }
      return;
    }
    case "ExpressionStatement":
      evalExpr(node.expression, scope, ctx);
      return;
    case "If": {
      const test = truthy(evalExpr(node.test, scope, ctx));
      ctx.trace.push({ line: node.line, action: "if 判定", detail: test ? "条件は真 → then節を実行" : "条件は偽 → else節を実行" });
      if (test) execStmt(node.consequent, createScope(scope), ctx);
      else if (node.alternate) execStmt(node.alternate, createScope(scope), ctx);
      return;
    }
    case "While": {
      let iter = 0;
      while (truthy(evalExpr(node.test, scope, ctx))) {
        iter++;
        if (iter > ctx.maxLoop) { ctx.notes.push("while ループが上限回数に達したため停止しました(無限ループの可能性があります)"); break; }
        try { execStmt(node.body, createScope(scope), ctx); }
        catch (e) {
          if (e instanceof BreakSignal) break;
          if (e instanceof ContinueSignal) continue;
          throw e;
        }
      }
      return;
    }
    case "For": {
      const loopScope = createScope(scope);
      if (node.init) execStmt(node.init, loopScope, ctx);
      let iter = 0;
      while (node.test ? truthy(evalExpr(node.test, loopScope, ctx)) : true) {
        iter++;
        if (iter > ctx.maxLoop) { ctx.notes.push("for ループが上限回数に達したため停止しました(無限ループの可能性があります)"); break; }
        try { execStmt(node.body, createScope(loopScope), ctx); }
        catch (e) {
          if (e instanceof BreakSignal) break;
          if (!(e instanceof ContinueSignal)) throw e;
        }
        if (node.update) evalExpr(node.update, loopScope, ctx);
      }
      return;
    }
    case "Block": {
      const blockScope = createScope(scope);
      for (const s of node.body) execStmt(s, blockScope, ctx);
      return;
    }
    case "Return": {
      const val = node.argument ? evalExpr(node.argument, scope, ctx) : undefined;
      ctx.trace.push({ line: node.line, action: "return", detail: node.argument ? formatVal(val) : "" });
      throw new ReturnSignal(val);
    }
    case "Break": throw new BreakSignal();
    case "Continue": throw new ContinueSignal();
    default: throw new RunError(`未対応の文です: ${node.type}`, node.line);
  }
}

function runProgram(ast, dialect) {
  const trace = [];
  const notes = [];
  const output = [];
  const rootScope = createScope(null);
  const ctx = {
    trace, notes, output, dialect,
    maxLoop: 5000,
    functions: ast.functions || new Map(),
    rootScope,
    maxCallDepth: 400,
    callDepth: 0,
  };
  try {
    for (const stmt of ast.body) {
      try {
        execStmt(stmt, rootScope, ctx);
      } catch (e) {
        if (e instanceof ReturnSignal) break;
        if (e instanceof BreakSignal || e instanceof ContinueSignal) {
          throw new RunError("break/continue はループの外では使用できません", stmt.line);
        }
        throw e;
      }
    }
    if (dialect === "c" && ctx.functions.size > 0) {
      if (!ctx.functions.has("main")) {
        throw new RunError("main 関数が見つかりません", 0, "int main() { ... } のように main 関数を定義してください");
      }
      callUserFunction("main", [], { line: 0 }, ctx);
    }
  } catch (e) {
    if (e instanceof RunError) {
      return { trace, errors: [{ line: e.line || 0, message: e.message, suggestion: e.suggestion || "", code: "" }], output: "" };
    }
    return { trace, errors: [{ line: 0, message: e.message || "実行時に不明なエラーが発生しました", suggestion: "", code: "" }], output: "" };
  }
  return { trace, errors: [], output: output.join(""), notes };
}

function runSource(source, dialect) {
  const lines = source.split(/\r?\n/);
  let tokenizeResult;
  try {
    tokenizeResult = tokenize(source);
  } catch (e) {
    if (e instanceof CompileError) {
      return { trace: [], errors: [{ line: e.line, message: e.message, suggestion: e.suggestion, code: e.code, column: e.column || null }], output: "" };
    }
    return { trace: [], errors: [{ line: 0, message: e.message || "字句解析エラー", suggestion: "", code: "" }], output: "" };
  }
  const { tokens, directives } = tokenizeResult;
  let ast;
  try {
    ast = parseProgram(tokens, lines, dialect);
  } catch (e) {
    if (e instanceof CompileError) {
      return { trace: [], errors: [{ line: e.line, message: e.message, suggestion: e.suggestion, code: e.code, column: e.column || null }], output: "" };
    }
    return { trace: [], errors: [{ line: 0, message: e.message || "構文解析エラー", suggestion: "", code: "" }], output: "" };
  }
  const result = runProgram(ast, dialect);
  if (directives.length > 0 && result.errors.length === 0) {
    result.notes = [
      `プリプロセッサ指令(${directives.map((d) => d.text).join(", ")})は読み飛ばされます。このインタプリタは #include の中身(標準ライブラリ)を実際には読み込みません。printf など対応済みの組み込み関数はそのまま使えます。`,
      ...(result.notes || []),
    ];
  }
  return result;
}

function compileC(source) { return runSource(source, "c"); }
function compileJS(source) { return runSource(source, "js"); }



const C_EXAMPLES = [
  {
    label: "正常な例",
    code: "int main() {\n  int x = 1;\n  for (int i = 0; i < 5; i++) {\n    x = x + i;\n    if (x > 5) {\n      printf(\"big: %d\\n\", x);\n    } else {\n      printf(\"small: %d\\n\", x);\n    }\n  }\n  printf(\"result: %d\\n\", x);\n  return 0;\n}",
  },
  {
    label: "配列+関数(オフバイワン)",
    code: "#include <stdio.h>\n\nint sum(int arr[], int n) {\n    int total = 0;\n    for (int i = 0; i < n - 1; i++) {\n        total += arr[i];\n    }\n    return total;\n}\n\nint main(void) {\n    int arr[] = {1, 2, 3, 4, 5};\n    printf(\"%d\\n\", sum(arr, 5));\n    return 0;\n}",
  },
  {
    label: "セミコロン忘れ",
    code: "int main() {\n  int x = 1\n  printf(\"%d\", x);\n  return 0;\n}",
  },
  {
    label: "未定義の変数",
    code: "int main() {\n  int total = 0;\n  total = total + count;\n  printf(\"%d\", total);\n  return 0;\n}",
  },
  {
    label: "波括弧の閉じ忘れ",
    code: "int main() {\n  int x = 3;\n  if (x > 0 {\n    printf(\"positive\\n\");\n  }\n  return 0;\n}",
  },
  {
    label: "0で割る",
    code: "int main() {\n  int a = 10;\n  int b = 0;\n  printf(\"%d\", a / b);\n  return 0;\n}",
  },
  {
    label: "配列の範囲外アクセス",
    code: "int main() {\n  int arr[3] = {1, 2, 3};\n  printf(\"%d\", arr[3]);\n  return 0;\n}",
  },
];

const JS_EXAMPLES = [
  {
    label: "正常な例",
    code: "let x = 1;\nfor (let i = 0; i < 5; i++) {\n  x = x + i;\n  if (x > 5) {\n    console.log(\"big:\", x);\n  } else {\n    console.log(\"small:\", x);\n  }\n}\nconsole.log(\"result:\", x);",
  },
  {
    label: "配列+関数(再帰)",
    code: "function factorial(n) {\n  if (n <= 1) {\n    return 1;\n  }\n  return n * factorial(n - 1);\n}\n\nlet nums = [1, 2, 3, 4, 5];\nlet total = 0;\nfor (let i = 0; i < nums.length; i++) {\n  total += nums[i];\n}\nconsole.log(\"sum:\", total);\nconsole.log(\"5! =\", factorial(5));",
  },
  {
    label: "セミコロン忘れ",
    code: "let x = 1\nlet y = 2;\nconsole.log(x + y);",
  },
  {
    label: "未定義の変数",
    code: "let total = 0;\ntotal = total + count;\nconsole.log(total);",
  },
  {
    label: "波括弧の閉じ忘れ",
    code: "let x = 3;\nif (x > 0 {\n  console.log(\"positive\");\n}",
  },
  {
    label: "0で割る",
    code: "let a = 10;\nlet b = 0;\nconsole.log(a / b);",
  },
  {
    label: "配列の範囲外アクセス",
    code: "let arr = [1, 2, 3];\nconsole.log(arr[3]);",
  },
];

function DebugPage({ title, subtitle, source, setSource, result, error, onRun, placeholder, examples, languageLabel }) {
  return (
    <div className="ws-row">
      <div className="ws-col">
        <div className="ws-panel">
          <h3>{languageLabel}コード</h3>
          <textarea
            className="ws-input"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            spellCheck={false}
            placeholder={placeholder}
          />
          <div className="ws-buttons">
            <button className="ws-btn primary" onClick={onRun}>コンパイル</button>
          </div>
          <p className="ws-note" style={{ color: "var(--dim)" }}>サンプルコード</p>
          <div className="ws-buttons">
            {examples.map((ex) => (
              <button key={ex.label} className="ws-btn" onClick={() => setSource(ex.code)}>{ex.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ws-col">
        <div className="ws-panel">
          <h3>{title}</h3>
          <p className="ws-sub" style={{ marginBottom: 10 }}>{subtitle}</p>
          {error ? (
            <div className="ws-error">{error}</div>
          ) : result ? (
            <>
              {result.errors && result.errors.length > 0 ? (
                <div style={{ marginBottom: 12 }}>
                  {result.errors.map((err, idx) => {
                    const caret = err.code && err.column
                      ? err.code.slice(0, err.column - 1).replace(/\t/g, "  ").replace(/[^\s]/g, " ") + "^"
                      : null;
                    return (
                      <div key={idx} className="ws-error" style={{ marginBottom: 8, paddingLeft: 12, borderLeft: "3px solid var(--danger)" }}>
                        <div style={{ fontWeight: 600, marginBottom: 4 }}>
                          {err.line > 0 ? `行 ${err.line}${err.column ? `・${err.column}文字目` : ""}` : "コンパイルエラー"}
                        </div>
                        <div style={{ marginBottom: 4, fontSize: 13 }}>{err.message}</div>
                        {err.code && (
                          <div style={{ fontSize: 12, color: "var(--warn)", fontFamily: "monospace", marginBottom: 4, padding: "4px 8px", background: "rgba(251,191,36,0.1)", borderRadius: 4, whiteSpace: "pre", overflowX: "auto", tabSize: 2 }}>
                            <div>{err.code}</div>
                            {caret && <div style={{ color: "var(--danger)" }}>{caret}</div>}
                          </div>
                        )}
                        {err.suggestion && (
                          <div style={{ fontSize: 12, color: "var(--space)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                            <span>💡</span>
                            <span><b>直し方: </b>{err.suggestion}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="ws-output-box" style={{ marginBottom: 12 }}>
                    {result.output ? result.output : <span style={{ color: "var(--dim)" }}>(出力なし)</span>}
                  </div>
                  {result.trace && result.trace.length > 0 && (
                    <div className="ws-reference">
                      <h4>実行トレース</h4>
                      <div className="ws-reference-list" style={{ flexDirection: "column", gap: 4 }}>
                        {result.trace.map((entry, idx) => (
                          <div key={idx} style={{ fontSize: 12, padding: 6, background: "rgba(110,231,183,0.05)", borderRadius: 4, borderLeft: "2px solid var(--space)" }}>
                            <span className="op-tag" style={{ marginRight: 8 }}>行{entry.line}</span>
                            <span style={{ marginRight: 12 }}>{entry.action}</span>
                            <span style={{ color: "var(--tab)" }}>{entry.detail}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {result.notes && result.notes.length > 0 && result.notes.map((n, i) => (
                    <p className="ws-note" key={i}>{n}</p>
                  ))}
                </>
              )}
            </>
          ) : (
            <div className="ws-output-box" style={{ color: "var(--dim)" }}>コンパイルボタンを押すと、構文チェックと実行結果がここに表示されます。</div>
          )}
        </div>
      </div>
    </div>
  );
}

function WhitespacePage({ source, setSource, result, error, charCounts, handleTextareaKeyDown, handleTranslate, exampleOk, exampleBug }) {
  return (
    <>
      <div className="ws-header">
        <p className="ws-title">Whitespace translator</p>
        <p className="ws-sub">見えない空白・タブ・改行を、読める命令列と実際の出力に変換します</p>
      </div>

      <div className="ws-row">
        <div className="ws-col">
          <div className="ws-panel">
            <h3>入力（そのまま貼り付け）</h3>
            <textarea
              className="ws-input"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              spellCheck={false}
              placeholder="Whitespaceのソースコードをここに貼り付け"
            />
            <div className="ws-counts">
              <span>Space: <b>{charCounts.s}</b></span>
              <span>Tab: <b>{charCounts.t}</b></span>
              <span>LF: <b>{charCounts.n}</b></span>
            </div>
            <div className="ws-buttons">
              <button className="ws-btn primary" onClick={handleTranslate}>翻訳する</button>
              <button className="ws-btn" onClick={() => setSource(exampleOk)}>正常な例を読み込む</button>
              <button className="ws-btn" onClick={() => setSource(exampleBug)}>タイポ入りの例を読み込む</button>
            </div>
          </div>
        </div>

        <div className="ws-col">
          <div className="ws-panel">
            <h3>可視化ビュー</h3>
            <div className="ws-preview">
              <VisiblePreview source={source} />
            </div>
            <p className="ws-note" style={{ color: "var(--dim)" }}>
              薄い色の文字は本来無視されるコメント扱いの文字です
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="ws-panel" style={{ marginBottom: 16 }}>
          <h3>エラー</h3>
          <div className="ws-error">{error}</div>
        </div>
      )}

      {result && (
        <>
          <div className="ws-row">
            <div className="ws-col">
              <div className="ws-panel">
                <h3>命令列（{result.instructions.length}命令）</h3>
                <div className="ws-instr-scroll">
                  <table className="ws-table">
                    <thead>
                      <tr><th>#</th><th>命令</th><th>説明</th></tr>
                    </thead>
                    <tbody>
                      {result.instructions.map((ins, idx) => {
                        const isPushForChar = ins.op === "PUSH" && Number.isInteger(ins.arg) && ins.arg >= 32 && ins.arg <= 126;
                        const char = isPushForChar ? String.fromCharCode(ins.arg) : null;
                        return (
                          <tr key={idx}>
                            <td>{idx}</td>
                            <td className="op-tag">{OP_INFO[ins.op]?.label ?? ins.op}{ins.arg !== undefined ? ` ${ins.arg}` : ""}</td>
                            <td>
                              {char ? `${OP_INFO[ins.op]?.desc(ins.arg) ?? ""} → ${char}` : (OP_INFO[ins.op]?.desc(ins.arg) ?? "")}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="ws-col">
              <div className="ws-panel">
                <h3>実行結果（出力される内容）</h3>
                <div className="ws-output-box">
                  {result.output.length ? <OutputWithTypos output={result.output} /> : <span style={{ color: "var(--dim)" }}>(出力なし)</span>}
                </div>
                <p className="ws-note">下線が波打っている単語は辞書に見つからない=タイポの可能性があります</p>
                {result.notes.map((n, i) => (
                  <p className="ws-note" key={i}>{n}</p>
                ))}
              </div>
            </div>
          </div>

          <div className="ws-panel" style={{ marginTop: 16 }}>
            <h3>Whitespace 文字列対応表</h3>
            <div className="ws-reference" style={{ marginTop: 12 }}>
              <div className="ws-reference-list">
                {Array.from({ length: 26 }, (_, idx) => {
                  const upper = String.fromCharCode(65 + idx);
                  const lower = String.fromCharCode(97 + idx);
                  const upperWs = encodeWhitespaceChar(upper);
                  const lowerWs = encodeWhitespaceChar(lower);
                  return (
                    <div key={upper} className="ws-reference-item" style={{ alignItems: "flex-start", flexDirection: "column" }}>
                      <span className="op-tag">{upper} / {lower}</span>
                      <div style={{ fontSize: 12, color: "var(--text)", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                        <div>大文字: <span style={{ color: "var(--space)" }}>{upperWs.replace(/ /g, "·").replace(/\t/g, "⇥").replace(/\n/g, "↩")}</span></div>
                        <div>小文字: <span style={{ color: "var(--tab)" }}>{lowerWs.replace(/ /g, "·").replace(/\t/g, "⇥").replace(/\n/g, "↩")}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="ws-panel" style={{ marginTop: 16 }}>
            <h3>アルファベット対応表</h3>
            <div className="ws-instr-scroll">
              <table className="ws-table">
                <thead>
                  <tr><th>文字</th><th>大文字コード</th><th>大文字</th><th>小文字コード</th><th>小文字</th></tr>
                </thead>
                <tbody>
                  {Array.from({ length: 26 }, (_, idx) => {
                    const upperCode = 65 + idx;
                    const lowerCode = 97 + idx;
                    const upper = String.fromCharCode(upperCode);
                    const lower = String.fromCharCode(lowerCode);
                    return (
                      <tr key={upperCode}>
                        <td>{upper}</td>
                        <td className="op-tag">{upperCode}</td>
                        <td>{upper}</td>
                        <td className="op-tag">{lowerCode}</td>
                        <td>{lower}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------
   React debug page: really renders the pasted component with
   real React + real Hooks, so bugs like infinite re-render
   loops surface as genuine React errors, not simulated ones.
--------------------------------------------------------- */

const BABEL_STANDALONE_SRC = "https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.24.7/babel.min.js";

const RERENDER_HINT =
  "onClick={setCount(count + 1)} のように () => を付けずに関数を直接呼び出すと、レンダー中に即座に実行されてしまい、再レンダーが無限に発生します。onClick={() => setCount(count + 1)} のように矢印関数で包んでください。";

// Finds the trailing JSX "mount expression" (e.g. `<Counter />`) at the end of
// the pasted source, growing the candidate slice upward one line at a time
// until Babel can parse it as a standalone expression.
function splitReactDefsAndRender(source) {
  const lines = source.split(/\r?\n/);
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === "") end--;
  if (typeof window !== "undefined" && window.Babel) {
    for (let start = end - 1; start >= 0; start--) {
      const candidate = lines.slice(start, end).join("\n").trim();
      if (!candidate.startsWith("<")) continue;
      try {
        window.Babel.transform(`(${candidate.replace(/;\s*$/, "")});`, { presets: [["react", { runtime: "classic" }]] });
        return { defsSource: lines.slice(0, start).join("\n"), renderSource: candidate.replace(/;\s*$/, "") };
      } catch (e) {
        continue;
      }
    }
  }
  return { defsSource: source, renderSource: null };
}

class ReactPreviewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    if (this.props.onError) this.props.onError(error, info);
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const REACT_EXAMPLES = [
  {
    label: "正常な例(矢印関数あり)",
    code:
      "function Counter() {\n  const [count, setCount] = useState(0);\n  return (\n    <button onClick={() => setCount(count + 1)}>\n      {count}\n    </button>\n  );\n}\n\n<Counter />",
  },
  {
    label: "バグ例(無限レンダー)",
    code:
      "function Counter() {\n  const [count, setCount] = useState(0);\n  return (\n    <button onClick={setCount(count + 1)}>\n      {count}\n    </button>\n  );\n}\n\n<Counter />",
  },
];

function ReactDebugPage({
  source, setSource, onRun, examples,
  reactElement, reactCompileError, reactRuntimeError, reactRunId,
  babelReady, babelLoadFailed, onBoundaryError,
}) {
  return (
    <div className="ws-row">
      <div className="ws-col">
        <div className="ws-panel">
          <h3>Reactコード</h3>
          <textarea
            className="ws-input"
            style={{ minHeight: 220 }}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            spellCheck={false}
            placeholder={"コンポーネントを定義し、最後に <ComponentName /> と書いてください"}
          />
          <div className="ws-buttons">
            <button className="ws-btn primary" onClick={onRun}>実行</button>
          </div>
          <p className="ws-note" style={{ color: "var(--dim)" }}>サンプルコード</p>
          <div className="ws-buttons">
            {examples.map((ex) => (
              <button key={ex.label} className="ws-btn" onClick={() => setSource(ex.code)}>{ex.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ws-col">
        <div className="ws-panel">
          <h3>プレビュー</h3>
          <p className="ws-sub" style={{ marginBottom: 10 }}>
            useState などの React Hooks に対応した簡易プレビューです。実際に React 上でレンダリングされるため、無限レンダーなどの実行時エラーも本物のエラーとして表示されます。
          </p>
          <div
            className="ws-output-box"
            style={{ minHeight: 160, background: "#f4f6f5", color: "#111318", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
          >
            {reactCompileError ? (
              <div className="ws-error" style={{ width: "100%" }}>{reactCompileError}</div>
            ) : !babelReady ? (
              babelLoadFailed ? (
                <span style={{ color: "var(--danger)" }}>Babel の読み込みに失敗しました(ネットワーク設定を確認してください)</span>
              ) : (
                <span style={{ color: "#666" }}>Babel を読み込み中...</span>
              )
            ) : (
              <ReactPreviewErrorBoundary key={reactRunId} onError={onBoundaryError}>
                {reactElement}
              </ReactPreviewErrorBoundary>
            )}
          </div>
          {reactRuntimeError && (
            <div className="ws-error" style={{ marginTop: 10 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>実行時エラー</div>
              <div style={{ marginBottom: 4, fontSize: 13 }}>{reactRuntimeError}</div>
              {reactRuntimeError.indexOf("Too many re-renders") !== -1 && (
                <div style={{ fontSize: 12, color: "var(--space)", display: "flex", gap: 6, alignItems: "flex-start" }}>
                  <span>💡</span>
                  <span><b>直し方: </b>{RERENDER_HINT}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WhitespaceTranslator() {
  const [activePage, setActivePage] = useState("whitespace");
  const [source, setSource] = useState(EXAMPLE_OK);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [cSource, setCSource] = useState(C_EXAMPLES[0].code);
  const [cResult, setCResult] = useState(null);
  const [cError, setCError] = useState(null);
  const [jsSource, setJsSource] = useState(JS_EXAMPLES[0].code);
  const [jsResult, setJsResult] = useState(null);
  const [jsError, setJsError] = useState(null);

  const [reactSource, setReactSource] = useState(REACT_EXAMPLES[0].code);
  const [reactElement, setReactElement] = useState(null);
  const [reactCompileError, setReactCompileError] = useState(null);
  const [reactRuntimeError, setReactRuntimeError] = useState(null);
  const [reactRunId, setReactRunId] = useState(0);
  const [babelReady, setBabelReady] = useState(false);
  const [babelLoadFailed, setBabelLoadFailed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.Babel) { setBabelReady(true); return; }
    let script = document.querySelector('script[data-babel-standalone="true"]');
    if (!script) {
      script = document.createElement("script");
      script.src = BABEL_STANDALONE_SRC;
      script.async = true;
      script.setAttribute("data-babel-standalone", "true");
      document.head.appendChild(script);
    }
    const onLoad = () => setBabelReady(true);
    const onErr = () => setBabelLoadFailed(true);
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onErr);
    if (window.Babel) setBabelReady(true);
    return () => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onErr);
    };
  }, []);

  const charCounts = useMemo(() => {
    let s = 0, t = 0, n = 0;
    for (const ch of source) { if (ch === " ") s++; else if (ch === "\t") t++; else if (ch === "\n") n++; }
    return { s, t, n };
  }, [source]);

  const handleTextareaKeyDown = useCallback((e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.target;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = source.slice(0, start) + "\t" + source.slice(end);
      setSource(next);
      // restore cursor position right after the inserted tab, on next tick
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
    }
  }, [source]);

  const handleTranslate = useCallback(() => {
    setError(null);
    setResult(null);
    try {
      const instructions = parseWhitespace(source);
      const { output, notes } = simulate(instructions);
      setResult({ instructions, output, notes });
    } catch (e) {
      setError(e.message || "解析中に不明なエラーが発生しました");
    }
  }, [source]);

  const handleRunC = useCallback(() => {
    setCError(null);
    setCResult(null);
    try {
      setCResult(compileC(cSource));
    } catch (e) {
      setCError(e.message || "C コンパイル中に不明なエラーが発生しました");
    }
  }, [cSource]);

  const handleRunJS = useCallback(() => {
    setJsError(null);
    setJsResult(null);
    try {
      setJsResult(compileJS(jsSource));
    } catch (e) {
      setJsError(e.message || "JavaScript コンパイル中に不明なエラーが発生しました");
    }
  }, [jsSource]);

  const handleRunReact = useCallback(() => {
    setReactCompileError(null);
    setReactRuntimeError(null);
    setReactElement(null);
    if (typeof window === "undefined" || !window.Babel) {
      setReactCompileError("Babel の読み込みが完了していません。少し待ってからもう一度お試しください。");
      return;
    }
    try {
      const { defsSource, renderSource } = splitReactDefsAndRender(reactSource);
      const compiledDefs = window.Babel.transform(defsSource, { presets: [["react", { runtime: "classic" }]] }).code;
      let bodyCode = compiledDefs;
      if (renderSource) {
        const compiledRender = window.Babel.transform(`(${renderSource});`, { presets: [["react", { runtime: "classic" }]] }).code;
        const exprText = compiledRender.trim().replace(/;\s*$/, "");
        bodyCode += "\nreturn " + exprText + ";";
      } else {
        bodyCode += "\nreturn null;";
      }
      // eslint-disable-next-line no-new-func
      const factory = new Function("React", "useState", "useEffect", "useMemo", "useCallback", "useRef", bodyCode);
      const element = factory(React, useState, useEffect, useMemo, useCallback, useRef);
      setReactElement(element);
      if (!renderSource) {
        setReactCompileError("描画対象が見つかりませんでした。コードの最後に <ComponentName /> の行を追加してください。");
      }
      setReactRunId((id) => id + 1);
    } catch (e) {
      setReactCompileError(e.message || "コンパイル中に不明なエラーが発生しました");
    }
  }, [reactSource]);

  const handleReactBoundaryError = useCallback((err) => {
    setReactRuntimeError(err && err.message ? err.message : String(err));
  }, []);

  return (
    <div className="ws-app">
      <style>{`
        .ws-app {
          --bg: #101312;
          --panel: #171b18;
          --border: #2a322d;
          --text: #eef2ef;
          --dim: #8b978f;
          --space: #6ee7b7;
          --tab: #7dd3fc;
          --nl: #c4b5fd;
          --warn: #fbbf24;
          --danger: #f87171;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          background: var(--bg);
          color: var(--text);
          padding: 24px;
          border-radius: 12px;
          line-height: 1.6;
        }
        .ws-app * { box-sizing: border-box; }
        .ws-header { margin-bottom: 20px; }
        .ws-title { font-size: 20px; font-weight: 500; margin: 0 0 4px; letter-spacing: 0.02em; }
        .ws-sub { color: var(--dim); font-size: 13px; margin: 0; }
        .ws-row { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; }
        .ws-col { flex: 1 1 320px; min-width: 280px; }
        .ws-panel {
          background: var(--panel);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 14px;
        }
        .ws-panel h3 {
          font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em;
          color: var(--dim); margin: 0 0 10px; font-weight: 500;
        }
        textarea.ws-input {
          width: 100%; min-height: 140px; resize: vertical;
          background: #0b0d0c; color: var(--text);
          border: 1px solid var(--border); border-radius: 6px;
          padding: 10px; font-family: inherit; font-size: 13px;
          tab-size: 2;
        }
        .ws-preview {
          min-height: 140px; max-height: 220px; overflow: auto;
          background: #0b0d0c; border: 1px solid var(--border); border-radius: 6px;
          padding: 10px; font-size: 13px; white-space: pre-wrap; word-break: break-all;
        }
        .mark { display: inline-block; }
        .mark-space { color: var(--space); }
        .mark-tab { color: var(--tab); }
        .mark-nl { color: var(--nl); }
        .mark-ignored { color: var(--dim); opacity: 0.55; }
        .ws-counts { display: flex; gap: 14px; margin-top: 8px; font-size: 12px; color: var(--dim); }
        .ws-counts span b { color: var(--text); }
        .ws-buttons { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
        .ws-nav { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
        button.ws-btn {
          background: #1c2320; color: var(--text); border: 1px solid var(--border);
          border-radius: 6px; padding: 8px 14px; font-family: inherit; font-size: 13px;
          cursor: pointer; transition: border-color 0.15s ease;
        }
        button.ws-nav-btn {
          background: #1c2320; color: var(--text); border: 1px solid var(--border);
          border-radius: 999px; padding: 7px 12px; font-family: inherit; font-size: 12px;
          cursor: pointer;
        }
        button.ws-nav-btn.active { background: var(--space); color: #06231a; border-color: var(--space); font-weight: 600; }
        button.ws-btn:hover { border-color: var(--space); }
        button.ws-btn.primary { background: var(--space); color: #06231a; border-color: var(--space); font-weight: 500; }
        button.ws-btn.primary:hover { opacity: 0.9; }
        table.ws-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        table.ws-table th { text-align: left; color: var(--dim); font-weight: 500; padding: 4px 8px; border-bottom: 1px solid var(--border); }
        table.ws-table td { padding: 4px 8px; border-bottom: 1px solid rgba(255,255,255,0.04); white-space: nowrap; }
        table.ws-table tr:hover td { background: rgba(255,255,255,0.03); }
        .op-tag { color: var(--space); font-weight: 500; }
        .ws-output-box {
          background: #0b0d0c; border: 1px solid var(--border); border-radius: 6px;
          padding: 12px; font-size: 14px; white-space: pre-wrap; word-break: break-word; min-height: 60px;
        }
        .typo {
          color: var(--warn); text-decoration: underline wavy var(--warn);
          text-underline-offset: 3px; cursor: help;
        }
        .ws-error {
          background: rgba(248,113,113,0.1); border: 1px solid var(--danger);
          color: var(--danger); border-radius: 6px; padding: 10px 12px; font-size: 13px;
        }
        .ws-note {
          color: var(--warn); font-size: 12px; margin-top: 6px;
        }
        .ws-instr-scroll { max-height: 280px; overflow: auto; }
        .ws-reference {
          margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);
        }
        .ws-reference h4 {
          margin: 0 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em;
          color: var(--dim); font-weight: 500;
        }
        .ws-reference-list {
          display: flex; flex-wrap: wrap; gap: 10px;
        }
        .ws-reference-item {
          display: flex; flex-direction: column; gap: 4px; align-items: flex-start; font-size: 12.5px;
          min-width: 220px;
          flex: 1 1 220px;
          max-width: 100%;
        }
        .ws-reference-item .op-tag { color: var(--tab); }
      `}</style>

      <div className="ws-nav">
        <button className={`ws-nav-btn ${activePage === "whitespace" ? "active" : ""}`} onClick={() => setActivePage("whitespace")}>Whitespace</button>
        <button className={`ws-nav-btn ${activePage === "c" ? "active" : ""}`} onClick={() => setActivePage("c")}>C デバッグ</button>
        <button className={`ws-nav-btn ${activePage === "js" ? "active" : ""}`} onClick={() => setActivePage("js")}>JS デバッグ</button>
        <button className={`ws-nav-btn ${activePage === "react" ? "active" : ""}`} onClick={() => setActivePage("react")}>React デバッグ</button>
      </div>

      {activePage === "whitespace" ? (
        <WhitespacePage
          source={source}
          setSource={setSource}
          result={result}
          error={error}
          charCounts={charCounts}
          handleTextareaKeyDown={handleTextareaKeyDown}
          handleTranslate={handleTranslate}
          exampleOk={EXAMPLE_OK}
          exampleBug={EXAMPLE_BUG}
        />
      ) : activePage === "c" ? (
        <DebugPage
          title="C言語コンパイラ"
          subtitle="変数宣言・代入・if/for/while・配列・関数・printf に対応した簡易的な C インタプリタです。#include 等のプリプロセッサ指令は読み飛ばされます。"
          source={cSource}
          setSource={setCSource}
          result={cResult}
          error={cError}
          onRun={handleRunC}
          placeholder={'例: int x = 1; if (x > 0) { printf("%d", x); }'}
          examples={C_EXAMPLES}
          languageLabel="C"
        />
      ) : activePage === "js" ? (
        <DebugPage
          title="JavaScriptコンパイラ"
          subtitle="変数宣言・代入・if/for/while・配列・関数・console.log に対応した簡易的な JavaScript インタプリタです。構文エラーや実行時エラーはここで表示されます。"
          source={jsSource}
          setSource={setJsSource}
          result={jsResult}
          error={jsError}
          onRun={handleRunJS}
          placeholder="例: let x = 1; if (x > 0) { console.log(x); }"
          examples={JS_EXAMPLES}
          languageLabel="JavaScript"
        />
      ) : (
        <ReactDebugPage
          source={reactSource}
          setSource={setReactSource}
          onRun={handleRunReact}
          examples={REACT_EXAMPLES}
          reactElement={reactElement}
          reactCompileError={reactCompileError}
          reactRuntimeError={reactRuntimeError}
          reactRunId={reactRunId}
          babelReady={babelReady}
          babelLoadFailed={babelLoadFailed}
          onBoundaryError={handleReactBoundaryError}
        />
      )}
    </div>
  );
}