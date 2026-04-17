from fastapi import FastAPI
from database import students, results, teachers
from models import Student, Result, Teacher, BulkResult, TeacherLogin
from utils import get_grade, get_remark
from bson import ObjectId
from reportlab.lib.pagesizes import letter
from fastapi.responses import FileResponse
from auth import create_access_token, get_current_teacher
from auth import verify_token, get_current_teacher
from fastapi import Depends
import os
import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.units import inch
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    HRFlowable,
    Image,
)
from passlib.hash import bcrypt
import os

PRIMARY = colors.HexColor("#1A3557")
SECONDARY = colors.HexColor("#2E86C1")
ACCENT = colors.HexColor("#F0F4F8")
PASS_CLR = colors.HexColor("#1E8449")
FAIL_CLR = colors.HexColor("#C0392B")
WARN_CLR = colors.HexColor("#B7950B")
app = FastAPI()
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # allow frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _grade_color(grade: str):
    g = (grade or "").upper()
    if g in ("A+", "A", "A-"):
        return PASS_CLR
    if g in ("B+", "B", "B-"):
        return colors.HexColor("#1A5276")
    if g in ("C+", "C", "C-"):
        return WARN_CLR
    return FAIL_CLR


def _performance_label(avg: float) -> str:
    if avg >= 90:
        return "Excellent"
    if avg >= 80:
        return "Very Good"
    if avg >= 70:
        return "Good"
    if avg >= 60:
        return "Average"
    if avg >= 50:
        return "Below Average"
    return "Fail"


# ✅ Add Student
@app.post("/students/add")
def add_student(student: Student):
    student_dict = student.dict()
    result = students.insert_one(student_dict)
    return {"id": str(result.inserted_id)}


@app.post("/results/add")
def add_result(data: Result, user=Depends(verify_token)):
    teacher = get_current_teacher(user)

    if not teacher:
        return {"error": "Teacher not found"}

    subject = teacher["subject"]  # ✅ auto-fill

    student = students.find_one({"student_code": data.student_code})
    if not student:
        return {"error": "Student not found"}

    existing = results.find_one(
        {"student_code": data.student_code, "subject": subject, "term": data.term}
    )

    if existing:
        results.update_one({"_id": existing["_id"]}, {"$set": {"score": data.score}})
        return {"message": "Updated existing result"}

    results.insert_one(
        {
            "student_code": data.student_code,
            "subject": subject,  # ✅ from teacher
            "score": data.score,
            "term": data.term,
            "className": data.className,
        }
    )

    return {"message": "Result added"}


# ✅ Get Report
@app.get("/results/report/{student_id}/{term}")
def get_report(student_id: str, term: str):
    term = term.strip().lower()

    if term in ["1", "term 1"]:
        term = "Term 1"
    elif term in ["2", "term 2"]:
        term = "Term 2"
    elif term in ["3", "term 3"]:
        term = "Term 3"
    student = students.find_one({"_id": ObjectId(student_id)})

    if not student:
        return {"error": "Student not found"}

    student_results = list(results.find({"student_code": student_id, "term": term}))

    # 🔥 auto subjects
    all_subjects = ["Mathematics", "English", "Science", "ICT"]

    subjects = all_subjects

    total = 0
    count = 0
    report = []

    for subject in subjects:
        found = next(
            (
                r
                for r in student_results
                if r["subject"].strip().lower() == subject.lower()
            ),
            None,
        )

        if found:
            score = int(found["score"])
            grade = get_grade(score)
            remark = get_remark(score)

            total += score
            count += 1
        else:
            score = None
            grade = "-"
            remark = "Not graded"

        report.append(
            {"subject": subject, "score": score, "grade": grade, "remark": remark}
        )

    average = total / count if count else 0

    return {
        "name": student["name"],
        "class": student["student_class"],
        "term": term,
        "results": report,
        "total": total,
        "average": round(average, 2),
    }


