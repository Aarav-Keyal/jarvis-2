import { useEffect, useState } from 'react';
import { Delete } from 'lucide-react';

/**
 * Safe recursive-descent scientific expression evaluator (NO eval / Function).
 * Supports + - * / % ^, parentheses, implicit multiplication, sin/cos/tan/sqrt/abs/log/ln, pi, e.
 */
export function evaluateSafeMath(rawInput: string, xValue?: number): number {
  const src = rawInput
    .replace(/π/g, 'pi')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√/g, 'sqrt');

  type Tok =
    | { type: 'num'; value: number }
    | { type: 'id'; value: string }
    | { type: 'op'; value: string }
    | { type: 'paren'; value: '(' | ')' };

  const tokens: Tok[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < src.length && /[0-9.]/.test(src[i]!)) {
        numStr += src[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error('Invalid number');
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i]!)) {
        id += src[i++];
      }
      tokens.push({ type: 'id', value: id.toLowerCase() });
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unsupported character '${ch}'`);
  }

  // Insert implicit multiplication: 2x, 2(x+1), )x, )(, x(2)
  const expanded: Tok[] = [];
  const fnNames = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'log', 'ln', 'exp']);
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k]!;
    const prev = expanded[expanded.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === 'num' ||
        (prev.type === 'paren' && prev.value === ')') ||
        (prev.type === 'id' && !fnNames.has(prev.value));
      const curStartsVal =
        cur.type === 'num' ||
        cur.type === 'id' ||
        (cur.type === 'paren' && cur.value === '(');
      if (prevIsVal && curStartsVal) {
        expanded.push({ type: 'op', value: '*' });
      }
    }
    expanded.push(cur);
  }

  let pos = 0;
  const peek = () => expanded[pos];
  const consume = () => expanded[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume()!.value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      (peek()?.value === '*' || peek()?.value === '/' || peek()?.value === '%')
    ) {
      const op = consume()!.value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek()?.value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume()!.value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = consume();
    if (!tok) throw new Error('Unexpected end');
    if (tok.type === 'num') return tok.value;
    if (tok.type === 'paren' && tok.value === '(') {
      const val = parseExpr();
      const close = consume();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('Missing )');
      }
      return val;
    }
    if (tok.type === 'id') {
      if (tok.value === 'pi') return Math.PI;
      if (tok.value === 'e') return Math.E;
      if (tok.value === 'x' && xValue !== undefined) return xValue;

      if (fnNames.has(tok.value)) {
        const open = consume();
        if (!open || open.type !== 'paren' || open.value !== '(') {
          throw new Error(`Expected ( after ${tok.value}`);
        }
        const arg = parseExpr();
        const close = consume();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error('Missing )');
        }
        switch (tok.value) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'asin':
            return Math.asin(arg);
          case 'acos':
            return Math.acos(arg);
          case 'atan':
            return Math.atan(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
          case 'exp':
            return Math.exp(arg);
        }
      }
      throw new Error(`Unknown identifier '${tok.value}'`);
    }
    throw new Error('Syntax error');
  }

  const result = parseExpr();
  if (pos < expanded.length) throw new Error('Trailing tokens');
  return result;
}

interface CalculatorWidgetProps {
  initialExpression?: string;
}

const KEYS: Array<{ label: string; insert?: string; action?: 'clear' | 'back' | 'eq'; accent?: boolean }> = [
  { label: 'sin', insert: 'sin(' },
  { label: 'cos', insert: 'cos(' },
  { label: 'tan', insert: 'tan(' },
  { label: '√', insert: 'sqrt(' },
  { label: 'C', action: 'clear' },
  { label: 'log', insert: 'log(' },
  { label: 'ln', insert: 'ln(' },
  { label: '(', insert: '(' },
  { label: ')', insert: ')' },
  { label: '⌫', action: 'back' },
  { label: 'π', insert: 'pi' },
  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '÷', insert: '/' },
  { label: 'xʸ', insert: '^' },
  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '×', insert: '*' },
  { label: 'x²', insert: '^2' },
  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '−', insert: '-' },
  { label: 'e', insert: 'e' },
  { label: '0', insert: '0' },
  { label: '.', insert: '.' },
  { label: '=', action: 'eq', accent: true },
  { label: '+', insert: '+' },
];

export function CalculatorWidget({ initialExpression }: CalculatorWidgetProps) {
  const [expr, setExpr] = useState(initialExpression || '');
  const [result, setResult] = useState('0');
  const [history, setHistory] = useState<Array<{ expr: string; ans: string }>>([]);

  const runEval = (expression: string) => {
    const clean = expression.trim();
    if (!clean) {
      setResult('0');
      return;
    }
    try {
      const val = evaluateSafeMath(clean);
      const formatted = Number.isFinite(val)
        ? Number(val.toPrecision(10)).toString()
        : 'Undefined';
      setResult(formatted);
      setHistory((prev) => [{ expr: clean, ans: formatted }, ...prev.slice(0, 7)]);
    } catch {
      setResult('Syntax Error');
    }
  };

  useEffect(() => {
    if (initialExpression && initialExpression.trim()) {
      setExpr(initialExpression);
      runEval(initialExpression);
    }
  }, [initialExpression]);

  const handleKeyPress = (k: (typeof KEYS)[number]) => {
    if (k.action === 'clear') {
      setExpr('');
      setResult('0');
    } else if (k.action === 'back') {
      setExpr((prev) => prev.slice(0, -1));
    } else if (k.action === 'eq') {
      runEval(expr);
    } else if (k.insert) {
      setExpr((prev) => prev + k.insert);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="card" style={{ padding: '8px 10px', textAlign: 'right' }}>
        <input
          className="field"
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              runEval(expr);
            }
          }}
          placeholder="Type expression e.g. 45 * sin(pi/4)"
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            textAlign: 'right',
            fontSize: 12,
            color: 'var(--muted)',
          }}
        />
        <div
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: 'var(--accent)',
            fontVariantNumeric: 'tabular-nums',
            marginTop: 2,
            overflowX: 'auto',
          }}
        >
          {result}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
        {KEYS.map((k) => (
          <button
            key={k.label}
            type="button"
            className={`ops-btn${k.accent ? ' hw-key-accent' : ''}`}
            style={{
              padding: '7px 4px',
              textAlign: 'center',
              fontSize: 12,
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
            }}
            onClick={() => handleKeyPress(k)}
          >
            {k.label === '⌫' ? <Delete size={13} /> : k.label}
          </button>
        ))}
      </div>

      {history.length > 0 && (
        <div style={{ maxHeight: 72, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {history.map((h, idx) => (
            <button
              key={`${h.expr}_${idx}`}
              type="button"
              onClick={() => {
                setExpr(h.expr);
                setResult(h.ans);
              }}
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 7,
                padding: '3px 7px',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <span style={{ opacity: 0.7 }}>{h.expr}</span>
              <span style={{ color: 'var(--accent)', fontWeight: 700 }}>= {h.ans}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
