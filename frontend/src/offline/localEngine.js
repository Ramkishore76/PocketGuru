// On-device score analysis, rule-based encouragement, and BM25/IDF offline doubt tutor
// (works 100% without internet using cached FAQs, quiz explanations, summaries, and lesson notes).

const TOPIC_SUGGESTIONS = {
  weak: "Re-read that summary section and practice 5 easy questions.",
  improving: "Practice medium questions and ask a doubt on tricky parts.",
  strong:
    "Try challenge questions or teach-it-back by explaining the topic in your own words.",
};

const STOP_WORDS = new Set([
  "a", "about", "above", "all", "also", "an", "and", "any", "are", "as", "at",
  "be", "been", "being", "between", "both", "brief", "briefly", "but", "by",
  "called", "can", "could", "define", "definition", "describe", "detail",
  "details", "did", "difference", "different", "do", "does", "done", "each",
  "example", "examples", "explain", "find", "for", "from", "get", "give", "has",
  "have", "help", "how", "i", "in", "into", "is", "it", "its", "just", "know",
  "like", "list", "make", "makes", "many", "me", "mean", "meaning", "means",
  "more", "most", "much", "my", "name", "need", "note", "notes", "not", "of",
  "on", "only", "or", "other", "our", "out", "please", "purpose", "role",
  "said", "same", "short", "should", "show", "simple", "simpler", "some",
  "state", "such", "take", "tell", "than", "that", "the", "their", "them",
  "then", "there", "these", "they", "this", "those", "to", "two", "type",
  "types", "understand", "use", "used", "uses", "using", "very", "vs", "want",
  "was", "we", "were", "what", "when", "where", "which", "while", "who", "why",
  "will", "with", "work", "working", "works", "would", "write", "you", "your",
]);

