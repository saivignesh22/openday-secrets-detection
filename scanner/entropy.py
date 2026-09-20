import math

def calculate_shannon_entropy(data: str) -> float:
    """
    Calculates the Shannon entropy of a string.
    """
    if not data:
        return 0.0

    entropy = 0.0
    length = len(data)
    
    # Calculate character frequencies
    char_counts = {}
    for char in data:
        char_counts[char] = char_counts.get(char, 0) + 1

    # Calculate entropy
    for count in char_counts.values():
        probability = count / length
        entropy -= probability * math.log2(probability)

    return entropy

def is_high_entropy(data: str, threshold: float = 4.5, min_length: int = 16, max_length: int = 64) -> bool:
    """
    Checks if a string has high entropy and resembles a token.
    Filters out spaces to avoid flagging normal sentences.
    """
    if len(data) < min_length or len(data) > max_length:
        return False
        
    # Tokens usually don't contain spaces
    if ' ' in data:
        return False

    entropy = calculate_shannon_entropy(data)
    return entropy >= threshold
