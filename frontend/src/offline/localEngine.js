// On-device score analysis and rule-based encouragement (works 100% offline).

const TOPIC_SUGGESTIONS = {
  weak: "Re-read that summary section and practice 5 easy questions.",
  improving: "Practice medium questions and ask a doubt on tricky parts.",
  strong:
    "Try challenge questions or teach-it-back by explaining the topic in your own words.",
};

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
