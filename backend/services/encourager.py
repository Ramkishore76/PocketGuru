"""Rule-based and optional LLM encouragement engine with streaks and badges."""

from datetime import date, timedelta
from functools import lru_cache
import json
import re
from typing import Any

import config
import database
from models.schemas import EncouragementLLMOutput
from services.llm import LLMError, ask_json


class LessonNotFoundError(LookupError):
    """Raised when the requested lesson ID does not exist."""


@lru_cache(maxsize=1)
def _load_prompt_template() -> str:
    """Load the encouragement prompt template from backend/prompts/encouragement.txt."""
    return (config.PROMPTS_DIR / "encouragement.txt").read_text(encoding="utf-8-sig")


def _fmt_pct(value: float) -> str:
    """Format a percentage cleanly without unnecessary trailing zeros."""
    rounded = round(float(value), 1)
    if rounded.is_integer():
        return f"{int(rounded)}%"
    return f"{rounded}%"


def calculate_streak(timestamps: list[str]) -> int:
    """Compute consecutive days with at least one quiz attempt ending at the latest day."""
    unique_dates: set[date] = set()
    for ts in timestamps:
        if not ts:
            continue
        try:
            unique_dates.add(date.fromisoformat(str(ts).strip()[:10]))
        except ValueError:
            continue

    if not unique_dates:
        return 0

    sorted_dates = sorted(unique_dates)
    streak = 1
    current = sorted_dates[-1]
    for idx in range(len(sorted_dates) - 2, -1, -1):
        if sorted_dates[idx] == current - timedelta(days=1):
            streak += 1
            current = sorted_dates[idx]
        else:
            break
    return streak


def compute_badges(attempts: list[dict[str, Any]], streak_days: int) -> list[str]:
    """Evaluate earned student badges from attempt history and study streak."""
    badges: list[str] = []
    if len(attempts) >= 1:
        badges.append("First Quiz")
    if streak_days >= 3:
        badges.append("3-Day Streak")

    has_topic_master = False
    had_low_overall: float | None = None
    low_topic_scores: dict[str, float] = {}
    has_comeback = False

    for attempt in attempts:
        overall = float(attempt["score"])
        if had_low_overall is not None and overall > had_low_overall:
            has_comeback = True
        if overall < 50:
            had_low_overall = overall if had_low_overall is None else min(had_low_overall, overall)

        for topic, info in attempt.get("topic_scores", {}).items():
            t_score = float(info["score"])
            if t_score >= 90:
                has_topic_master = True
            if topic in low_topic_scores and t_score > low_topic_scores[topic]:
                has_comeback = True
            if t_score < 50:
                low_topic_scores[topic] = min(
                    low_topic_scores.get(topic, t_score),
                    t_score,
                )

    if has_topic_master:
        badges.append("Topic Master")
    if has_comeback:
        badges.append("Comeback")

    return badges


def build_rule_messages(
    attempts: list[dict[str, Any]],
    streak_days: int,
) -> list[str]:
    """Generate specific rule-based encouragement messages with concrete numbers."""
    if not attempts:
        return [
            "Take your first quiz on this lesson to start tracking your progress and earning badges!"
        ]

    messages: list[str] = []
    if len(attempts) == 1:
        latest = attempts[0]
        overall_pct = _fmt_pct(latest["score"])
        if latest["score"] < 50:
            messages.append(
                f"Great first try! You scored {overall_pct} and found key topics to grow."
            )
        else:
            messages.append(
                f"Great start! You scored {overall_pct} on your first quiz."
            )
        for topic, info in latest.get("topic_scores", {}).items():
            t_pct = _fmt_pct(info["score"])
            if info["score"] >= 75:
                messages.append(f"Strong start in {topic} at {t_pct}!")
            elif info["score"] < 50:
                messages.append(f"{topic} is at {t_pct} — one of your topics to grow next.")
            else:
                messages.append(f"You scored {t_pct} in {topic} — keep building on it!")
    else:
        prev = attempts[-2]
        latest = attempts[-1]
        prev_topics = prev.get("topic_scores", {})
        latest_topics = latest.get("topic_scores", {})

        for topic, info in latest_topics.items():
            cur_val = float(info["score"])
            if topic in prev_topics:
                prev_val = float(prev_topics[topic]["score"])
                if cur_val > prev_val:
                    messages.append(
                        f"You improved {topic} from {_fmt_pct(prev_val)} to {_fmt_pct(cur_val)}!"
                    )
                elif cur_val == prev_val:
                    if cur_val < 50:
                        messages.append(
                            f"{topic} stayed at {_fmt_pct(cur_val)} — still one of your topics to grow."
                        )
                    else:
                        messages.append(f"You stayed steady in {topic} at {_fmt_pct(cur_val)}!")
                else:
                    messages.append(
                        f"{topic} moved from {_fmt_pct(prev_val)} to {_fmt_pct(cur_val)} — a topic to grow next."
                    )
            else:
                messages.append(f"You scored {_fmt_pct(cur_val)} in {topic}!")

        prev_overall = float(prev["score"])
        cur_overall = float(latest["score"])
        if cur_overall > prev_overall:
            messages.append(
                f"Overall score improved from {_fmt_pct(prev_overall)} to {_fmt_pct(cur_overall)}!"
            )
        elif cur_overall < prev_overall:
            messages.append(
                f"Overall score moved from {_fmt_pct(prev_overall)} to {_fmt_pct(cur_overall)} — focus on your topics to grow!"
            )
        else:
            messages.append(f"Overall score held steady at {_fmt_pct(cur_overall)}.")

    if streak_days >= 2:
        messages.append(f"You're on a {streak_days}-day study streak!")

    return messages