@app.get("/results/report/{student_id}/{term}/pdf")
def generate_pdf(student_id: str, term: str):
    report = get_report(student_id, term)

    # Guard against student-not-found
    if "error" in report:
        return report

    file_name = f"{student_id}_report_{term.replace(' ', '_')}.pdf"

    doc = SimpleDocTemplate(
        file_name,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
    )

    # ── Styles ─────────────────────────────────────────────────────────────────
    def style(name, **kw):
        return ParagraphStyle(name, **kw)

    white_center = style(
        "WC",
        fontSize=16,
        fontName="Helvetica-Bold",
        textColor=colors.white,
        alignment=TA_CENTER,
        spaceAfter=2,
    )
    white_sub = style(
        "WS",
        fontSize=8,
        fontName="Helvetica",
        textColor=colors.HexColor("#D6EAF8"),
        alignment=TA_CENTER,
    )
    white_right = style(
        "WR",
        fontSize=9,
        fontName="Helvetica-Bold",
        textColor=colors.HexColor("#AED6F1"),
        alignment=TA_RIGHT,
    )
    lbl = style("LBL", fontSize=9, fontName="Helvetica-Bold", textColor=PRIMARY)
    val = style("VAL", fontSize=9, fontName="Helvetica", textColor=colors.black)
    col_hdr = style(
        "CH",
        fontSize=9,
        fontName="Helvetica-Bold",
        textColor=colors.white,
        alignment=TA_CENTER,
    )
    cell = style(
        "CL",
        fontSize=9,
        fontName="Helvetica",
        textColor=colors.black,
        alignment=TA_CENTER,
    )
    subj_cell = style(
        "SC",
        fontSize=9,
        fontName="Helvetica",
        textColor=colors.black,
        alignment=TA_LEFT,
    )
    sec_title = style(
        "ST",
        fontSize=11,
        fontName="Helvetica-Bold",
        textColor=PRIMARY,
        spaceBefore=14,
        spaceAfter=6,
    )
    kv_center = style("KVC", fontSize=8, fontName="Helvetica", alignment=TA_CENTER)
    footer_s = style(
        "FT",
        fontSize=8,
        fontName="Helvetica",
        textColor=colors.grey,
        alignment=TA_CENTER,
    )

    elements = []

    # ══════════════════════════════════════════════════════════════════════════
    # 1. HEADER BANNER
    # ══════════════════════════════════════════════════════════════════════════
    LOGO_PATH = os.path.join(os.path.dirname(__file__), "school_logo.png")

    logo_cell = []
    if os.path.exists(LOGO_PATH):
        logo_cell = [Image(LOGO_PATH, width=0.85 * inch, height=0.85 * inch)]

    header = Table(
        [
            [
                logo_cell or [Paragraph("", white_center)],
                [
                    Paragraph("Springfield Academy", white_center),
                    Paragraph("", white_center),
                    Paragraph("", white_center),
                    Paragraph("", white_center),
                    Paragraph("Excellence · Integrity · Service", white_sub),
                    Paragraph("123 Academy Road, Springfield", white_sub),
                ],
                [Paragraph("REPORT CARD", white_right)],
            ]
        ],
        colWidths=[1.0 * inch, 4.6 * inch, 1.9 * inch],
    )
    header.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PRIMARY),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 14),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 14),
            ]
        )
    )
    elements += [header, Spacer(1, 14)]

    # ══════════════════════════════════════════════════════════════════════════
    # 2. STUDENT INFO
    # ══════════════════════════════════════════════════════════════════════════
    def info_row(label, value):
        return [Paragraph(label, lbl), Paragraph(str(value), val)]

    info = Table(
        [
            info_row("Student Name", report["name"]),
            info_row("Student ID", student_id),
            info_row("Class / Grade", report["class"]),
            info_row("Academic Term", report["term"]),
        ],
        colWidths=[1.8 * inch, 5.7 * inch],
    )
    info.setStyle(
        TableStyle(
            [
                ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, ACCENT]),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#BDC3C7")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D5D8DC")),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements += [info, Spacer(1, 16)]

    # ══════════════════════════════════════════════════════════════════════════
    # 3. RESULTS TABLE
    # ══════════════════════════════════════════════════════════════════════════
    elements.append(Paragraph("Academic Results", sec_title))
    elements.append(
        HRFlowable(width="100%", thickness=1.5, color=SECONDARY, spaceAfter=6)
    )

    rows = [
        [
            Paragraph("#", col_hdr),
            Paragraph("Subject", col_hdr),
            Paragraph("Score (%)", col_hdr),
            Paragraph("Grade", col_hdr),
            Paragraph("Remark", col_hdr),
        ]
    ]

    for i, r in enumerate(report["results"], start=1):
        grade = str(r.get("grade", "-"))
        gc = _grade_color(grade)
        grade_par = Paragraph(
            f'<font color="{gc.hexval()}"><b>{grade}</b></font>', cell
        )
        rows.append(
            [
                Paragraph(str(i), cell),
                Paragraph(r["subject"], subj_cell),
                Paragraph(str(r["score"] if r["score"] is not None else "-"), cell),
                grade_par,
                Paragraph(str(r.get("remark", "")), cell),
            ]
        )

    res_table = Table(
        rows,
        colWidths=[0.4 * inch, 2.5 * inch, 1.1 * inch, 0.8 * inch, 2.7 * inch],
    )
    res_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), SECONDARY),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ACCENT]),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#BDC3C7")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D5D8DC")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    elements += [res_table, Spacer(1, 16)]

    # ══════════════════════════════════════════════════════════════════════════
    # 4. SUMMARY PANEL
    # ══════════════════════════════════════════════════════════════════════════
    avg = float(report["average"])
    perf = _performance_label(avg)
    avg_color = _grade_color(
        "A"
        if avg >= 80
        else ("B" if avg >= 70 else ("C" if avg >= 60 else ("D" if avg >= 50 else "F")))
    )

    def kpi(label, value, vc=PRIMARY):
        return [
            Paragraph(
                f'<font color="#7F8C8D">{label}</font>',
                style("KL", fontSize=8, fontName="Helvetica", alignment=TA_CENTER),
            ),
            Paragraph(
                f'<font color="{vc.hexval()}"><b>{value}</b></font>',
                style(
                    "KV", fontSize=16, fontName="Helvetica-Bold", alignment=TA_CENTER
                ),
            ),
        ]

    summary = Table(
        [
            [
                kpi("Total Score", report["total"]),
                kpi("Average (%)", f"{avg:.1f}", avg_color),
                kpi("Performance", perf, avg_color),
                kpi("Subjects", len(report["results"])),
            ]
        ],
        colWidths=[1.875 * inch] * 4,
    )
    summary.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), ACCENT),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#BDC3C7")),
                ("LINEAFTER", (0, 0), (2, 0), 0.5, colors.HexColor("#BDC3C7")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    elements += [summary, Spacer(1, 20)]

    # ══════════════════════════════════════════════════════════════════════════
    # 5. REMARKS & SIGNATURES
    # ══════════════════════════════════════════════════════════════════════════
    
    
    
    
    elements.append(Paragraph("Remarks & Signatures", sec_title))
    elements.append(
        HRFlowable(width="100%", thickness=1.5, color=SECONDARY, spaceAfter=8)
    )
    def generate_teacher_remark(avg):
        if avg >= 80:
            return "Excellent performance. Keep it up!"
        elif avg >= 70:
            return "Very good work. Aim higher!"
        elif avg >= 60:
            return "Good effort. Can improve."
        elif avg >= 50:
            return "Fair performance. Needs improvement."
        else:
            return "Poor performance. Immediate attention required."
        
        
        
    teacher_remark = generate_teacher_remark(avg)

    remarks = Table(
        [
            [
                Paragraph("<b>Class Teacher's Remarks:</b>", lbl),
                Paragraph(teacher_remark, val),
            ],
            [
                Paragraph("<b>Principal's Remarks:</b>", lbl),
                Paragraph("Approved. Best wishes for next term.", val),
            ],
        ],
        colWidths=[1.8 * inch, 5.7 * inch],
    )
    remarks.setStyle(
        TableStyle(
            [
                ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, ACCENT]),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#BDC3C7")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D5D8DC")),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    elements += [remarks, Spacer(1, 24)]

    sigs = Table(
        [
            [
                Paragraph(
                    "____________________\n<font size='8'>Class Teacher</font>", val
                ),
                Paragraph(
                    "____________________\n<font size='8'>Principal / Head</font>", val
                ),
                Paragraph(
                    "____________________\n<font size='8'>Parent / Guardian</font>", val
                ),
            ]
        ],
        colWidths=[2.5 * inch, 2.5 * inch, 2.5 * inch],
    )
    sigs.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    elements += [sigs, Spacer(1, 20)]

    # ══════════════════════════════════════════════════════════════════════════
    # 6. GRADING KEY + FOOTER
    # ══════════════════════════════════════════════════════════════════════════
    elements.append(
        HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#BDC3C7"))
    )
    elements.append(Spacer(1, 6))

    grade_key = Table(
        [
            [
                Paragraph("<b>Key:</b>",                kv_center),
                Paragraph("A<br/><font size='7'>(80-100)</font><br/><font size='7'>Excellent</font>",  kv_center),
                Paragraph("B<br/><font size='7'>(70-79)</font><br/><font size='7'>Very Good</font>",   kv_center),
                Paragraph("C<br/><font size='7'>(60-69)</font><br/><font size='7'>Good</font>",        kv_center),
                Paragraph("D<br/><font size='7'>(50-59)</font><br/><font size='7'>Pass</font>",        kv_center),
                Paragraph("F<br/><font size='7'>(0-49)</font><br/><font size='7'>Fail</font>",         kv_center),
            ]
        ],
        colWidths=[
            0.6 * inch,
            1.15 * inch,
            1.15 * inch,
            0.9 * inch,
            0.9 * inch,
            1.0 * inch,
            0.9 * inch,
        ],
    )
    grade_key.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), ACCENT),
                ("BOX", (0, 0), (-1, -1), 0.3, colors.HexColor("#BDC3C7")),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(grade_key)
    elements.append(Spacer(1, 8))
    elements.append(
        Paragraph(
            f"Generated on {datetime.date.today().strftime('%d %B %Y')}  ·  Official document of Springfield Academy",
            footer_s,
        )
    )
    print(elements)
    # ── Build ──────────────────────────────────────────────────────────────────
    doc.build(elements)
    return FileResponse(file_name, media_type="application/pdf", filename=file_name)


