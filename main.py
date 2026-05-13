import csv
import io
import os
import re
import math
import secrets
import smtplib
import tempfile
import datetime
from contextlib import asynccontextmanager
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

from bson import ObjectId
from bson.errors import InvalidId
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
import bcrypt as _bcrypt
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    HRFlowable,
    Image,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from auth import create_access_token, get_current_teacher, verify_admin, verify_token
from database import (
    async_teachers,
    audit_logs,
    classes as classes_col,
    ensure_indexes,
    results,
    settings as settings_col,
    students,
    subjects as subjects_col,
    teachers,
)
from models import BulkResult, PasswordChange, Result, Student, Teacher, TeacherLogin
from utils import DEFAULT_SCALE, get_grade, get_remark


def _hash_password(password: str) -> str:
    return _bcrypt.hashpw(password.encode("utf-8")[:72], _bcrypt.gensalt()).decode("utf-8")


def _verify_password(password: str, hashed: str) -> bool:
    try:
        return _bcrypt.checkpw(password.encode("utf-8")[:72], hashed.encode("utf-8"))
    except Exception:
        return False

load_dotenv()

# ── SMTP config ───────────────────────────────────────────────────────────────
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASS = os.getenv("SMTP_PASS", "").replace(" ", "")
SMTP_FROM = os.getenv("SMTP_FROM") or SMTP_USER
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")

SCHOOL_NAME    = os.getenv("SCHOOL_NAME", "My School")
SCHOOL_ADDRESS = os.getenv("SCHOOL_ADDRESS", "")
SCHOOL_MOTTO   = os.getenv("SCHOOL_MOTTO", "")


def get_grading_scale() -> list:
    doc = settings_col.find_one({"type": "grading_scale"})
    if doc and isinstance(doc.get("scale"), list):
        return doc["scale"]
    return DEFAULT_SCALE


def send_result_emails(entries: list):
    """Best-effort parent email notifications. Silent if SMTP not configured."""
    if not SMTP_HOST or not SMTP_USER:
        return
    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as smtp:
            smtp.starttls()
            smtp.login(SMTP_USER, SMTP_PASS)
            for e in entries:
                if not e.get("parent_email"):
                    continue
                msg = MIMEMultipart("alternative")
                msg["Subject"] = f"Results Published – {e['term']}"
                msg["From"]    = SMTP_FROM
                msg["To"]      = e["parent_email"]
                body = (
                    f"Dear Parent/Guardian,\n\n"
                    f"Results for {e['name']} ({e['term']}) have been published.\n"
                    f"Please log in to the student portal to view the full report card.\n\n"
                    f"{SCHOOL_NAME}"
                )
                msg.attach(MIMEText(body, "plain"))
                smtp.sendmail(SMTP_FROM, e["parent_email"], msg.as_string())
    except Exception:
        pass


def _send_reset_email(to_email: str, name: str, reset_link: str):
    """Send a password-reset link to a teacher. Raises on any SMTP failure."""
    if not SMTP_HOST or not SMTP_USER:
        raise RuntimeError("SMTP is not configured on the server")
    msg = MIMEMultipart("alternative")
    msg["Subject"] = f"Password Reset – {SCHOOL_NAME} Portal"
    msg["From"]    = SMTP_FROM
    msg["To"]      = to_email
    plain = (
        f"Dear {name},\n\n"
        f"A password reset was requested for your {SCHOOL_NAME} account.\n\n"
        f"Click the link below to set a new password (valid for 1 hour):\n"
        f"{reset_link}\n\n"
        f"If you did not request this, please ignore this email.\n\n"
        f"{SCHOOL_NAME}"
    )
    html = f"""
    <html><body style="font-family:sans-serif;color:#1a1a2e;max-width:520px;margin:0 auto;">
      <div style="background:#0d1b2a;padding:28px 32px;border-bottom:3px solid #c9a84c;border-radius:12px 12px 0 0;">
        <h2 style="color:#c9a84c;margin:0;font-size:20px;">{SCHOOL_NAME}</h2>
        <p style="color:rgba(255,255,255,0.6);margin:4px 0 0;font-size:13px;">Academic Management System</p>
      </div>
      <div style="padding:32px;background:#ffffff;border:1px solid #ede7d8;border-top:none;border-radius:0 0 12px 12px;">
        <p>Dear <strong>{name}</strong>,</p>
        <p>A password reset was requested for your account. Click the button below to set a new password. This link expires in <strong>1 hour</strong>.</p>
        <div style="text-align:center;margin:32px 0;">
          <a href="{reset_link}"
             style="background:#0d1b2a;color:#c9a84c;text-decoration:none;padding:14px 32px;
                    border-radius:8px;font-weight:600;font-size:15px;display:inline-block;
                    border:2px solid #c9a84c;">
            Reset Password
          </a>
        </div>
        <p style="color:#6b7280;font-size:13px;">If you did not request this, you can safely ignore this email.</p>
      </div>
    </body></html>
    """
    msg.attach(MIMEText(plain, "plain"))
    msg.attach(MIMEText(html, "html"))
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as smtp:
        smtp.starttls()
        smtp.login(SMTP_USER, SMTP_PASS)
        smtp.sendmail(SMTP_FROM, to_email, msg.as_string())


# ── Helpers ───────────────────────────────────────────────────────────────────

