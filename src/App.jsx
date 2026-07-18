import React, { useState, useMemo, useCallback } from "react";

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

/* ---------------------------------------------------------
   Simple C / JS debug runners (demo subset)
--------------------------------------------------------- */

function evaluateExpression(expr, env) {
  const normalized = expr.trim().replace(/\s+/g, " ");
  if (/^".*"$/.test(normalized)) return normalized.slice(1, -1);
  if (/^'.*'$/.test(normalized)) return normalized.slice(1, -1);
  if (/^-?\d+$/.test(normalized)) return Number(normalized);
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(normalized)) return env[normalized] ?? 0;
  const safeExpr = normalized.replace(/([A-Za-z_][A-Za-z0-9_]*)/g, (match) => {
    return env[match] !== undefined ? JSON.stringify(env[match]) : "undefined";
  });
  try {
    return Function(`"use strict"; return (${safeExpr})`)();
  } catch (e) {
    return NaN;
  }
}

function compileC(source) {
  const env = {};
  const trace = [];
  const errors = [];
  const lines = source.split(/\r?\n/);
  const declaredVars = new Map(); // varName -> type
  let hasMain = false;

  // Phase 1: Syntax and declaration check
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lineNum = i + 1;
    if (!line || line.startsWith("//")) continue;
    if (line === "{" || line === "}" || line === "};") continue;

    // Check for unsupported constructs
    if (line.startsWith("if") || line.startsWith("else") || line.startsWith("for") || 
        line.startsWith("while") || line.startsWith("switch")) {
      errors.push({
        line: lineNum,
        message: `非対応の構文: ${line.split(/[\s({]/)[0]}`,
        suggestion: `このコンパイラは変数宣言・代入・printf のみ対応しています。制御構文（if/for など）は使用できません。`,
        code: line
      });
      continue;
    }

    // Check for main function
    if (line.includes("main()")) {
      hasMain = true;
      continue;
    }

    // Variable declaration with initialization
    const declWithInit = line.match(/^(int|float|double|char|bool)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?);?$/);
    if (declWithInit) {
      const [, type, varName, expr] = declWithInit;
      if (declaredVars.has(varName)) {
        errors.push({
          line: lineNum,
          message: `変数 '${varName}' は既に宣言されています`,
          suggestion: `別の変数名を使用するか、代入文で値を更新してください。`,
          code: line
        });
      } else {
        // Check for undefined variables in expression
        const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
        const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
        if (undefinedVars.length > 0) {
          const undefinedList = [...new Set(undefinedVars)].join(", ");
          errors.push({
            line: lineNum,
            message: `未定義の変数を使用しています: ${undefinedList}`,
            suggestion: `先に以下を宣言してください: int ${undefinedVars[0]} = 初期値;`,
            code: line
          });
        } else {
          declaredVars.set(varName, type);
          try {
            const value = evaluateExpression(expr, env);
            env[varName] = value;
            trace.push({ line: lineNum, action: `変数 ${varName}(${type}) を初期化`, detail: `${varName} = ${value}` });
          } catch (e) {
            errors.push({
              line: lineNum,
              message: `式の評価に失敗しました: ${expr}`,
              suggestion: `数値、または定義済みの変数を使用してください。`,
              code: line
            });
          }
        }
      }
      continue;
    }

    // Variable assignment
    const assign = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?);?$/);
    if (assign) {
      const [, varName, expr] = assign;
      if (!declaredVars.has(varName)) {
        errors.push({
          line: lineNum,
          message: `未定義の変数 '${varName}' に代入しようとしています`,
          suggestion: `先に '${varName}' を宣言してください: int ${varName} = 初期値;`,
          code: line
        });
      } else {
        // Check for undefined variables in expression
        const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
        const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
        if (undefinedVars.length > 0) {
          const undefinedList = [...new Set(undefinedVars)].join(", ");
          errors.push({
            line: lineNum,
            message: `未定義の変数を使用しています: ${undefinedList}`,
            suggestion: `先に以下を宣言してください: int ${undefinedVars[0]} = 初期値;`,
            code: line
          });
        } else {
          try {
            const value = evaluateExpression(expr, env);
            env[varName] = value;
            trace.push({ line: lineNum, action: `代入`, detail: `${varName} = ${value}` });
          } catch (e) {
            errors.push({
              line: lineNum,
              message: `式の評価に失敗しました: ${expr}`,
              suggestion: `変数や演算子の綴りを確認してください。`,
              code: line
            });
          }
        }
      }
      continue;
    }

    // printf statement
    const printf = line.match(/^printf\s*\(\s*(.+?)\s*(?:,\s*(.+))?\s*\);?$/);
    if (printf) {
      const [, formatStr, argsStr] = printf;
      try {
        const args = argsStr ? argsStr.split(",").map(arg => arg.trim()) : [];
        
        // Check for undefined variables in arguments
        const usedVars = args.flatMap(arg => arg.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []);
        const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
        if (undefinedVars.length > 0) {
          const undefinedList = [...new Set(undefinedVars)].join(", ");
          errors.push({
            line: lineNum,
            message: `未定義の変数を使用しています: ${undefinedList}`,
            suggestion: `先に以下を宣言してください: int ${undefinedVars[0]} = 初期値;`,
            code: line
          });
        } else {
          let output = formatStr.replace(/^["']|["']$/g, "");
          
          // Replace format specifiers
          let argIndex = 0;
          output = output.replace(/%d|%f|%s/g, (match) => {
            if (argIndex >= args.length) {
              errors.push({
                line: lineNum,
                message: `フォーマット文字列に対して引数が不足しています`,
                suggestion: `printf の第2引数以降で、フォーマット文字列内の %d/%f/%s の数分の引数を指定してください。`,
                code: line
              });
              return match;
            }
            try {
              const value = evaluateExpression(args[argIndex++], env);
              return String(value);
            } catch (e) {
              errors.push({
                line: lineNum,
                message: `printf の引数評価に失敗: ${args[argIndex - 1]}`,
                suggestion: `定義済みの変数を使用しているか確認してください。`,
                code: line
              });
              return match;
            }
          });
          
          output = output.replace(/\\n/g, "\n");
          trace.push({ line: lineNum, action: `出力`, detail: String(output) });
        }
      } catch (e) {
        errors.push({
          line: lineNum,
          message: `printf の解析に失敗しました`,
          suggestion: `printf("フォーマット", 引数1, 引数2, ...); の形式で記述してください。`,
          code: line
        });
      }
      continue;
    }

    // return statement
    const ret = line.match(/^return\s+(.+?);?$/);
    if (ret) {
      const [, expr] = ret;
      // Check for undefined variables
      const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
      const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
      if (undefinedVars.length > 0) {
        const undefinedList = [...new Set(undefinedVars)].join(", ");
        errors.push({
          line: lineNum,
          message: `未定義の変数を使用しています: ${undefinedList}`,
          suggestion: `先に以下を宣言してください: int ${undefinedVars[0]} = 初期値;`,
          code: line
        });
      } else {
        try {
          const value = evaluateExpression(expr, env);
          trace.push({ line: lineNum, action: `return`, detail: String(value) });
        } catch (e) {
          errors.push({
            line: lineNum,
            message: `return式の評価に失敗しました: ${expr}`,
            suggestion: `式が正しく記述されているか確認してください。`,
            code: line
          });
        }
      }
      continue;
    }

    // Unknown statement
    if (line && !line.startsWith("int main")) {
      errors.push({
        line: lineNum,
        message: `認識できない文です`,
        suggestion: `変数宣言 (int/float 等)、代入、printf、return のいずれかを使用してください。`,
        code: line
      });
    }
  }

  if (!hasMain && trace.length === 0 && errors.length === 0) {
    errors.push({
      line: 0,
      message: `main() 関数がありません`,
      suggestion: `プログラムは main() { ... } 関数を含める必要があります。`,
      code: ""
    });
  }

  if (errors.length > 0) {
    return { trace, errors, output: "" };
  }

  return { trace, errors: [], output: trace.filter((entry) => entry.action === "出力").map((entry) => entry.detail).join("\n") };
}

