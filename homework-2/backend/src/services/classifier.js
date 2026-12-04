/**
 * Keyword-based ticket classifier.
 *
 * Category: every category has a keyword list; the category with the most
 * matches in subject + description wins (ties go to the earlier category in
 * CATEGORY_KEYWORDS order). No match -> "other".
 *
 * Priority: rules are checked from most to least severe (urgent, high, low);
 * the first level with a match wins. No match -> "medium" (the default).
 *
 * Confidence grows with the number of matched keywords and is lower for
 * fallback results ("other" / default "medium").
 */

const CATEGORY_KEYWORDS = {
  // bug_report comes before technical_issue: reproduction steps are the stronger signal.
  bug_report: [
    'steps to reproduce', 'reproduce', 'reproducible', 'expected behavior', 'expected result',
    'actual behavior', 'actual result', 'defect', 'regression', 'bug',
  ],
  account_access: [
    'login', 'log in', 'sign in', 'signin', 'password', 'reset password', '2fa',
    'two-factor', 'two factor', 'authentication', 'locked out', 'account locked',
    'verification code', 'username',
  ],
  billing_question: [
    'payment', 'invoice', 'refund', 'billing', 'charged', 'charge', 'subscription',
    'credit card', 'receipt', 'pricing', 'plan upgrade', 'overcharged',
  ],
  feature_request: [
    'feature request', 'feature', 'enhancement', 'would be nice', 'would like',
    'it would be great', 'add support', 'suggest', 'improvement', 'wish',
  ],
  technical_issue: [
    'error', 'crash', 'crashes', 'crashing', 'not working', "doesn't work", 'broken',
    'fails', 'failed', 'failure', 'timeout', 'slow', 'freezes', 'exception', '500',
  ],
};

const PRIORITY_KEYWORDS = {
  urgent: [
    "can't access", 'cannot access', 'can not access', 'critical', 'production down',
    'prod down', 'security', 'data breach', 'outage',
  ],
  high: ['important', 'blocking', 'blocker', 'asap', 'as soon as possible', 'urgent'],
  low: ['minor', 'cosmetic', 'suggestion', 'typo', 'nice to have', 'low priority'],
};

const PRIORITY_ORDER = ['urgent', 'high', 'low'];

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Match whole words/phrases only, so "bug" does not fire on "debugging".
 * A keyword directly negated ("not urgent", "no security issue") is ignored.
 */
function findKeywords(text, keywords) {
  return keywords.filter((kw) => new RegExp(
    `(?<!\\b(?:not|no|never)\\s)(?<![a-z0-9])${escapeRegExp(kw)}(?![a-z0-9])`,
  ).test(text));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function classifyCategory(text) {
  let best = { category: 'other', keywords: [] };
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    const found = findKeywords(text, keywords);
    if (found.length > best.keywords.length) best = { category, keywords: found };
  }
  const n = best.keywords.length;
  const confidence = n === 0 ? 0.3 : Math.min(0.95, 0.55 + 0.15 * n);
  return { ...best, confidence: round2(confidence) };
}

function classifyPriority(text) {
  for (const priority of PRIORITY_ORDER) {
    const found = findKeywords(text, PRIORITY_KEYWORDS[priority]);
    if (found.length > 0) {
      return { priority, keywords: found, confidence: round2(Math.min(0.95, 0.65 + 0.1 * found.length)) };
    }
  }
  return { priority: 'medium', keywords: [], confidence: 0.5 };
}

/**
 * Classify a ticket (or anything with subject/description).
 * @returns {{category, priority, confidence, reasoning, keywords_found}}
 */
function classify({ subject = '', description = '' } = {}) {
  const text = `${subject} ${description}`.toLowerCase();
  const cat = classifyCategory(text);
  const prio = classifyPriority(text);

  const reasoning = [
    cat.keywords.length
      ? `Category "${cat.category}" matched ${cat.keywords.length} keyword(s): ${cat.keywords.join(', ')}.`
      : 'No category keywords found; defaulted to "other".',
    prio.keywords.length
      ? `Priority "${prio.priority}" matched: ${prio.keywords.join(', ')}.`
      : 'No priority keywords found; defaulted to "medium".',
  ].join(' ');

  return {
    category: cat.category,
    priority: prio.priority,
    confidence: round2((cat.confidence + prio.confidence) / 2),
    category_confidence: cat.confidence,
    priority_confidence: prio.confidence,
    reasoning,
    keywords_found: [...new Set([...cat.keywords, ...prio.keywords])],
  };
}

module.exports = { classify, CATEGORY_KEYWORDS, PRIORITY_KEYWORDS };