def round_half_up(n):
    return int(math.floor(n + 0.5))


def calculate_scores(assessment, exam):
    assessment = assessment or 0
    exam = exam or 0
    exam_70 = (exam / 100) * 70
    total = assessment + exam_70
    return {
        "assessment": assessment,
        "exam_70": round(float(exam_70), 1),
        "total": round_half_up(total),
    }


def _get_class(assignment) -> str:
    """Safely read class name from an Assignment object or raw dict."""
    if hasattr(assignment, "class_name"):
        return assignment.class_name
    return assignment.get("class_name") or assignment.get("class_") or assignment.get("class", "")


# ── PDF palette ───────────────────────────────────────────────────────────────
PRIMARY   = colors.HexColor("#1A3557")
SECONDARY = colors.HexColor("#2E86C1")
ACCENT    = colors.HexColor("#F0F4F8")
PASS_CLR  = colors.HexColor("#1E8449")
FAIL_CLR  = colors.HexColor("#C0392B")
WARN_CLR  = colors.HexColor("#B7950B")


def _grade_color(grade: str):
    g = (grade or "").upper()
    if g == "A":
        return PASS_CLR
    if g == "B":
        return colors.HexColor("#1A5276")
    if g == "C":
        return WARN_CLR
    return FAIL_CLR


def _performance_label(avg: float) -> str:
    if avg >= 80: return "Excellent"
    if avg >= 65: return "Very Good"
    if avg >= 50: return "Good"
    if avg >= 40: return "Pass"
    return "Fail"


def _ordinal(n: int) -> str:
    if 11 <= n % 100 <= 13:
        return f"{n}th"
    return {1: f"{n}st", 2: f"{n}nd", 3: f"{n}rd"}.get(n % 10, f"{n}th")


def _get_class_rank(student_id: str, class_name: str, term: str) -> tuple:
    """Return (rank, total_students) using standard competition ranking (ties share rank)."""
    class_students = list(students.find({"student_class": class_name}, {"_id": 1}))
    averages = []
    for s in class_students:
        sid = str(s["_id"])
        student_results = list(results.find({"student_code": sid, "term": term}))
        if student_results:
            scores = [calculate_scores(r.get("assessment", 0), r.get("exam", 0))["total"]
                      for r in student_results]
            avg = round_half_up(sum(scores) / len(scores))
        else:
            avg = 0
        averages.append((sid, avg))
    student_avg = next((avg for sid, avg in averages if sid == student_id), 0)
    rank = sum(1 for _, avg in averages if avg > student_avg) + 1
    return rank, len(averages)


# ── CORS ──────────────────────────────────────────────────────────────────────
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")

limiter = Limiter(key_func=get_remote_address)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
    except Exception as exc:
        print(f"WARNING: could not create MongoDB indexes at startup: {exc}")
    yield


app = FastAPI(lifespan=lifespan)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/")
def home():
    return {"message": "API is running"}


# ── Add Student ───────────────────────────────────────────────────────────────
@app.post("/students/add")
def add_student(student: Student, user=Depends(verify_admin)):
    student_dict = student.model_dump()
    result = students.insert_one(student_dict)
    return {"id": str(result.inserted_id)}


