/* Подсветка кода без зависимостей.
   Работает и в браузере, и в Node (для рендера скриншотов PyCharm).
   hl.highlight(code, "python" | "json" | "bash" | "text") -> HTML-строка.
   hl.apply(root) — подсвечивает все <pre><code class="lang-..."> внутри root. */
(function (global) {
  "use strict";

  const PY_KEYWORDS = new Set([
    "and", "as", "assert", "async", "await", "break", "class", "continue",
    "def", "del", "elif", "else", "except", "finally", "for", "from", "global",
    "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass",
    "raise", "return", "try", "while", "with", "yield", "match", "case",
  ]);
  const PY_BUILTINS = new Set([
    "abs", "all", "any", "bool", "bytes", "callable", "dict", "dir", "enumerate",
    "eval", "filter", "float", "format", "frozenset", "getattr", "globals",
    "hasattr", "hash", "help", "id", "input", "int", "isinstance", "issubclass",
    "iter", "len", "list", "locals", "map", "max", "min", "next", "object",
    "open", "ord", "pow", "print", "property", "range", "repr", "reversed",
    "round", "set", "setattr", "slice", "sorted", "str", "sum", "super",
    "tuple", "type", "vars", "zip", "__import__", "Exception", "ValueError",
    "TypeError", "KeyError", "FileNotFoundError", "JSONDecodeError",
  ]);
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => s.replace(/[&<>"']/g, (ch) => ESC[ch]);
  const span = (cls, text) => `<span class="${cls}">${esc(text)}</span>`;

  const RE = new RegExp(
    [
      "(#[^\\n]*)",                                             // 1 comment
      '("""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\')',              // 2 triple string
      '([rbfuRBFU]{0,2}"(?:\\\\.|[^"\\\\\\n])*"|[rbfuRBFU]{0,2}\'(?:\\\\.|[^\'\\\\\\n])*\')', // 3 string
      "(\\b\\d+\\.?\\d*(?:[eE][+-]?\\d+)?\\b)",                 // 4 number
      "(@[A-Za-z_][\\w.]*)",                                    // 5 decorator
      "([A-Za-z_]\\w*)",                                        // 6 identifier
      "([+\\-*/%=<>!&|^~]+)",                                   // 7 operator
      "([:.,;()\\[\\]{}])",                                     // 8 punctuation
      "(\\s+)",                                                 // 9 space
    ].join("|"),
    "g"
  );

  function python(code) {
    let out = "";
    let last = "";
    let m;
    RE.lastIndex = 0;
    while ((m = RE.exec(code)) !== null) {
      if (m[1] !== undefined) {
        out += span("tk-com", m[1]);
        last = "comment";
      } else if (m[2] !== undefined || m[3] !== undefined) {
        out += span("tk-str", m[2] !== undefined ? m[2] : m[3]);
        last = "str";
      } else if (m[4] !== undefined) {
        out += span("tk-num", m[4]);
        last = "num";
      } else if (m[5] !== undefined) {
        out += span("tk-dec", m[5]);
        last = "dec";
      } else if (m[6] !== undefined) {
        const word = m[6];
        const after = code.slice(RE.lastIndex).match(/^\s*\(/);
        if (PY_KEYWORDS.has(word)) {
          out += span("tk-kw", word);
          last = "kw:" + word;
        } else if (PY_BUILTINS.has(word)) {
          out += span("tk-bi", word);
          last = "bi";
        } else if (word === "self" || word === "cls") {
          out += span("tk-self", word);
          last = "self";
        } else if (last === "kw:def" || last === "kw:class") {
          out += span(last === "kw:def" ? "tk-fn" : "tk-cls", word);
          last = "name";
        } else if (after) {
          out += span("tk-call", word);
          last = "call";
        } else if (/^[A-Z][A-Z0-9_]*$/.test(word)) {
          out += span("tk-const", word);
          last = "const";
        } else {
          out += esc(word);
          last = "name";
        }
      } else if (m[7] !== undefined) {
        out += span("tk-op", m[7]);
        last = "op";
      } else if (m[8] !== undefined) {
        out += span("tk-punct", m[8]);
        last = "punct";
      } else {
        out += esc(m[9] || "");
      }
    }
    return out;
  }

  /* JSON: ключи — отдельный цвет, значения — строки/числа/bool/null */
  const JRE = /("(?:\\.|[^"\\])*")(\s*:)?|(\b-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|\b(true|false|null)\b|([{}\[\],:])|(\s+)/g;
  function json(code) {
    return code.replace(JRE, (all, str, colon, num, kw, punct, space) => {
      if (str !== undefined) {
        return colon
          ? span("tk-key", str) + esc(colon)
          : span("tk-str", str);
      }
      if (num !== undefined) return span("tk-num", num);
      if (kw !== undefined) return span("tk-kw", kw);
      if (punct !== undefined) return span("tk-punct", punct);
      return esc(space || "");
    });
  }

  const BRE = /(#[^\n]*)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(\$\{?\w+\}?)|(^|\n)(\s*)([\w./-]+)|(\|{1,2}|&&|\|\||>>?|<|2>&1)|(--?[\w-]+)|(\s+)/g;
  function bash(code) {
    return code.replace(BRE, (all, com, str, variable, nl, ws, cmd, op, flag, space) => {
      let r = "";
      if (com !== undefined) return span("tk-com", com);
      if (str !== undefined) return span("tk-str", str);
      if (variable !== undefined) return span("tk-var", variable);
      if (cmd !== undefined) {
        r = (nl ? "\n" : "") + esc(ws) + span("tk-cmd", cmd);
        return r;
      }
      if (op !== undefined) return span("tk-op", op);
      if (flag !== undefined) return span("tk-flag", flag);
      return esc(space || "");
    });
  }

  function highlight(code, lang) {
    const l = (lang || "python").toLowerCase();
    if (l === "python" || l === "py") return python(code);
    if (l === "json") return json(code);
    if (l === "bash" || l === "sh" || l === "shell") return bash(code);
    return esc(code);
  }

  function apply(root) {
    const scope = root || document;
    scope.querySelectorAll("pre code[class*='lang-']").forEach((el) => {
      if (el.dataset.hl === "done") return;
      const lang = (el.className.match(/lang-([\w-]+)/) || [])[1] || "text";
      el.innerHTML = highlight(el.textContent, lang);
      el.dataset.hl = "done";
    });
  }

  const api = { highlight, apply, esc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.hl = api;
})(typeof window !== "undefined" ? window : globalThis);