function lightStem(word) {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("ing") && word.length > 5) return word.slice(0, -3);
  if (word.endsWith("ers") && word.length > 5) return word.slice(0, -3);
  if (word.endsWith("es") && word.length > 4 && !word.endsWith("ses")) {
    return word.slice(0, -2);
  }
  if (word.endsWith("ed") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/tcp\s+dump/g, "tcpdump")
    .replace(/ns[\s-]+2/g, "ns2")
    .replace(/ip[\s-]+config/g, "ipconfig")
    .replace(/ns[\s-]+lookup/g, "nslookup")
    .replace(/trace[\s-]+route/g, "traceroute")
    .replace(/net[\s-]+stat/g, "netstat")
    .replace(/if[\s-]+config/g, "ifconfig")
    .replace(/check[\s-]+sum/g, "checksum")
    .replace(/sub[\s-]+net/g, "subnet")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text) {
  return normalizeText(text)
    .split(" ")
    .map((t) => t.replace(/^-+|-+$/g, ""))
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function stemTokens(tokens) {
  return tokens.map(lightStem);
}

function uniqueTokens(tokens) {
  return Array.from(new Set(tokens));
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function simplifySentence(text) {
  const cleaned = String(text || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length === 0) return cleaned;
  const first = sentences[0];
  if (first.length <= 200) return first;
  return `${first.slice(0, 197).trimEnd()}...`;
}

function isBoilerplateOrCode(text) {
  const s = String(text || "").trim();
  if (s.length < 22) return true;
  if (/^(vision|mission|peos?|pos?|psos?|department of|academic year|aim:|date:|ex\.?no|output:|result:|algorithm:|program:|build successful|total time:|run:|enter\s+(the|your)|input:|sample\s+(input|output))/i.test(s)) {
    return true;
  }
  if (/build successful|total time:\s*\d|getlength\(\)|getdata\(\)|getbytes\(\)|datagrampacket|datagramsocket|new\s+datagram|new\s+socket|new\s+serversocket|new\s+scanner|bufferedreader|inputstreamreader|printstream|system\.out|system\.in|println\(|printf\(|throws\s+ioexception|public\s+static\s+void|public\s+class|import\s+java\.|catch\s*\(|string\s+args|\b\w+\.\w+\(.*\);/i.test(s)) {
    return true;
  }
  if (/^(import\s+|public\s+|private\s+|protected\s+|try\s*\{|catch\s*\(|finally\s*\{|\}\s*$|\/\/|\/\*|\*\/)/i.test(s)) {
    return true;
  }
  // Skip lines ending with code punctuation/assignment or containing obvious code syntax
  if (/[;{}=]$/.test(s) && !/\.$/.test(s)) return true;
  if (/\w+\s*=\s*new\s+/.test(s) || /\(\)\s*;/.test(s)) return true;
  // Skip lines that are mostly punctuation/code symbols or numbers
  const alphaCount = (s.match(/[a-zA-Z]/g) || []).length;
  if (alphaCount / s.length < 0.5) return true;
  return false;
}

function isExercisePrompt(text) {
  return /^(write\s+a\s+(code|program|java)|to\s+write\s+a\s+(code|program|java)|to\s+implement\s+|learn\s+to\s+use\s+commands|capture\s+ping|simulate\s+using|study\s+of\s+|simulation\s+of\s+)/i.test(
    String(text || "").trim()
  );
}

function cleanPassageText(text) {
  return String(text || "")
    .replace(/[\uf0b7\u2022\u25cf\u25aa]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildNotePassages(lesson) {
  const rawChunks =
    Array.isArray(lesson?.chunks) && lesson.chunks.length > 0
      ? lesson.chunks
      : lesson?.content
      ? [lesson.content]
      : [];

  const passages = [];
  for (const chunk of rawChunks) {
    const lines = String(chunk || "")
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    let currentHeading = "";
    let buffer = [];

    const flush = () => {
      if (!buffer.length) return;
      const body = buffer.join(" ").replace(/\s+/g, " ").trim();
      buffer = [];
      if (isBoilerplateOrCode(body)) return;

      // Split oversized paragraphs into clean 2-3 sentence passages while keeping heading.
      const sentences = body
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 18 && !isBoilerplateOrCode(s));

      if (!sentences.length) return;

      for (let i = 0; i < sentences.length; i += 2) {
        const slice = cleanPassageText(sentences.slice(i, i + 2).join(" "));
        const text =
          slice.length > 520 ? `${slice.slice(0, 517).trimEnd()}...` : slice;
        if (isBoilerplateOrCode(text)) continue;
        passages.push({
          origin: "Lesson Notes",
          heading: currentHeading,
          text,
          searchText: currentHeading ? `${currentHeading}: ${text}` : text,
          sourcePriority: isExercisePrompt(text) ? 0.55 : 1.0,
        });
      }
    };

    for (const line of lines) {
      // Detect short section headings like "Tcpdump:", "Netstat", "CRC", "Distance Vector Routing:"
      const isHeading =
        line.length >= 2 &&
        line.length <= 55 &&
        !line.endsWith(".") &&
        !line.endsWith(";") &&
        !/^(import |public |private |int |void |string |for |while |if |else |return |system\.)/i.test(line) &&
        (/^[A-Z][A-Za-z0-9\s\-/()]+:?$/.test(line) || line.endsWith(":"));

      if (isHeading && !/^(AIM|DATE|EX\.NO|OUTPUT|RESULT|PRE-LAB|PRE-LAB DISCUSSION|ALGORITHM|PROGRAM):?$/i.test(line)) {
        flush();
        currentHeading = line.replace(/:$/, "").trim();
        continue;
      }
      if (/^(PRE-LAB DISCUSSION|AIM|DATE|EX\.NO|OUTPUT|RESULT|ALGORITHM|PROGRAM):?$/i.test(line)) {
        flush();
        currentHeading = "";
        continue;
      }

      if (isBoilerplateOrCode(line)) {
        flush();
        continue;
      }

      buffer.push(line);
      if (buffer.join(" ").length >= 340) {
        flush();
      }
    }
    flush();
  }

  return passages;
}

function buildDocuments({ lesson = null, summary = null, faqs = [], quiz = null } = {}) {
  const docs = [];

  for (const faq of Array.isArray(faqs) ? faqs : []) {
    if (!faq?.question || !faq?.answer) continue;
    docs.push({
      origin: "Cached FAQ",
      heading: faq.question,
      text: faq.answer,
      example: faq.example || "",
      check_question: `Can you explain "${faq.question}" in your own words?`,
      searchText: `${faq.question} ${faq.question} ${faq.answer}`,
      sourcePriority: 1.35,
    });
  }

  for (const q of Array.isArray(quiz?.questions) ? quiz.questions : []) {
    if (!q?.question || !q?.explanation) continue;
    const correctOpt =
      Array.isArray(q.options) && q.options[q.correct_index] != null
        ? String(q.options[q.correct_index])
        : "";
    docs.push({
      origin: "Quiz Explanation",
      heading: q.topic || q.question,
      text: q.explanation,
      example: correctOpt ? `Key answer: ${correctOpt}` : "",
      check_question: q.question,
      searchText: `${q.topic || ""} ${q.question} ${q.explanation} ${correctOpt}`,
      sourcePriority: 1.2,
    });
  }

  if (summary?.main_points && Array.isArray(summary.main_points)) {
    for (const pt of summary.main_points) {
      if (!pt) continue;
      docs.push({
        origin: "Lesson Summary",
        heading: "",
        text: pt,
        example: "",
        check_question: "",
        searchText: pt,
        sourcePriority: 0.9,
      });
    }
  }

  if (summary?.summary) {
    const sentences = String(summary.summary)
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 20);
    for (const s of sentences) {
      docs.push({
        origin: "Lesson Summary",
        heading: "",
        text: s,
        example: "",
        check_question: "",
        searchText: s,
        sourcePriority: 0.85,
      });
    }
  }

  docs.push(...buildNotePassages(lesson));
  return docs;
}

function buildBm25Index(docs) {
  const tokenizedDocs = docs.map((doc) => {
    const tokens = stemTokens(tokenize(doc.searchText));
    const tf = new Map();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }
    const headingNorm = normalizeText(doc.heading || "");
    const textNorm = normalizeText(doc.text || "");
    return { doc, tokens, tf, len: tokens.length, headingNorm, textNorm };
  });

  const N = tokenizedDocs.length || 1;
  const avgLen =
    tokenizedDocs.reduce((sum, d) => sum + d.len, 0) / N || 1;
  const df = new Map();

  for (const item of tokenizedDocs) {
    for (const tok of item.tf.keys()) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  const idf = (tok) => {
    const n = df.get(tok) || 0;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  };

  return { tokenizedDocs, avgLen, idf, df };
}

function scoreDocBm25(index, item, queryRawTokens, queryStemTokens, rawQueryNorm) {
  const k1 = 1.4;
  const b = 0.6;
  let score = 0;
  let matchedCount = 0;
  let matchedIdf = 0;
  let totalIdf = 0;

  for (let i = 0; i < queryStemTokens.length; i += 1) {
    const stem = queryStemTokens[i];
    const raw = queryRawTokens[i];
    const termIdf = index.idf(stem);
    totalIdf += termIdf;

    const tf = item.tf.get(stem) || 0;
    if (tf > 0) {
      matchedCount += 1;
      matchedIdf += termIdf;
      const denom = tf + k1 * (1 - b + (b * item.len) / index.avgLen);
      score += termIdf * ((tf * (k1 + 1)) / denom);

      // Strong boost when the exact term appears in the section heading / FAQ title!
      if (
        item.headingNorm &&
        new RegExp(`\\b${escapeRegex(raw)}\\b`).test(item.headingNorm)
      ) {
        score += termIdf * 2.4;
      }

      // Extra boost for definitional sentences like "Tcpdump is..." / "CRC stands for..."
      if (
        new RegExp(
          `\\b${escapeRegex(raw)}\\b\\s+(is|are|refers|means|allows|checks|helps|sends|stands|uses|provides|works|computes|converts|defines)\\b`
        ).test(item.textNorm)
      ) {
        score += termIdf * 1.4;
      }
    }
  }

  if (matchedCount === 0) {
    return { score: 0, matchedCount: 0, coverage: 0, idfCoverage: 0 };
  }

  const coverage = matchedCount / queryStemTokens.length;
  const idfCoverage = totalIdf > 0 ? matchedIdf / totalIdf : coverage;

  // Boost exact multi-word phrase match inside the heading or passage.
  if (queryRawTokens.length >= 2) {
    const phrase = queryRawTokens.join(" ");
    if (item.textNorm.includes(phrase) || item.headingNorm.includes(phrase)) {
      score += 3.5;
    }
  }
  if (rawQueryNorm.length >= 6 && item.headingNorm.includes(rawQueryNorm)) {
    score += 4.0;
  }

  // Strongly penalize partial matches that miss the rare/important query term!
  const finalScore = score * (0.45 + 0.55 * idfCoverage) * item.doc.sourcePriority;
  return { score: finalScore, matchedCount, coverage, idfCoverage };
}

function buildSuggestions(faqs, quiz, summary) {
  const suggestions = [];
  for (const faq of (Array.isArray(faqs) ? faqs : []).slice(0, 3)) {
    if (faq?.question) suggestions.push(faq.question);
  }
  for (const term of (Array.isArray(summary?.key_terms) ? summary.key_terms : []).slice(0, 3)) {
    if (suggestions.length >= 5) break;
    const candidate = `What is ${term}?`;
    if (!suggestions.includes(candidate)) suggestions.push(candidate);
  }
  for (const q of (Array.isArray(quiz?.questions) ? quiz.questions : []).slice(0, 2)) {
    if (suggestions.length >= 5) break;
    if (q?.question && !suggestions.includes(q.question)) {
      suggestions.push(q.question);
    }
  }
  return suggestions.slice(0, 4);
}

function searchBest(index, queryText) {
  const rawNorm = normalizeText(queryText);
  const rawTokens = uniqueTokens(tokenize(queryText));
  const stemmed = stemTokens(rawTokens);
  if (!stemmed.length) return [];

  return index.tokenizedDocs
    .map((item) => ({
      item,
      ...scoreDocBm25(index, item, rawTokens, stemmed, rawNorm),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
}

function isConfidentMatch(best, totalQueryTerms) {
  if (!best || best.matchedCount === 0) return false;
  if (totalQueryTerms === 1) {
    return best.score >= 1.6;
  }
  // For multi-word queries, require matching at least half the weighted meaning (idfCoverage >= 0.48)
  // OR matching >= 2 distinct terms with a strong score.
  if (best.idfCoverage >= 0.48 && best.score >= 1.8) return true;
  if (best.matchedCount >= 2 && best.score >= 2.6) return true;
  return false;
}

/**
 * Answer a student's doubt 100% offline using BM25/IDF retrieval over cached
 * FAQs, quiz explanations, summary points, and structured lesson notes.
 */
export function answerDoubtOffline(
  question,
  { lesson = null, summary = null, faqs = [], quiz = null } = {},
  level = "normal"
) {
  const qText = String(question || "").trim();
  const docs = buildDocuments({ lesson, summary, faqs, quiz });
  const suggestedQuestions = buildSuggestions(faqs, quiz, summary);

  if (docs.length === 0) {
    return {
      source: "offline_local",
      matched_from: "Not Saved Offline",
      not_found: true,
      explanation:
        "This lesson's notes are not saved on your device yet. Connect to the internet briefly and tap 'Save for Offline' so PocketGuru can answer doubts without internet.",
      example: "",
      check_question: "",
      suggested_questions: [],
      level,
    };
  }

  const index = buildBm25Index(docs);

  // Special handling for comparison questions: "difference between X and Y" / "X vs Y"
  const compareMatch = qText.match(
    /(?:difference(?:s)?\s+between|compare)\s+(.+?)\s+(?:and|vs\.?|versus)\s+(.+?)[?.!]*$/i
  ) || qText.match(/^(.+?)\s+(?:vs\.?|versus)\s+(.+?)[?.!]*$/i);

  if (compareMatch) {
    const termA = compareMatch[1].trim();
    const termB = compareMatch[2].trim();
    const bestA = searchBest(index, termA)[0];
    const bestB = searchBest(index, termB)[0];

    const tokensA = uniqueTokens(tokenize(termA)).length || 1;
    const tokensB = uniqueTokens(tokenize(termB)).length || 1;

    if (isConfidentMatch(bestA, tokensA) && isConfidentMatch(bestB, tokensB)) {
      const textA =
        level === "simpler"
          ? simplifySentence(bestA.item.doc.text)
          : bestA.item.doc.text;
      const textB =
        level === "simpler"
          ? simplifySentence(bestB.item.doc.text)
          : bestB.item.doc.text;

      return {
        source: "offline_local",
        matched_from: "Comparison · Saved Notes",
        explanation: `${termA}: ${textA}\n\n${termB}: ${textB}`,
        example: bestA.item.doc.example || bestB.item.doc.example || "",
        check_question: `What is one key difference between ${termA} and ${termB}?`,
        suggested_questions: suggestedQuestions,
        level,
      };
    }
  }

  const rawTokens = uniqueTokens(tokenize(qText));
  const results = searchBest(index, qText);
  const best = results[0];

  if (isConfidentMatch(best, rawTokens.length)) {
    const chosen = best.item.doc;
    let explanation = chosen.text;

    // For normal mode from Lesson Notes, append a second distinct sentence only if it's strongly relevant.
    if (level === "normal" && chosen.origin === "Lesson Notes" && results.length > 1) {
      const runnerUp = results[1];
      if (
        runnerUp.item.doc.text !== chosen.text &&
        runnerUp.item.doc.heading === chosen.heading &&
        runnerUp.idfCoverage >= 0.45 &&
        runnerUp.score >= best.score * 0.65 &&
        explanation.length < 280
      ) {
        explanation = `${explanation} ${runnerUp.item.doc.text}`;
      }
    }

    if (level === "simpler") {
      explanation = simplifySentence(explanation);
    }

    const prefix =
      chosen.origin === "Lesson Notes" &&
      chosen.heading &&
      !explanation.toLowerCase().startsWith(chosen.heading.toLowerCase())
        ? `${chosen.heading}: `
        : "";

    return {
      source: "offline_local",
      matched_from: chosen.origin,
      explanation: `${prefix}${explanation}`,
      example: chosen.example || "",
      check_question:
        chosen.check_question ||
        (chosen.heading
          ? `Can you explain "${chosen.heading}" in your own words?`
          : "Can you summarize this point in one sentence?"),
      suggested_questions: [],
      level,
    };
  }

  // Honest low-confidence fallback — never return an unrelated paragraph!
  return {
    source: "offline_local",
    matched_from: "Not Found Offline",
    not_found: true,
    explanation: `I couldn't find a direct answer for "${qText}" in this lesson's saved notes while offline. Your question is queued and will get a full AI answer once you're back online.`,
    example: "",
    check_question: "",
    suggested_questions: suggestedQuestions,
    level,
  };
}

export function classifyTopic(scorePercent) {
  if (scorePercent < 50) return "weak";
  if (scorePercent < 75) return "improving";
  return "strong";
}

export function suggestNextStep(status) {
  return TOPIC_SUGGESTIONS[status] || TOPIC_SUGGESTIONS.improving;
}

export function analyzeQuizLocally(quiz, answers = {}) {
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  if (!questions.length) {
    throw new Error("Quiz has no questions to grade offline.");
  }

  let correctCount = 0;
  const topicCounts = {};
  const questionReview = [];

  for (const q of questions) {
    const qId = Number(q.id);
    const topic = String(q.topic);
    const correctIndex = Number(q.correct_index);
    const rawSelected = answers[String(qId)] ?? answers[qId];
    const selectedIndex =
      rawSelected === undefined || rawSelected === null
        ? null
        : Number(rawSelected);
    const isCorrect = selectedIndex !== null && selectedIndex === correctIndex;

    if (!topicCounts[topic]) {
      topicCounts[topic] = { correct: 0, total: 0 };
    }
    topicCounts[topic].total += 1;
    if (isCorrect) {
      correctCount += 1;
      topicCounts[topic].correct += 1;
    }

    questionReview.push({
      question_id: qId,
      topic,
      question: q.question,
      selected_index: selectedIndex,
      correct_index: correctIndex,
      is_correct: isCorrect,
      explanation: isCorrect ? null : q.explanation,
    });
  }

  const totalQuestions = questions.length;
  const overallScore =
    Math.round((correctCount / totalQuestions) * 100 * 100) / 100;

  const topicScores = {};
  for (const [topic, counts] of Object.entries(topicCounts)) {
    const topicPct =
      Math.round((counts.correct / counts.total) * 100 * 100) / 100;
    const status = classifyTopic(topicPct);
    topicScores[topic] = {
      score: topicPct,
      correct: counts.correct,
      total: counts.total,
      status,
      suggestion: suggestNextStep(status),
    };
  }

  return {
    attempt_id: Date.now(),
    quiz_id: Number(quiz.quiz_id),
    lesson_id: Number(quiz.lesson_id),
    score: overallScore,
    correct_count: correctCount,
    total_questions: totalQuestions,
    topic_scores: topicScores,
    question_review: questionReview,
    date: new Date().toISOString(),
    offline: true,
  };
}

function formatPercent(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded}%`;
}

export function calculateStreak(timestamps = []) {
  const dayKeys = new Set();
  for (const ts of timestamps) {
    if (!ts) continue;
    const isoDay = String(ts).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) {
      dayKeys.add(isoDay);
    }
  }
  if (!dayKeys.size) return 0;

  const sorted = Array.from(dayKeys).sort();
  let streak = 1;
  let current = new Date(`${sorted[sorted.length - 1]}T00:00:00Z`);

  for (let i = sorted.length - 2; i >= 0; i -= 1) {
    const expectedPrev = new Date(current.getTime() - 86400000)
      .toISOString()
      .slice(0, 10);
    if (sorted[i] === expectedPrev) {
      streak += 1;
      current = new Date(`${sorted[i]}T00:00:00Z`);
    } else {
      break;
    }
  }
  return streak;
}

export function computeBadges(attempts = [], streakDays = 0) {
  const badges = [];
  if (attempts.length >= 1) {
    badges.push("First Quiz");
  }
  if (streakDays >= 3) {
    badges.push("3-Day Streak");
  }

  let hasTopicMaster = false;
  let hadLowOverall = null;
  const lowTopicScores = {};
  let hasComeback = false;

  for (const attempt of attempts) {
    const overall = Number(attempt.score);
    if (hadLowOverall !== null && overall > hadLowOverall) {
      hasComeback = true;
    }
    if (overall < 50) {
      hadLowOverall =
        hadLowOverall === null ? overall : Math.min(hadLowOverall, overall);
    }

    for (const [topic, info] of Object.entries(attempt.topic_scores || {})) {
      const tScore = Number(info.score);
      if (tScore >= 90) {
        hasTopicMaster = true;
      }
      if (
        Object.prototype.hasOwnProperty.call(lowTopicScores, topic) &&
        tScore > lowTopicScores[topic]
      ) {
        hasComeback = true;
      }
      if (tScore < 50) {
        lowTopicScores[topic] = Object.prototype.hasOwnProperty.call(
          lowTopicScores,
          topic
        )
          ? Math.min(lowTopicScores[topic], tScore)
          : tScore;
      }
    }
  }

  if (hasTopicMaster) badges.push("Topic Master");
  if (hasComeback) badges.push("Comeback");
  return badges;
}

export function buildOfflineEncouragement(
  lessonId,
  lessonAttempts = [],
  allAttempts = []
) {
  const timestamps = (allAttempts.length ? allAttempts : lessonAttempts).map(
    (a) => a.date
  );
  const streakDays = calculateStreak(timestamps);
  const badges = computeBadges(lessonAttempts, streakDays);
  const ruleMessages = [];

  if (!lessonAttempts.length) {
    ruleMessages.push(
      "Take your first quiz on this lesson to start tracking your progress and earning badges!"
    );
  } else if (lessonAttempts.length === 1) {
    const latest = lessonAttempts[0];
    const overall = formatPercent(latest.score);
    ruleMessages.push(
      latest.score < 50
        ? `Great first try! You scored ${overall} and found key topics to grow.`
        : `Great start! You scored ${overall} on your first quiz.`
    );
    for (const [topic, info] of Object.entries(latest.topic_scores || {})) {
      const pct = formatPercent(info.score);
      if (info.score >= 75) {
        ruleMessages.push(`Strong start in ${topic} at ${pct}!`);
      } else if (info.score < 50) {
        ruleMessages.push(
          `${topic} is at ${pct} — one of your topics to grow next.`
        );
      } else {
        ruleMessages.push(
          `You scored ${pct} in ${topic} — keep building on it!`
        );
      }
    }
  } else {
    const prev = lessonAttempts[lessonAttempts.length - 2];
    const latest = lessonAttempts[lessonAttempts.length - 1];
    const prevTopics = prev.topic_scores || {};
    const latestTopics = latest.topic_scores || {};

    for (const [topic, info] of Object.entries(latestTopics)) {
      const curVal = Number(info.score);
      if (Object.prototype.hasOwnProperty.call(prevTopics, topic)) {
        const prevVal = Number(prevTopics[topic].score);
        if (curVal > prevVal) {
          ruleMessages.push(
            `You improved ${topic} from ${formatPercent(prevVal)} to ${formatPercent(curVal)}!`
          );
        } else if (curVal === prevVal) {
          ruleMessages.push(
            curVal < 50
              ? `${topic} stayed at ${formatPercent(curVal)} — still one of your topics to grow.`
              : `You stayed steady in ${topic} at ${formatPercent(curVal)}!`
          );
        } else {
          ruleMessages.push(
            `${topic} moved from ${formatPercent(prevVal)} to ${formatPercent(curVal)} — a topic to grow next.`
          );
        }
      } else {
        ruleMessages.push(`You scored ${formatPercent(curVal)} in ${topic}!`);
      }
    }

    const prevOverall = Number(prev.score);
    const curOverall = Number(latest.score);
    if (curOverall > prevOverall) {
      ruleMessages.push(
        `Overall score improved from ${formatPercent(prevOverall)} to ${formatPercent(curOverall)}!`
      );
    } else if (curOverall < prevOverall) {
      ruleMessages.push(
        `Overall score moved from ${formatPercent(prevOverall)} to ${formatPercent(curOverall)} — focus on your topics to grow!`
      );
    } else {
      ruleMessages.push(
        `Overall score held steady at ${formatPercent(curOverall)}.`
      );
    }
  }

  if (streakDays >= 2) {
    ruleMessages.push(`You're on a ${streakDays}-day study streak!`);
  }

  const topTwo = ruleMessages.slice(0, 2);
  let message = topTwo.join(" ");
  if (badges.length && topTwo.length < 2) {
    message = `${message} Badges earned: ${badges.join(", ")}.`;
  }

  return {
    lesson_id: Number(lessonId),
    message: message.trim(),
    rule_messages: ruleMessages,
    streak_days: streakDays,
    badges,
    source: "rule_based",
  };
}