# ── Delete Student ───────────────────────────────────────────────────────────
@app.delete("/students/{student_id}")
def delete_student(student_id: str, user=Depends(verify_admin)):
    try:
        oid = ObjectId(student_id)
    except InvalidId:
        raise HTTPException(status_code=400, detail="Invalid student ID")
    result = students.delete_one({"_id": oid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Student not found")
    # Also remove all results for this student
    results.delete_many({"student_code": student_id})
    return {"message": "Student deleted"}


# ── Add Single Result ─────────────────────────────────────────────────────────
@app.post("/results/add")
def add_result(data: Result, user=Depends(verify_token)):
    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    allowed = any(
        a.class_name == data.className and a.subject == data.subject
        for a in teacher.assignments
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="You are not allowed to add results for this subject/class")

    try:
        oid = ObjectId(data.student_code)
    except InvalidId:
        raise HTTPException(status_code=400, detail="Invalid student ID")

    student = students.find_one({"_id": oid})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    scores = calculate_scores(data.assessment, data.exam)

    existing = results.find_one({
        "student_code": data.student_code,
        "subject": data.subject,
        "term": data.term,
    })

    if existing:
        results.update_one(
            {"_id": existing["_id"]},
            {"$set": {
                "assessment": data.assessment,
                "exam": data.exam,
                "score": scores["total"],
                "className": data.className,
            }},
        )
        return {"message": "Updated existing result"}

    results.insert_one({
        "student_code": data.student_code,
        "subject": data.subject,
        "assessment": data.assessment,
        "exam": data.exam,
        "score": scores["total"],
        "term": data.term,
        "className": data.className,
    })
    return {"message": "Result added successfully"}


# ── Get Report ────────────────────────────────────────────────────────────────
def _normalise_term(term: str) -> str:
    t = term.strip().lower()
    if t in ["1", "term 1"]:   return "Term 1"
    if t in ["2", "term 2"]:   return "Term 2"
    if t in ["3", "term 3"]:   return "Term 3"
    return term


@app.get("/results/report/{student_id}/{term}")
def get_report(student_id: str, term: str):
    term  = _normalise_term(term)
    scale = get_grading_scale()

    try:
        oid = ObjectId(student_id)
    except InvalidId:
        raise HTTPException(status_code=400, detail="Invalid student ID")

    student = students.find_one({"_id": oid})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # Pull the configured subject list from MongoDB (set via admin panel),
    # then merge with any recorded subjects for this student so nothing is missed.
    configured = [s["name"] for s in subjects_col.find({}, {"name": 1, "_id": 0})]
    recorded_subjects = results.distinct("subject", {"student_code": student_id, "term": term})
    all_subjects = list(dict.fromkeys(configured + recorded_subjects))  # deduped, order preserved
    if not all_subjects:
        all_subjects = ["Mathematics", "English", "Science", "ICT"]  # ultimate fallback

    # Preload all classmate IDs once for per-subject ranking
    class_student_ids = [
        str(s["_id"]) for s in students.find({"student_class": student["student_class"]}, {"_id": 1})
    ]

    total = 0
    count = 0
    report = []

    for subject in all_subjects:
        found = results.find_one({
            "student_code": student_id,
            "term": term,
            "subject": subject,
        })

        if found:
            scores = calculate_scores(found.get("assessment", 0), found.get("exam", 0))
            grade  = get_grade(scores["total"], scale)
            remark = get_remark(scores["total"], scale)
            total += scores["total"]
            count += 1

            # Per-subject rank: one bulk query for all classmates in this subject
            subj_results = results.find(
                {"student_code": {"$in": class_student_ids}, "term": term, "subject": subject},
                {"student_code": 1, "assessment": 1, "exam": 1},
            )
            subj_scores = {
                r["student_code"]: calculate_scores(r.get("assessment", 0), r.get("exam", 0))["total"]
                for r in subj_results
            }
            subj_rank  = sum(1 for s in subj_scores.values() if s > scores["total"]) + 1
            subj_total = len(subj_scores)
        else:
            scores     = {"assessment": 0, "exam_70": 0, "total": 0}
            grade      = "-"
            remark     = "Not graded"
            subj_rank  = None
            subj_total = 0

        report.append({
            "subject":        subject,
            "assessment":     scores["assessment"],
            "exam":           found.get("exam", 0) if found else 0,
            "score":          scores["total"],
            "grade":          grade,
            "remark":         remark,
            "rank":           subj_rank,
            "total_students": subj_total,
        })

    average = round_half_up(total / count) if count else 0
    rank, total_students = _get_class_rank(student_id, student["student_class"], term)

    return {
        "name":           student["name"],
        "class":          student["student_class"],
        "term":           term,
        "results":        report,
        "total":          total,
        "average":        average,
        "rank":           rank,
        "total_students": total_students,
    }


# ── Generate PDF ──────────────────────────────────────────────────────────────
@app.get("/results/report/{student_id}/{term}/pdf")
def generate_pdf(student_id: str, term: str):
    report = get_report(student_id, term)
    scale  = get_grading_scale()
    scale_sorted = sorted(scale, key=lambda x: x["min_score"], reverse=True)

    file_name = os.path.join(
        tempfile.gettempdir(),
        f"{student_id}_report_{term.replace(' ', '_')}.pdf",
    )
    doc = SimpleDocTemplate(
        file_name,
        pagesize=letter,
        leftMargin=0.65 * inch, rightMargin=0.65 * inch,
        topMargin=0.5 * inch,   bottomMargin=0.5 * inch,
    )

    def style(name, **kw):
        return ParagraphStyle(name, **kw)

    white_center = style("WC", fontSize=16, fontName="Helvetica-Bold", textColor=colors.white, alignment=TA_CENTER, spaceAfter=2)
    white_sub    = style("WS", fontSize=8,  fontName="Helvetica",      textColor=colors.HexColor("#D6EAF8"), alignment=TA_CENTER)
    white_right  = style("WR", fontSize=9,  fontName="Helvetica-Bold", textColor=colors.HexColor("#AED6F1"), alignment=TA_RIGHT)
    lbl          = style("LBL", fontSize=9, fontName="Helvetica-Bold", textColor=PRIMARY)
    val          = style("VAL", fontSize=9, fontName="Helvetica",      textColor=colors.black)
    col_hdr      = style("CH",  fontSize=9, fontName="Helvetica-Bold", textColor=colors.white, alignment=TA_CENTER)
    cell         = style("CL",  fontSize=9, fontName="Helvetica",      textColor=colors.black, alignment=TA_CENTER)
    subj_cell    = style("SC",  fontSize=9, fontName="Helvetica",      textColor=colors.black, alignment=TA_LEFT)
    sec_title    = style("ST",  fontSize=11, fontName="Helvetica-Bold", textColor=PRIMARY, spaceBefore=14, spaceAfter=6)
    kv_center    = style("KVC", fontSize=8, fontName="Helvetica",      alignment=TA_CENTER)
    footer_s     = style("FT",  fontSize=8, fontName="Helvetica",      textColor=colors.grey, alignment=TA_CENTER)

    elements = []

    # 1. Header banner
    LOGO_PATH = os.path.join(os.path.dirname(__file__), "school_logo.png")
    logo_cell = [Image(LOGO_PATH, width=0.85*inch, height=0.85*inch)] if os.path.exists(LOGO_PATH) else [Paragraph("", white_center)]

    header = Table(
        [[
            logo_cell,
            [
                Paragraph(SCHOOL_NAME, white_center),
                Paragraph("", white_center),
                Paragraph(SCHOOL_MOTTO, white_sub),
                Paragraph(SCHOOL_ADDRESS, white_sub),
            ],
            [Paragraph("REPORT CARD", white_right)],
        ]],
        colWidths=[1.0*inch, 4.6*inch, 1.9*inch],
    )
    header.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), PRIMARY),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
        ("LEFTPADDING",   (0,0), (-1,-1), 12),
        ("RIGHTPADDING",  (0,0), (-1,-1), 12),
        ("TOPPADDING",    (0,0), (-1,-1), 14),
        ("BOTTOMPADDING", (0,0), (-1,-1), 14),
    ]))
    elements += [header, Spacer(1, 14)]

    # 2. Student info
    def info_row(label, value):
        return [Paragraph(label, lbl), Paragraph(str(value), val)]

    rank_str = _ordinal(report['rank'])
    info = Table(
        [
            info_row("Student Name",   report["name"]),
            info_row("Student ID",     student_id),
            info_row("Class / Grade",  report["class"]),
            info_row("Academic Term",  report["term"]),
            info_row("Class Position", rank_str),
        ],
        colWidths=[1.8*inch, 5.7*inch],
    )
    info.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0,0), (-1,-1), [colors.white, ACCENT]),
        ("BOX",            (0,0), (-1,-1), 0.5, colors.HexColor("#BDC3C7")),
        ("INNERGRID",      (0,0), (-1,-1), 0.25, colors.HexColor("#D5D8DC")),
        ("LEFTPADDING",    (0,0), (-1,-1), 10),
        ("TOPPADDING",     (0,0), (-1,-1), 6),
        ("BOTTOMPADDING",  (0,0), (-1,-1), 6),
    ]))
    elements += [info, Spacer(1, 16)]

    # 3. Results table
    elements.append(Paragraph("Academic Results", sec_title))
    elements.append(HRFlowable(width="100%", thickness=1.5, color=SECONDARY, spaceAfter=6))

    rows = [[
        Paragraph("#",            col_hdr),
        Paragraph("Subject",      col_hdr),
        Paragraph("CA (30%)",     col_hdr),
        Paragraph("Exam (70%)",   col_hdr),
        Paragraph("Total (100%)", col_hdr),
        Paragraph("Grade",        col_hdr),
        Paragraph("Position",     col_hdr),
        Paragraph("Remark",       col_hdr),
    ]]

    for i, r in enumerate(report["results"], start=1):
        grade  = str(r.get("grade", "-"))
        gc     = _grade_color(grade)
        scores = calculate_scores(r.get("assessment", 0), r.get("exam", 0))
        rk     = r.get("rank")
        pos    = _ordinal(rk) if rk is not None else "-"
        rows.append([
            Paragraph(str(i),                                                    cell),
            Paragraph(r["subject"],                                              subj_cell),
            Paragraph(str(scores["assessment"]),                                 cell),
            Paragraph(str(scores["exam_70"]),                                    cell),
            Paragraph(str(scores["total"]),                                      cell),
            Paragraph(f'<font color="{gc.hexval()}"><b>{grade}</b></font>',      cell),
            Paragraph(pos,                                                        cell),
            Paragraph(str(r.get("remark", "")),                                  cell),
        ])

    res_table = Table(rows, colWidths=[0.3*inch, 1.7*inch, 0.8*inch, 0.85*inch, 0.85*inch, 0.65*inch, 0.9*inch, 1.15*inch])
    res_table.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  SECONDARY),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [colors.white, ACCENT]),
        ("BOX",           (0,0), (-1,-1), 0.5,  colors.HexColor("#BDC3C7")),
        ("INNERGRID",     (0,0), (-1,-1), 0.25, colors.HexColor("#D5D8DC")),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 8),
        ("RIGHTPADDING",  (0,0), (-1,-1), 8),
    ]))
    elements += [res_table, Spacer(1, 16)]

    # 4. Summary panel
    avg  = float(report["average"])
    perf = _performance_label(avg)
    avg_color = _grade_color("A" if avg >= 80 else ("B" if avg >= 65 else ("C" if avg >= 50 else ("D" if avg >= 40 else "F"))))

    def kpi(label, value, vc=PRIMARY):
        return [
            Paragraph(f'<font color="#7F8C8D">{label}</font>', style("KL", fontSize=8, fontName="Helvetica", alignment=TA_CENTER)),
            Paragraph(f'<font color="{vc.hexval()}"><b>{value}</b></font>', style("KV", fontSize=16, fontName="Helvetica-Bold", alignment=TA_CENTER)),
        ]

    pos_str = _ordinal(report['rank'])
    summary = Table(
        [[kpi("Total Score", report["total"]), kpi("Average (%)", f"{avg:.1f}", avg_color), kpi("Performance", perf, avg_color), kpi("Position", pos_str)]],
        colWidths=[1.875*inch]*4,
    )
    summary.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), ACCENT),
        ("BOX",           (0,0), (-1,-1), 0.5, colors.HexColor("#BDC3C7")),
        ("LINEAFTER",     (0,0), (2,0),   0.5, colors.HexColor("#BDC3C7")),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
        ("ALIGN",         (0,0), (-1,-1), "CENTER"),
        ("TOPPADDING",    (0,0), (-1,-1), 10),
        ("BOTTOMPADDING", (0,0), (-1,-1), 10),
    ]))
    elements += [summary, Spacer(1, 20)]

    # 5. Remarks & signatures
    elements.append(Paragraph("Remarks & Signatures", sec_title))
    elements.append(HRFlowable(width="100%", thickness=1.5, color=SECONDARY, spaceAfter=8))

    def generate_teacher_remark(avg):
        if avg >= 80: return "Excellent performance. Keep it up!"
        if avg >= 65: return "Very good work. Aim higher!"
        if avg >= 50: return "Good effort. Can improve."
        if avg >= 40: return "Fair performance. Needs improvement."
        return "Poor performance. Immediate attention required."

    remarks = Table(
        [
            [Paragraph("<b>Class Teacher's Remarks:</b>", lbl), Paragraph(generate_teacher_remark(avg), val)],
            [Paragraph("<b>Principal's Remarks:</b>", lbl),     Paragraph("Approved. Best wishes for next term.", val)],
        ],
        colWidths=[1.8*inch, 5.7*inch],
    )
    remarks.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0,0), (-1,-1), [colors.white, ACCENT]),
        ("BOX",            (0,0), (-1,-1), 0.5,  colors.HexColor("#BDC3C7")),
        ("INNERGRID",      (0,0), (-1,-1), 0.25, colors.HexColor("#D5D8DC")),
        ("TOPPADDING",     (0,0), (-1,-1), 8),
        ("BOTTOMPADDING",  (0,0), (-1,-1), 8),
        ("LEFTPADDING",    (0,0), (-1,-1), 10),
        ("VALIGN",         (0,0), (-1,-1), "TOP"),
    ]))
    elements += [remarks, Spacer(1, 24)]

    sigs = Table(
        [[
            Paragraph("____________________\n<font size='8'>Class Teacher</font>",    val),
            Paragraph("____________________\n<font size='8'>Principal / Head</font>", val),
            Paragraph("____________________\n<font size='8'>Parent / Guardian</font>",val),
        ]],
        colWidths=[2.5*inch, 2.5*inch, 2.5*inch],
    )
    sigs.setStyle(TableStyle([("ALIGN", (0,0), (-1,-1), "CENTER")]))
    elements += [sigs, Spacer(1, 20)]

    # 6. Grading key + footer
    elements.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#BDC3C7")))
    elements.append(Spacer(1, 6))

    key_cells = [Paragraph("<b>Key:</b>", kv_center)]
    for idx, entry in enumerate(scale_sorted):
        max_s = 100 if idx == 0 else scale_sorted[idx - 1]["min_score"] - 1
        key_cells.append(Paragraph(
            f"{entry['grade']}<br/>"
            f"<font size='7'>({entry['min_score']}-{max_s})</font><br/>"
            f"<font size='7'>{entry['remark']}</font>",
            kv_center,
        ))
    col_w = [0.6 * inch] + [7.5 * inch / len(scale_sorted)] * len(scale_sorted)
    grade_key = Table([key_cells], colWidths=col_w)
    grade_key.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), ACCENT),
        ("BOX",           (0,0), (-1,-1), 0.3, colors.HexColor("#BDC3C7")),
        ("TOPPADDING",    (0,0), (-1,-1), 4),
        ("BOTTOMPADDING", (0,0), (-1,-1), 4),
    ]))
    elements.append(grade_key)
    elements.append(Spacer(1, 8))
    elements.append(Paragraph(
        f"Generated on {datetime.date.today().strftime('%d %B %Y')}  ·  Official document of {SCHOOL_NAME}",
        footer_s,
    ))

    doc.build(elements)
    return FileResponse(file_name, media_type="application/pdf", filename=file_name)


