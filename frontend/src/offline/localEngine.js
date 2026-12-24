// On-device score analysis, rule-based encouragement, and offline doubt tutor
// (works 100% without internet using cached lesson content, summaries, and FAQs).

const TOPIC_SUGGESTIONS = {
  weak: "Re-read that summary section and practice 5 easy questions.",
  improving: "Practice medium questions and ask a doubt on tricky parts.",
  strong:
    "Try challenge questions or teach-it-back by explaining the topic in your own words.",
};

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does", "for",
  "from", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "tell",
  "that", "the", "this", "to", "what", "when", "where", "which", "who", "why",
  "will", "with", "about", "explain", "mean", "means", "meaning", "give",
  "please", "help", "understand", "example", "between",
]);

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function overlapScore(queryTokens, queryText, candidateText) {
  if (!candidateText) return 0;
  const candLower = String(candidateText).toLowerCase();
  const candTokens = new Set(tokenize(candLower));
  let score = 0;

  for (const qt of queryTokens) {
    if (candTokens.has(qt)) {
      score += 2;
    } else if (qt.length >= 4 && candLower.includes(qt)) {
      score += 1;
    }
  }

  const cleanedQuery = queryText.toLowerCase().trim();
  if (cleanedQuery.length >= 5 && candLower.includes(cleanedQuery)) {
    score += 4;
  }

  return score;
}

function simplifySentence(text) {
  const cleaned = String(text || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length === 0) return cleaned;
  const first = sentences[0];
  if (first.length <= 180) return first;
  return `${first.slice(0, 177).trimEnd()}...`;
}

function splitIntoSentences(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);
}

/**
 * Answer a student's doubt 100% offline using cached FAQ, summary, and lesson chunks.
 */
export function answerDoubtOffline(
  question,
  { lesson = null, summary = null, faqs = [] } = {},
  level = "normal"
) {
  const qText = String(question || "").trim();
  const queryTokens = tokenize(qText);
  const faqItems = Array.isArray(faqs) ? faqs : [];

  // 1. Check cached FAQs first (highest quality curated answers).
  let bestFaq = null;
  let bestFaqScore = 0;
  for (const faq of faqItems) {
    const score =
      overlapScore(queryTokens, qText, faq.question) * 1.6 +
      overlapScore(queryTokens, qText, faq.answer) * 0.7;
    if (score > bestFaqScore) {
      bestFaqScore = score;
      bestFaq = faq;
    }
  }

  if (bestFaq && bestFaqScore >= 2) {
    const explanation =
      level === "simpler"
        ? simplifySentence(bestFaq.answer)
        : bestFaq.answer;
    return {
      source: "offline_local",
      matched_from: "Cached FAQ",
      explanation,
      example: bestFaq.example || "Review the matching section in the lesson summary.",
      check_question: `Can you explain "${bestFaq.question}" in your own words?`,
      level,
    };
  }

  // 2. Search cached lesson sentences + summary main points.
  const candidateSentences = [];
  if (summary?.main_points && Array.isArray(summary.main_points)) {
    for (const pt of summary.main_points) {
      candidateSentences.push({ text: pt, origin: "Lesson Summary" });
    }
  }
  if (summary?.summary) {
    for (const s of splitIntoSentences(summary.summary)) {
      candidateSentences.push({ text: s, origin: "Lesson Summary" });
    }
  }
  if (lesson?.chunks && Array.isArray(lesson.chunks)) {
    for (const chunk of lesson.chunks) {
      for (const s of splitIntoSentences(chunk)) {
        candidateSentences.push({ text: s, origin: "Lesson Notes" });
      }
    }
  } else if (lesson?.content) {
    for (const s of splitIntoSentences(lesson.content)) {
      candidateSentences.push({ text: s, origin: "Lesson Notes" });
    }
  }

  const scored = candidateSentences
    .map((item) => ({
      ...item,
      score: overlapScore(queryTokens, qText, item.text),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    const topCount = level === "simpler" ? 1 : Math.min(2, scored.length);
    const chosen = [];
    for (const item of scored) {
      if (!chosen.some((c) => c.text === item.text)) {
        chosen.push(item);
      }
      if (chosen.length >= topCount) break;
    }

    const combinedExplanation = chosen.map((c) => c.text).join(" ");
    const exampleCandidate = scored.find(
      (item) =>
        /example|such as|like|for instance|e\.g\./i.test(item.text) &&
        !chosen.some((c) => c.text === item.text)
    );
    const keyTerms = Array.isArray(summary?.key_terms) ? summary.key_terms : [];
    const matchedTerm = keyTerms.find((term) =>
      qText.toLowerCase().includes(String(term).toLowerCase())
    );

    return {
      source: "offline_local",
      matched_from: chosen[0].origin,
      explanation:
        level === "simpler"
          ? simplifySentence(combinedExplanation)
          : combinedExplanation,
      example: exampleCandidate
        ? exampleCandidate.text
        : matchedTerm
        ? `Look at the key term "${matchedTerm}" in this lesson summary.`
        : "Read the related bullet in the 5 Main Points section above.",
      check_question:
        queryTokens.length > 0
          ? `What is the main idea about "${queryTokens.slice(0, 2).join(" ")}" in this lesson?`
          : "What is one key idea you just read?",
      level,
    };
  }

  // 3. Honest fallback when offline and no keyword matched.
  const fallbackSummary = summary?.summary
    ? simplifySentence(summary.summary)
    : lesson?.preview
    ? simplifySentence(lesson.preview)
    : "Save this lesson while online so PocketGuru can search its full notes offline.";

  return {
    source: "offline_local",
    matched_from: "Offline Overview",
    explanation: `I'm currently offline and couldn't find an exact match for that question in the saved notes. Here is a quick reminder from this lesson: ${fallbackSummary}`,
    example: faqItems[0]
      ? `Try checking the FAQ: "${faqItems[0].question}"`
      : "Your question is saved in the sync queue and will get a full AI answer when you're back online.",
    check_question: "Which part of the summary feels most confusing?",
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
