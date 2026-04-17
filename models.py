from pydantic import BaseModel
from typing import List

class Student(BaseModel):
    name: str
    student_class: str
    parent_email: str
    parent_phone: str


class Result(BaseModel):
    studentId: str
    score: int
    term: str
    className: str
    
                                      
class Teacher(BaseModel):
    teacher_id: str
    name: str
    subject: str
    classes: list[str]   # e.g ["JHS 1", "JHS 2"]
    password: str


class ScoreEntry(BaseModel):
    student_code: str
    score: int
    

class BulkResult(BaseModel):
    term: str
    className: str
    scores: List[ScoreEntry]
class TeacherLogin(BaseModel):
    teacher_id: str
    password: str