@app.get("/students")
def get_students():
    all_students = list(students.find())

    for s in all_students:
        s["_id"] = str(s["_id"])  # convert ObjectId → string

    return all_students


@app.post("/teachers/add")
def add_teacher(teacher: Teacher):
    existing = teachers.find_one({"teacher_id": teacher.teacher_id})
    if existing:
        return {"error": "Teacher already exists"}

    teachers.insert_one(teacher.dict())
    return {"message": "Teacher added"}


@app.post("/teachers/login")
def login(data: TeacherLogin):
    teacher = teachers.find_one({"teacher_id": data.teacher_id})

    if not teacher:
        return {"error": "Teacher not found"}

    if teacher["password"] != data.password:
        return {"error": "Invalid credentials"}

    token = create_access_token({"teacher_id": teacher["teacher_id"]})

    return {"access_token": token, "token_type": "bearer"}


@app.get("/teachers/students")
def get_students_for_logged_in_teacher(user=Depends(verify_token)):
    teacher = get_current_teacher(user)

    if not teacher:
        return {"error": "Teacher not found"}

    student_list = list(students.find({"student_class": {"$in": teacher["classes"]}}))

    for s in student_list:
        s["_id"] = str(s["_id"])

    return {
        "subject": teacher["subject"],
        "class": teacher["classes"],
        "students": student_list,
    }


