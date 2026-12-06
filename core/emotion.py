"""Sentiment analysis using VADER (Valence Aware Dictionary and sEntiment Reasoner)."""

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

_analyzer = SentimentIntensityAnalyzer()


def detect_emotion(text: str) -> dict:
    """Classify text as Positive, Negative, or Neutral with a compound score."""
    scores = _analyzer.polarity_scores(text)
    compound = scores["compound"]

    if compound >= 0.05:
        label = "Positive"
        emoji = "😊"
    elif compound <= -0.05:
        label = "Negative"
        emoji = "😢"
    else:
        label = "Neutral"
        emoji = "😐"

    return {
        "label": label,
        "emoji": emoji,
        "display": f"{emoji} {label}",
        "compound": round(compound, 4),
        "scores": {k: round(v, 4) for k, v in scores.items()},
    }