# ── All students ──────────────────────────────────────────────────────────────
@app.get("/students")
def get_students(
    user=Depends(verify_admin),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    skip = (page - 1) * limit
    total = students.count_documents({})
    data = list(students.find().skip(skip).limit(limit))
    for s in data:
        s["_id"] = str(s["_id"])
    return {"data": data, "total": total, "page": page, "pages": math.ceil(total / limit) or 1}


# ── List all teachers ────────────────────────────────────────────────────────
@app.get("/teachers")
def get_teachers(
    user=Depends(verify_admin),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    skip = (page - 1) * limit
    total = teachers.count_documents({})
    data = list(teachers.find().skip(skip).limit(limit))
    for t in data:
        t["_id"] = str(t["_id"])
        t.pop("password", None)
    return {"data": data, "total": total, "page": page, "pages": math.ceil(total / limit) or 1}


# ── Delete teacher ────────────────────────────────────────────────────────────
@app.delete("/teachers/{teacher_id}")
def delete_teacher(teacher_id: str, user=Depends(verify_admin)):
    result = teachers.delete_one({"teacher_id": teacher_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return {"message": "Teacher deleted"}


# ── Subjects ─────────────────────────────────────────────────────────────────
@app.get("/subjects")
def get_subjects():
    all_subjects = list(subjects_col.find({}, {"_id": 0}))
    return all_subjects


@app.post("/subjects/add")
def add_subject(data: dict, user=Depends(verify_admin)):
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Subject name is required")
    if subjects_col.find_one({"name": name}):
        raise HTTPException(status_code=409, detail="Subject already exists")
    subjects_col.insert_one({"name": name})
    return {"message": "Subject added", "name": name}


@app.delete("/subjects/{name}")
def delete_subject(name: str, user=Depends(verify_admin)):
    result = subjects_col.delete_one({"name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Subject not found")
    return {"message": "Subject deleted"}


# ── Update teacher assignments ────────────────────────────────────────────────
@app.patch("/teachers/{teacher_id}/assignments")
def update_teacher_assignments(teacher_id: str, data: dict, user=Depends(verify_admin)):
    new_assignments = data.get("assignments", [])
    result = teachers.update_one(
        {"teacher_id": teacher_id},
        {"$set": {"assignments": new_assignments}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return {"message": "Assignments updated"}


# ── Add teacher ───────────────────────────────────────────────────────────────
@app.post("/teachers/add")
def add_teacher(teacher: Teacher, user=Depends(verify_admin)):
    existing = teachers.find_one({"teacher_id": teacher.teacher_id})
    if existing:
        raise HTTPException(status_code=409, detail="Teacher already exists")
    teacher_dict = teacher.model_dump(by_alias=True)
    teacher_dict["password"] = _hash_password(teacher_dict["password"])
    teachers.insert_one(teacher_dict)
    return {"message": "Teacher added"}


# ── Teacher login ─────────────────────────────────────────────────────────────
@app.post("/teachers/login")
@limiter.limit("5 per 10 minutes")
async def login(request: Request, data: TeacherLogin):
    teacher = await async_teachers.find_one({"teacher_id": data.teacher_id})
    success = bool(teacher and _verify_password(data.password, teacher["password"]))
    await audit_logs.insert_one({
        "teacher_id": data.teacher_id,
        "ip_address": request.client.host,
        "timestamp": datetime.datetime.now(datetime.timezone.utc),
        "success": success,
    })
    if not success:
        # Same message for both cases — avoids leaking whether an ID exists
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token({"teacher_id": teacher["teacher_id"]})
    return {"access_token": token, "token_type": "bearer"}


# ── Forgot password ───────────────────────────────────────────────────────────
@app.post("/teachers/forgot-password")
def forgot_password(data: dict):
    email = (data.get("email") or "").strip()
    if not email:
        raise HTTPException(status_code=400, detail="Email is required")

    teacher = teachers.find_one({"email": re.compile(f"^{re.escape(email)}$", re.IGNORECASE)})
    if not teacher:
        raise HTTPException(status_code=404, detail="No teacher account found with that email address")

    token = secrets.token_urlsafe(32)
    expiry = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=1)
    teachers.update_one(
        {"_id": teacher["_id"]},
        {"$set": {"reset_token": token, "reset_token_expiry": expiry}},
    )
    reset_link = f"{FRONTEND_URL}?reset_token={token}"
    try:
        _send_reset_email(teacher["email"], teacher["name"], reset_link)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Email could not be sent: {exc}")

    return {"message": "Reset link sent — check your email"}


# ── Reset password with token ─────────────────────────────────────────────────
@app.post("/teachers/reset-password")
def reset_password_with_token(data: dict):
    token = (data.get("token") or "").strip()
    new_password = (data.get("new_password") or "").strip()

    if not token or not new_password:
        raise HTTPException(status_code=400, detail="Token and new password are required")
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    teacher = teachers.find_one({"reset_token": token})
    if not teacher:
        raise HTTPException(status_code=400, detail="Invalid or expired reset token")

    expiry = teacher.get("reset_token_expiry")
    if expiry and datetime.datetime.now(datetime.timezone.utc) > expiry.replace(tzinfo=datetime.timezone.utc):
        teachers.update_one({"_id": teacher["_id"]}, {"$unset": {"reset_token": "", "reset_token_expiry": ""}})
        raise HTTPException(status_code=400, detail="Reset token has expired")

    teachers.update_one(
        {"_id": teacher["_id"]},
        {
            "$set":   {"password": _hash_password(new_password)},
            "$unset": {"reset_token": "", "reset_token_expiry": ""},
        },
    )
    return {"message": "Password reset successfully"}


# ── Students for logged-in teacher ───────────────────────────────────────────
@app.get("/teachers/students")
def get_students_for_logged_in_teacher(user=Depends(verify_token)):
    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    classes = list(set([_get_class(a) for a in teacher.assignments]))
    student_list = list(students.find({"student_class": {"$in": classes}}))
    for s in student_list:
        s["_id"] = str(s["_id"])

    return {
        "assignments": [a.model_dump(by_alias=True) for a in teacher.assignments],
        "students": student_list,
    }


# ── Score entry template ──────────────────────────────────────────────────────
@app.get("/teachers/students/template")
def get_students_result_template(term: str, user=Depends(verify_token)):
    term = _normalise_term(term)

    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    response = []

    for assign in teacher.assignments:
        class_name = assign.class_name
        subject    = assign.subject

        student_list = list(students.find({"student_class": class_name}))
        template = []

        for s in student_list:
            existing = results.find_one({
                "student_code": str(s["_id"]),
                "subject": subject,
                "term": term,
            })
            template.append({
                "student_code": str(s["_id"]),
                "name":         s["name"],
                "assessment":   existing.get("assessment", "") if existing else "",
                "exam":         existing.get("exam", "")       if existing else "",
                "score":        existing.get("score", "")      if existing else "",
            })

        response.append({
            "class":    class_name,
            "subject":  subject,
            "students": template,
        })

    return {"term": term, "data": response}


# ── Bulk add results ──────────────────────────────────────────────────────────
@app.post("/results/bulk-add")
def bulk_add_results(data: BulkResult, user=Depends(verify_token)):
    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    results_added = []
    submitted_at  = datetime.datetime.now(datetime.timezone.utc).isoformat()

    for entry in data.scores:
        allowed = any(
            _get_class(a) == data.className and a.subject == entry.subject
            for a in teacher.assignments
        )
        if not allowed:
            continue

        try:
            oid = ObjectId(entry.student_code)
        except InvalidId:
            continue

        student = students.find_one({"_id": oid})
        if not student:
            continue

        scores = calculate_scores(entry.assessment, entry.exam)

        existing = results.find_one({
            "student_code": entry.student_code,
            "subject":      entry.subject,
            "term":         data.term,
        })

        if existing:
            results.update_one(
                {"_id": existing["_id"]},
                {"$set": {
                    "assessment":   entry.assessment,
                    "exam":         entry.exam,
                    "score":        scores["total"],
                    "submitted_by": teacher.teacher_id,
                    "submitted_at": submitted_at,
                }},
            )
        else:
            results.insert_one({
                "student_code": entry.student_code,
                "subject":      entry.subject,
                "assessment":   entry.assessment,
                "exam":         entry.exam,
                "score":        scores["total"],
                "term":         data.term,
                "className":    data.className,
                "submitted_by": teacher.teacher_id,
                "submitted_at": submitted_at,
            })

        results_added.append(entry.student_code)

    return {"message": "Bulk results processed", "total": len(results_added)}


# ── Admin: notify parents ─────────────────────────────────────────────────────
@app.post("/results/notify-parents")
def notify_parents(data: dict, background_tasks: BackgroundTasks, _user=Depends(verify_admin)):
    term = _normalise_term(data.get("term") or "")
    if not term:
        raise HTTPException(status_code=400, detail="term is required")

    query = {"term": term}
    if data.get("class_name"):
        query["className"] = data["class_name"]

    result_docs = list(results.find(query, {"student_code": 1}))
    student_ids = list({r["student_code"] for r in result_docs})

    email_entries = []
    for sid in student_ids:
        try:
            oid = ObjectId(sid)
        except InvalidId:
            continue
        student = students.find_one({"_id": oid})
        if student and student.get("parent_email"):
            email_entries.append({
                "parent_email": student["parent_email"],
                "name":         student["name"],
                "term":         term,
            })

    if not email_entries:
        return {"message": "No parent emails found for this term", "sent": 0}

    background_tasks.add_task(send_result_emails, email_entries)
    return {"message": f"Sending notifications to {len(email_entries)} parent(s)", "sent": len(email_entries)}


# ── All results ───────────────────────────────────────────────────────────────
@app.get("/results/all")
def get_all_results(user=Depends(verify_admin)):
    data = list(results.find())
    for r in data:
        r["_id"] = str(r["_id"])
    return data


# ── Teacher assignments ───────────────────────────────────────────────────────
@app.get("/teachers/assignments")
def get_assignments(user=Depends(verify_token)):
    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return {"assignments": [a.model_dump(by_alias=True) for a in teacher.assignments]}


# ── Reset database (dev/admin only — remove in production) ───────────────────
@app.delete("/reset-database")
def reset_database(user=Depends(verify_admin)):
    if os.getenv("ENV", "development") == "production":
        raise HTTPException(status_code=403, detail="Not allowed in production")
    students.delete_many({})
    results.delete_many({})
    teachers.delete_many({})
    return {"message": "Database cleared successfully"}


# ── Teacher profile ───────────────────────────────────────────────────────────
@app.get("/teachers/me")
def get_my_profile(user=Depends(verify_token)):
    teacher = get_current_teacher(user)
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return {"teacher_id": teacher.teacher_id, "name": teacher.name, "email": teacher.email}


# ── Change own password ───────────────────────────────────────────────────────
@app.post("/teachers/change-password")
def change_password(data: PasswordChange, user=Depends(verify_token)):
    teacher_id = user["teacher_id"]
    teacher = teachers.find_one({"teacher_id": teacher_id})
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")
    if not _verify_password(data.current_password, teacher["password"]):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters")
    teachers.update_one(
        {"teacher_id": teacher_id},
        {"$set": {"password": _hash_password(data.new_password)}},
    )
    return {"message": "Password changed successfully"}


# ── Admin reset any teacher password ─────────────────────────────────────────
@app.post("/teachers/{teacher_id}/reset-password")
def reset_teacher_password(teacher_id: str, data: dict, user=Depends(verify_admin)):
    new_password = (data.get("new_password") or "").strip()
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    result = teachers.update_one(
        {"teacher_id": teacher_id},
        {"$set": {"password": _hash_password(new_password)}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Teacher not found")
    return {"message": "Password reset successfully"}


# ── Classes CRUD ──────────────────────────────────────────────────────────────
@app.get("/classes")
def get_classes():
    return list(classes_col.find({}, {"_id": 0}))


@app.post("/classes/add")
def add_class(data: dict, user=Depends(verify_admin)):
    name = (data.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Class name is required")
    if classes_col.find_one({"name": name}):
        raise HTTPException(status_code=409, detail="Class already exists")
    classes_col.insert_one({"name": name})
    return {"message": "Class added", "name": name}


@app.delete("/classes/{name}")
def delete_class(name: str, user=Depends(verify_admin)):
    result = classes_col.delete_one({"name": name})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Class not found")
    return {"message": "Class deleted"}


# ── Grading scale ─────────────────────────────────────────────────────────────
@app.get("/grading-scale")
def get_grading_scale_endpoint():
    return {"scale": get_grading_scale()}


@app.put("/grading-scale")
def update_grading_scale(data: dict, user=Depends(verify_admin)):
    scale = data.get("scale", [])
    if not isinstance(scale, list) or len(scale) == 0:
        raise HTTPException(status_code=400, detail="scale must be a non-empty list")
    settings_col.update_one(
        {"type": "grading_scale"},
        {"$set": {"type": "grading_scale", "scale": scale}},
        upsert=True,
    )
    return {"message": "Grading scale updated"}


# ── School logo ───────────────────────────────────────────────────────────────
LOGO_PATH = os.path.join(os.path.dirname(__file__), "school_logo.png")


@app.post("/settings/logo")
async def upload_logo(file: UploadFile = File(...), user=Depends(verify_admin)):
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    content = await file.read()
    with open(LOGO_PATH, "wb") as f:
        f.write(content)
    return {"message": "Logo uploaded"}


@app.get("/settings/logo")
def get_logo():
    if not os.path.exists(LOGO_PATH):
        raise HTTPException(status_code=404, detail="No logo uploaded")
    return FileResponse(LOGO_PATH, media_type="image/png")


# ── Analytics overview ────────────────────────────────────────────────────────
@app.get("/analytics/overview")
def get_analytics(term: str, user=Depends(verify_admin)):
    term = _normalise_term(term)
    all_results = list(results.find({"term": term}))

    classes_data: dict = {}
    for r in all_results:
        cls  = r.get("className", "Unknown")
        subj = r.get("subject",   "Unknown")
        score = r.get("score", 0)

        classes_data.setdefault(cls, {})
        classes_data[cls].setdefault(subj, {"scores": [], "grade_dist": {"A": 0, "B": 0, "C": 0, "D": 0, "F": 0}})
        classes_data[cls][subj]["scores"].append(score)
        grade = get_grade(score)
        classes_data[cls][subj]["grade_dist"][grade] = classes_data[cls][subj]["grade_dist"].get(grade, 0) + 1

    output = []
    for cls, subjects_map in sorted(classes_data.items()):
        subject_stats = []
        for subj, sd in sorted(subjects_map.items()):
            sc = sd["scores"]
            avg       = round_half_up(sum(sc) / len(sc)) if sc else 0
            pass_rate = round(sum(1 for s in sc if s >= 40) / len(sc) * 100) if sc else 0
            subject_stats.append({
                "subject":    subj,
                "avg":        avg,
                "pass_rate":  pass_rate,
                "count":      len(sc),
                "grade_dist": sd["grade_dist"],
            })
        output.append({"class": cls, "subjects": subject_stats})

    overall_avg = round_half_up(sum(r.get("score", 0) for r in all_results) / len(all_results)) if all_results else 0
    return {"term": term, "classes": output, "total_results": len(all_results), "overall_avg": overall_avg}


# ── CSV import: students ──────────────────────────────────────────────────────
@app.post("/students/import-csv")
async def import_students_csv(file: UploadFile = File(...), user=Depends(verify_admin)):
    content = await file.read()
    text    = content.decode("utf-8-sig")
    reader  = csv.DictReader(io.StringIO(text))
    added, errors = 0, []
    for i, row in enumerate(reader, start=2):
        name          = (row.get("name") or "").strip()
        student_class = (row.get("student_class") or row.get("class") or "").strip()
        if not name or not student_class:
            errors.append(f"Row {i}: name and student_class required")
            continue
        students.insert_one({
            "name":          name,
            "student_class": student_class,
            "parent_email":  (row.get("parent_email") or "").strip(),
            "parent_phone":  (row.get("parent_phone") or "").strip(),
        })
        added += 1
    return {"added": added, "errors": errors}


# ── Test email (admin only) ───────────────────────────────────────────────────
@app.post("/settings/test-email")
def test_email(_user=Depends(verify_admin)):
    """Send a test email to SMTP_USER to confirm SMTP is working."""
    if not SMTP_HOST or not SMTP_USER:
        raise HTTPException(status_code=400, detail="SMTP_HOST and SMTP_USER are not configured in .env")
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"Test Email – {SCHOOL_NAME}"
        msg["From"]    = SMTP_FROM
        msg["To"]      = SMTP_USER
        msg.attach(MIMEText("SMTP is working correctly.", "plain"))
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as smtp:
            smtp.starttls()
            smtp.login(SMTP_USER, SMTP_PASS)
            smtp.sendmail(SMTP_FROM, SMTP_USER, msg.as_string())
        return {"message": f"Test email sent to {SMTP_USER}"}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