@app.get("/teachers/students/template")
def get_students_result_template(
    term: str,  # 👈 pass term like ?term=Term 1
    user=Depends(verify_token),
):
    term = term.strip().lower()

    if term in ["1", "term 1"]:
        term = "Term 1"
    elif term in ["2", "term 2"]:
        term = "Term 2"
    elif term in ["3", "term 3"]:
        term = "Term 3"
    teacher = get_current_teacher(user)

    if not teacher:
        return {"error": "Teacher not found"}

    student_list = list(students.find({"student_class": {"$in": teacher["classes"]}}))

    template = []

    for s in student_list:
        # 🔍 check if result already exists
        existing = results.find_one(
            {"student_code": str(s["_id"]), "subject": teacher["subject"], "term": term}
        )

        # ✅ if exists → use score, else empty
        score = existing["score"] if existing else ""

        template.append(
            {
                "student_code": str(s["_id"]),
                "name": s["name"],
                "score": score,  # 🔥 auto-filled or empty
            }
        )

    return {
        "subject": teacher["subject"],
        "class": teacher["classes"],
        "term": term,
        "students": template,
    }


@app.post("/results/bulk-add")
def bulk_add_results(data: BulkResult, user=Depends(verify_token)):
    teacher = get_current_teacher(user)

    if not teacher:
        return {"error": "Teacher not found"}

    subject = teacher["subject"]

    results_added = []

    for entry in data.scores:
        student = students.find_one({"_id": ObjectId(entry.student_code)})

        if not student:
            continue  # skip if student not found

        existing = results.find_one(
            {"student_code": entry.student_code, "subject": subject, "term": data.term}
        )

        if existing:
            results.update_one(
                {"_id": existing["_id"]}, {"$set": {"score": entry.score}}
            )
        else:
            results.insert_one(
                {
                    "student_code": entry.student_code,
                    "subject": subject,
                    "score": entry.score,
                    "term": data.term,
                    "className": data.className,
                }
            )

        results_added.append(entry.student_code)
    return {"message": "Bulk results processed", "total": len(results_added)}


@app.get("/results/all")
def get_all_results():
    data = list(results.find())

    for r in data:
        r["_id"] = str(r["_id"])

    return data


@app.delete("/reset-database")
def reset_database():
    students.delete_many({})
    results.delete_many({})
    teachers.delete_many({})

    return {"message": "Database cleared successfully"}