function compileJS(source) {
  const env = {};
  const trace = [];
  const errors = [];
  const lines = source.split(/\r?\n/);
  const declaredVars = new Set();

  // Phase 1: Syntax and declaration check
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lineNum = i + 1;
    if (!line || line.startsWith("//")) continue;
    if (line === "{" || line === "}" || line === "};") continue;

    // Check for unsupported constructs
    if (line.startsWith("if") || line.startsWith("else") || line.startsWith("for") || 
        line.startsWith("while") || line.startsWith("switch") || line.startsWith("function")) {
      errors.push({
        line: lineNum,
        message: `非対応の構文: ${line.split(/[\s({]/)[0]}`,
        suggestion: `このコンパイラは変数宣言・代入・console.log のみ対応しています。制御構文（if/for など）は使用できません。`,
        code: line
      });
      continue;
    }

    // Variable declaration
    const decl = line.match(/^(let|const|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?);?$/);
    if (decl) {
      const [, keyword, varName, expr] = decl;
      if (declaredVars.has(varName)) {
        errors.push({
          line: lineNum,
          message: `変数 '${varName}' は既に宣言されています`,
          suggestion: `別の変数名を使用するか、代入文で値を更新してください。`,
          code: line
        });
      } else {
        // Check for undefined variables in expression
        const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
        const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
        if (undefinedVars.length > 0) {
          const undefinedList = [...new Set(undefinedVars)].join(", ");
          errors.push({
            line: lineNum,
            message: `未定義の変数を使用しています: ${undefinedList}`,
            suggestion: `先に以下を宣言してください: let ${undefinedVars[0]} = 初期値;`,
            code: line
          });
        } else {
          declaredVars.add(varName);
          try {
            const value = evaluateExpression(expr, env);
            env[varName] = value;
            trace.push({ line: lineNum, action: `変数 ${varName} を初期化`, detail: `${varName} = ${value}` });
          } catch (e) {
            errors.push({
              line: lineNum,
              message: `式の評価に失敗しました: ${expr}`,
              suggestion: `数値、文字列、または定義済みの変数を使用してください。`,
              code: line
            });
          }
        }
      }
      continue;
    }

    // Variable assignment
    const assign = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?);?$/);
    if (assign) {
      const [, varName, expr] = assign;
      if (!declaredVars.has(varName)) {
        errors.push({
          line: lineNum,
          message: `未定義の変数 '${varName}' に代入しようとしています`,
          suggestion: `先に '${varName}' を宣言してください: let ${varName} = 初期値;`,
          code: line
        });
      } else {
        // Check for undefined variables in expression
        const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
        const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
        if (undefinedVars.length > 0) {
          const undefinedList = [...new Set(undefinedVars)].join(", ");
          errors.push({
            line: lineNum,
            message: `未定義の変数を使用しています: ${undefinedList}`,
            suggestion: `先に以下を宣言してください: let ${undefinedVars[0]} = 初期値;`,
            code: line
          });
        } else {
          try {
            const value = evaluateExpression(expr, env);
            env[varName] = value;
            trace.push({ line: lineNum, action: `代入`, detail: `${varName} = ${value}` });
          } catch (e) {
            errors.push({
              line: lineNum,
              message: `式の評価に失敗しました: ${expr}`,
              suggestion: `変数や演算子の綴りを確認してください。`,
              code: line
            });
          }
        }
      }
      continue;
    }

    // console.log
    const log = line.match(/^console\.log\s*\(\s*(.+?)\s*\);?$/);
    if (log) {
      const [, expr] = log;
      // Check for undefined variables
      const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
      const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
      if (undefinedVars.length > 0) {
        const undefinedList = [...new Set(undefinedVars)].join(", ");
        errors.push({
          line: lineNum,
          message: `未定義の変数を使用しています: ${undefinedList}`,
          suggestion: `先に以下を宣言してください: let ${undefinedVars[0]} = 初期値;`,
          code: line
        });
      } else {
        try {
          const value = evaluateExpression(expr, env);
          trace.push({ line: lineNum, action: `出力`, detail: String(value) });
        } catch (e) {
          errors.push({
            line: lineNum,
            message: `出力式の評価に失敗しました: ${expr}`,
            suggestion: `定義済みの変数を使用しているか確認してください。`,
            code: line
          });
        }
      }
      continue;
    }

    // return statement
    const ret = line.match(/^return\s+(.+?);?$/);
    if (ret) {
      const [, expr] = ret;
      // Check for undefined variables
      const usedVars = expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
      const undefinedVars = usedVars.filter(v => !declaredVars.has(v) && isNaN(v));
      if (undefinedVars.length > 0) {
        const undefinedList = [...new Set(undefinedVars)].join(", ");
        errors.push({
          line: lineNum,
          message: `未定義の変数を使用しています: ${undefinedList}`,
          suggestion: `先に以下を宣言してください: let ${undefinedVars[0]} = 初期値;`,
          code: line
        });
      } else {
        try {
          const value = evaluateExpression(expr, env);
          trace.push({ line: lineNum, action: `return`, detail: String(value) });
        } catch (e) {
          errors.push({
            line: lineNum,
            message: `return式の評価に失敗しました: ${expr}`,
            suggestion: `式が正しく記述されているか確認してください。`,
            code: line
          });
        }
      }
      continue;
    }

    // Unknown statement
    if (line) {
      errors.push({
        line: lineNum,
        message: `認識できない文です`,
        suggestion: `変数宣言 (let/const/var)、代入、console.log、return のいずれかを使用してください。`,
        code: line
      });
    }
  }

  if (errors.length > 0) {
    return { trace, errors, output: "" };
  }

  return { trace, errors: [], output: trace.filter((entry) => entry.action === "出力").map((entry) => entry.detail).join("\n") };
}

