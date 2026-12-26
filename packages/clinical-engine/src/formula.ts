export interface FormulaEvaluationResult {
  value: number | null;
  warning?: string;
}

/**
 * Safe recursive-descent arithmetic parser for clinical formulas (zero eval()).
 * Supports +, -, *, /, parentheses, and uppercase parameter code identifiers (e.g. CHOL - HDL - (TG / 5)).
 */
export function evaluateSafeArithmetic(
  expression: string,
  variables: Record<string, number | null | undefined>,
): number | null {
  const tokens: string[] = [];
  let i = 0;
  const src = expression.trim();

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < src.length && /[0-9.]/.test(src[i])) num += src[i++];
      tokens.push(num);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let ident = '';
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) ident += src[i++];
      tokens.push(ident);
      continue;
    }
    return null; // Reject unexpected characters
  }

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    if (pos >= tokens.length) return null;
    const tok = tokens[pos];
    if (tok === '-') {
      pos++;
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (tok === '(') {
      pos++;
      const val = parseExpression();
      if (tokens[pos] !== ')') return null;
      pos++;
      return val;
    }
    if (/^[0-9.]+$/.test(tok)) {
      pos++;
      const parsed = Number(tok);
      return Number.isFinite(parsed) ? parsed : null;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
      pos++;
      const v = variables[tok];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }
    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

/**
 * Evaluates a clinical parameter formula with medical domain safety guards
 * (e.g. Friedewald LDL guard when Triglycerides >= 400 mg/dL, CKD-EPI eGFR).
 */
export function evaluateClinicalFormula(
  formulaExpr: string,
  variables: Record<string, number | null | undefined>,
  decimalPlaces = 2,
  patientContext?: { ageYears?: number; gender?: 'MALE' | 'FEMALE' },
): FormulaEvaluationResult {
  const expr = formulaExpr.trim();

  // Clinical Guard: Friedewald LDL formula invalid when TG >= 400 mg/dL
  if (expr === 'FRIEDEWALD_LDL') {
    const chol = variables.CHOL;
    const hdl = variables.HDL;
    const tg = variables.TG;
    if (chol == null || hdl == null || tg == null) return { value: null };
    if (tg >= 400) {
      return {
        value: null,
        warning: 'LDL cannot be calculated via Friedewald when Triglycerides >= 400 mg/dL; perform Direct LDL.',
      };
    }
    const ldl = chol - hdl - tg / 5;
    return { value: roundTo(Math.max(0, ldl), decimalPlaces) };
  }

  // Clinical Formula: CKD-EPI 2021 Race-Free eGFR
  if (expr === 'CKD_EPI_EGFR') {
    const cr = variables.CREAT;
    const age = patientContext?.ageYears;
    const gender = patientContext?.gender;
    if (cr == null || cr <= 0 || age == null || !gender) return { value: null };
    const kappa = gender === 'FEMALE' ? 0.7 : 0.9;
    const alpha = gender === 'FEMALE' ? -0.241 : -0.302;
    const sexFactor = gender === 'FEMALE' ? 1.012 : 1.0;
    const ratio = cr / kappa;
    const egfr =
      142 *
      Math.pow(Math.min(ratio, 1), alpha) *
      Math.pow(Math.max(ratio, 1), -1.2) *
      Math.pow(0.9938, age) *
      sexFactor;
    return { value: roundTo(egfr, decimalPlaces) };
  }

  const raw = evaluateSafeArithmetic(expr, variables);
  if (raw === null) return { value: null };
  return { value: roundTo(raw, decimalPlaces) };
}

export function roundTo(value: number, decimalPlaces: number): number {
  const factor = Math.pow(10, decimalPlaces);
  return Math.round(value * factor) / factor;
}
