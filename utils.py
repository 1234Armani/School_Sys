DEFAULT_SCALE = [
    {"grade": "A", "min_score": 80, "remark": "Excellent"},
    {"grade": "B", "min_score": 65, "remark": "Very Good"},
    {"grade": "C", "min_score": 50, "remark": "Good"},
    {"grade": "D", "min_score": 40, "remark": "Pass"},
    {"grade": "F", "min_score": 0,  "remark": "Fail"},
]


def get_grade(score, scale=None):
    entries = sorted(scale or DEFAULT_SCALE, key=lambda x: x["min_score"], reverse=True)
    for entry in entries:
        if score >= entry["min_score"]:
            return entry["grade"]
    return "F"


def get_remark(score, scale=None):
    entries = sorted(scale or DEFAULT_SCALE, key=lambda x: x["min_score"], reverse=True)
    for entry in entries:
        if score >= entry["min_score"]:
            return entry["remark"]
    return "Fail"