def _compose_rule_fallback(rule_messages: list[str], badges: list[str]) -> str:
    """Combine rule-based highlights into a warm offline encouragement message."""
    top_messages = rule_messages[:2]
    combined = " ".join(top_messages)
    if badges and len(top_messages) < 2:
        combined = f"{combined} Badges earned: {', '.join(badges)}."
    return combined.strip()


def _sanitize_no_fail_word(text: str) -> str:
    """Replace any accidental 'failed'/'fail' wording with encouraging phrasing."""
    return re.sub(r"\bfail(?:ed|ing|s)?\b", "topics to grow", text, flags=re.IGNORECASE)


def get_rule_based_encouragement(
    lesson_id: int,
    student_id: int | None = None,
) -> dict[str, Any]:
    """Compute offline rule-based encouragement, streak, and badges for a lesson."""
    lesson = database.get_lesson(lesson_id)
    if lesson is None:
        raise LessonNotFoundError(f"Lesson {lesson_id} not found.")

    attempts = database.list_attempts_for_lesson(lesson_id, student_id=student_id)
    all_timestamps = database.list_all_attempt_timestamps(student_id=student_id)
    streak_days = calculate_streak(all_timestamps)
    badges = compute_badges(attempts, streak_days=streak_days)
    rule_messages = build_rule_messages(attempts, streak_days=streak_days)
    fallback_message = _compose_rule_fallback(rule_messages, badges)

    return {
        "lesson_id": lesson_id,
        "lesson_title": lesson["title"],
        "attempts": attempts,
        "message": fallback_message,
        "rule_messages": rule_messages,
        "streak_days": streak_days,
        "badges": badges,
        "source": "rule_based",
    }


def generate_encouragement(
    lesson_id: int,
    student_id: int | None = None,
) -> dict[str, Any]:
    """Return 2 warm LLM sentences based on score history, falling back to rule-based if offline."""
    base = get_rule_based_encouragement(lesson_id, student_id=student_id)

    history_summary = [
        {
            "attempt": idx,
            "score": attempt["score"],
            "date": attempt["date"],
            "topics": {
                topic: info["score"]
                for topic, info in attempt.get("topic_scores", {}).items()
            },
        }
        for idx, attempt in enumerate(base["attempts"], start=1)
    ]

    template = _load_prompt_template()
    prompt = template.format(
        lesson_title=base["lesson_title"],
        streak_days=base["streak_days"],
        badges=", ".join(base["badges"]) if base["badges"] else "None yet",
        highlights="\n".join(f"- {m}" for m in base["rule_messages"]),
        history=json.dumps(history_summary, indent=2),
    )

    message = base["message"]
    source = "rule_based"
    try:
        llm_data = ask_json(prompt, schema=EncouragementLLMOutput)
        message = _sanitize_no_fail_word(llm_data["message"])
        source = "llm"
    except LLMError:
        pass

    return {
        "lesson_id": lesson_id,
        "message": message,
        "rule_messages": base["rule_messages"],
        "streak_days": base["streak_days"],
        "badges": base["badges"],
        "source": source,
    }
