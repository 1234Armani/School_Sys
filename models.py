from pydantic import BaseModel, Field, field_validator, ConfigDict
from typing import List, Optional


class Student(BaseModel):
    name: str
    student_class: str
    parent_email: str
    parent_phone: str


class Result(BaseModel):
    student_code: str
    assessment: float
    exam: float
    term: str
    className: str
    subject: str


class Assignment(BaseModel):
    # Accepts "class" from the API / MongoDB but stores it as class_name internally
    model_config = ConfigDict(populate_by_name=True)

    class_name: str = Field(alias="class")
    subject: str


class Teacher(BaseModel):
    teacher_id: str
    name: str
    email: str
    password: Optional[str] = None   # optional so it can be omitted after stripping
    assignments: List[Assignment]


class ScoreEntry(BaseModel):
    student_code: str
    subject: str
    assessment: float
    exam: float

    @field_validator("assessment")
    def check_assessment(cls, v):
        if v > 30:
            raise ValueError("Assessment cannot be more than 30")
        if v < 0:
            raise ValueError("Assessment cannot be negative")
        return v

    @field_validator("exam")
    def check_exam(cls, v):
        if v > 100:
            raise ValueError("Exam cannot be more than 100")
        if v < 0:
            raise ValueError("Exam cannot be negative")
        return v


class BulkResult(BaseModel):
    term: str
    className: str
    scores: List[ScoreEntry]


class TeacherLogin(BaseModel):
    teacher_id: str
    password: str


class PasswordChange(BaseModel):
    current_password: str
    new_password: str
