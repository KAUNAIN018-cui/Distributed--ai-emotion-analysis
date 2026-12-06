"""Default and generated message sets for demos and benchmarks."""

DEFAULT_MESSAGES = [
    "I am happy",
    "I am sad",
    "I am angry",
    "I feel great",
    "I am depressed",
    "I love this",
    "I hate this",
    "I feel excited",
    "I am worried",
    "This is wonderful",
    "I feel terrible",
    "Today is amazing",
]

_POSITIVE = [
    "I am happy", "I feel great", "I love this", "This is wonderful",
    "Today is amazing", "I feel excited", "What a fantastic day",
    "Best experience ever", "Absolutely brilliant", "So grateful",
]
_NEGATIVE = [
    "I am sad", "I am angry", "I am depressed", "I hate this",
    "I feel terrible", "I am worried", "This is awful",
    "Worst day ever", "I feel hopeless", "Completely devastated",
]
_NEUTRAL = [
    "The meeting is at 3pm", "I went to the store", "The sky is blue",
    "Please send the report", "The package arrived", "It is Tuesday",
]


def generate_benchmark_messages(count: int = 500) -> list[str]:
    """Build a mixed list of messages for scalability demos."""
    if count < 1:
        return []
    messages: list[str] = []
    pools = [_POSITIVE, _NEGATIVE, _NEUTRAL]
    i = 0
    while len(messages) < count:
        pool = pools[i % 3]
        messages.append(pool[i % len(pool)])
        i += 1
    return messages[:count]