function DebugPage({ title, subtitle, source, setSource, result, error, onRun, placeholder, exampleCode, exampleLabel, languageLabel }) {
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
            <button className="ws-btn" onClick={() => setSource(exampleCode)}>サンプルを読み込む</button>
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
                  {result.errors.map((err, idx) => (
                    <div key={idx} className="ws-error" style={{ marginBottom: 8, paddingLeft: 12, borderLeft: "3px solid var(--danger)" }}>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>
                        {err.line > 0 ? `行 ${err.line}` : "コンパイルエラー"}
                      </div>
                      <div style={{ marginBottom: 4, fontSize: 13 }}>{err.message}</div>
                      {err.code && <div style={{ fontSize: 12, color: "var(--warn)", fontFamily: "monospace", marginBottom: 4, padding: "4px 8px", background: "rgba(251,191,36,0.1)", borderRadius: 4 }}>{err.code}</div>}
                      <div style={{ fontSize: 12, color: "var(--space)" }}>💡 {err.suggestion}</div>
                    </div>
                  ))}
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

export default function WhitespaceTranslator() {
  const [activePage, setActivePage] = useState("whitespace");
  const [source, setSource] = useState(EXAMPLE_OK);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [cSource, setCSource] = useState("int main() {\n  int x = 1;\n  x = x + 1;\n  printf(\"%d\", x);\n  return 0;\n}");
  const [cResult, setCResult] = useState(null);
  const [cError, setCError] = useState(null);
  const [jsSource, setJsSource] = useState("let x = 1;\nx = x + 1;\nconsole.log(x);");
  const [jsResult, setJsResult] = useState(null);
  const [jsError, setJsError] = useState(null);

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
          subtitle="変数宣言・代入・printf に対応した簡易的な C コンパイラです。構文エラーはここで表示されます。"
          source={cSource}
          setSource={setCSource}
          result={cResult}
          error={cError}
          onRun={handleRunC}
          placeholder={'例: int x = 1; x = x + 1; printf("%d", x);'}
          exampleCode={"int main() {\n  int x = 1;\n  x = x + 1;\n  printf(\"%d\", x);\n  return 0;\n}"}
          languageLabel="C"
        />
      ) : (
        <DebugPage
          title="JavaScriptコンパイラ"
          subtitle="変数宣言・代入・console.log に対応した簡易的な JavaScript コンパイラです。構文エラーはここで表示されます。"
          source={jsSource}
          setSource={setJsSource}
          result={jsResult}
          error={jsError}
          onRun={handleRunJS}
          placeholder="例: let x = 1; x = x + 1; console.log(x);"
          exampleCode={"let x = 1;\nx = x + 1;\nconsole.log(x);"}
          languageLabel="JavaScript"
        />
      )}
    </div>
  );
}